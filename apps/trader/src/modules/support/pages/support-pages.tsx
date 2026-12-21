"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileText,
  HelpCircle,
  LifeBuoy,
  Link2,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  getSharedSupportTicketsVersion,
  subscribeSharedSupportTickets,
  summarizeTradePerformance,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  bookRiskConsultation,
  cancelRiskConsultation,
  createSupportTicket,
  getActiveAccount,
  replyToSupportTicket,
  rescheduleRiskConsultation,
  simulateSupportSpecialistReply,
  syncIncomingCrossAppVerdicts,
  updateSupportTicketStatus,
  useTraderStore,
  type SupportTicketItem,
} from "@/lib/trader-store";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";

interface HelpArticle {
  id: string;
  category:
    | "Rules & Drawdown"
    | "Prohibited Strategies & EAs"
    | "Payouts & Scaling"
    | "Platform Setup: MT5/cTrader/TradeLocker";
  q: string;
  a: string;
  details: string[];
  keywords: string[];
  href: string;
  linkLabel: string;
}

const HELP_ARTICLES: HelpArticle[] = [
  {
    id: "hc-daily-dd",
    category: "Rules & Drawdown",
    q: "How is daily drawdown calculated at 22:00 UTC rollover?",
    a: "5% (or 4% on Express) of the higher of daily opening balance or floating equity at 22:00 UTC rollover.",
    details: [
      "At 22:00 UTC each day, the Risk Engine snapshots max(balance, equity) as your new Daily Start Equity.",
      "Your intraday breach floor is set strictly 5.0% below that snapshot (4.0% on 1-Step Express, 3.0% on Instant Funded).",
      "Both realized losses and open floating PnL count continuously toward the daily limit—always factor swap & spread widening at rollover.",
    ],
    keywords: ["drawdown", "daily", "breach", "floor", "rollover", "limit"],
    href: "/risk-dashboard",
    linkLabel: "Open Risk Monitor",
  },
  {
    id: "hc-static-trailing",
    category: "Rules & Drawdown",
    q: "Static Balance Drawdown vs. EOD Trailing Drawdown explained",
    a: "2-Step plans use a fixed 10% static floor below starting capital; 1-Step Express uses a 6% EOD trailing floor that locks at breakeven.",
    details: [
      "On 2-Step Standard/Pro/Prime ($10K–$200K), a $100K account always has a static $90,000 overall floor regardless of unrealized peaks.",
      "On 1-Step Express, the 6% trailing floor recalculates only at End-of-Day (22:00 UTC) and permanently locks at initial starting balance once you reach +6% closed profit.",
    ],
    keywords: ["static", "trailing", "drawdown", "eod", "express", "2-step"],
    href: "/rules",
    linkLabel: "Inspect Full Rules Matrix",
  },
  {
    id: "hc-consistency",
    category: "Rules & Drawdown",
    q: "How does the 45% consistency guideline affect payouts?",
    a: "No single trading day should exceed 45% of cumulative realized profit in a funded cycle. Exceeding it is never a hard breach.",
    details: [
      "Formula: (Highest Single Profitable Day ÷ Cumulative Cycle Profit) × 100.",
      "If one outlier day pushes your ratio above 45%, simply keep trading normal lot sizes until total cycle profit grows enough to bring the ratio ≤45%.",
      "2-Step Evaluation phases have zero consistency score requirement.",
    ],
    keywords: ["consistency", "45%", "best day", "payout", "guideline"],
    href: "/objectives",
    linkLabel: "Check Consistency Score",
  },
  {
    id: "hc-news-blackout",
    category: "Rules & Drawdown",
    q: "What are the Tier-1 high-impact news trading rules?",
    a: "Evaluation accounts may trade news freely; Funded Live accounts enforce a ±5 minute execution blackout around Tier-1 red-folder releases.",
    details: [
      "Tier-1 events include US NFP, CPI, FOMC, ECB/BoE/BoJ rate decisions, and GDP prints listed in red on the Economic Calendar.",
      "On Funded Live accounts, opening or closing market/limit orders within 5 minutes before or after the release on affected currencies is prohibited.",
      "Existing swing trades opened more than 5 minutes prior may remain open, though wider slippage applies.",
    ],
    keywords: ["news", "nfp", "cpi", "fomc", "blackout", "slippage"],
    href: "/economic-calendar",
    linkLabel: "Open Economic Calendar",
  },
  {
    id: "hc-ea-whitelist",
    category: "Prohibited Strategies & EAs",
    q: "Are Expert Advisors (EAs), trade copiers, and VPS allowed?",
    a: "Yes—personal trade managers, risk calculators, and proprietary EAs are permitted. Third-party HFT/latency bots and group signal copiers are prohibited.",
    details: [
      "You may copy trades strictly between your own Apex Markets accounts under the same KYC profile up to the $400K max allocation cap.",
      "Commercial pass-service EAs used identically across unrelated trader profiles trigger automated correlation holds.",
      "Open a support ticket under 'EA / Copy-Trade Whitelist' to register your dedicated VPS IP in advance.",
    ],
    keywords: ["ea", "bot", "copier", "copy", "vps", "whitelist", "hedging"],
    href: "/support",
    linkLabel: "Request EA Whitelist",
  },
  {
    id: "hc-prohibited",
    category: "Prohibited Strategies & EAs",
    q: "Which execution practices are strictly prohibited?",
    a: "Latency arbitrage, tick scalping (<3s), cross-account opposite hedging, and account sharing violate our integrity policy.",
    details: [
      "Latency / toxic feed arbitrage exploiting demo-to-live quote delays results in immediate payout forfeiture.",
      "Grid/Martingale strategies that risk >3% equity on a single stacked idea without stops are flagged as gambling behavior.",
      "All trades must be executed exclusively by the KYC-verified account holder.",
    ],
    keywords: ["prohibited", "arbitrage", "martingale", "tick", "scalping", "hedging", "gambling"],
    href: "/terms",
    linkLabel: "Review Compliance Terms",
  },
  {
    id: "hc-first-payout",
    category: "Payouts & Scaling",
    q: "When can I request my first funded payout and fee refund?",
    a: "After completing minimum trading days and earning at least $100 net profit with all positions closed. Your evaluation fee refunds on Payout #1.",
    details: [
      "Standard 2-Step funded accounts follow a bi-weekly (14-day) payout cadence; $200K Prime qualifies for weekly (7-day) payouts.",
      "All open positions and working pending orders must be flat before submitting a withdrawal request.",
      "100% of your original challenge registration fee is automatically added to your first approved payout.",
    ],
    keywords: ["payout", "withdraw", "refund", "first", "split", "bi-weekly"],
    href: "/payout-eligibility",
    linkLabel: "Check Payout Eligibility",
  },
  {
    id: "hc-scaling",
    category: "Payouts & Scaling",
    q: "How does the Capital Scaling Plan reach $400K & 90% split?",
    a: "Every +10% cumulative net return and 2 completed payouts scales your funded allocation +25% and increases your profit split up to 90/10.",
    details: [
      "Scaling upgrades apply cleanly without requiring a new evaluation phase.",
      "For example, a $100K Funded account scales to $125K, $150K, $175K, up to $400K maximum combined allocation.",
      "Once eligible, claim your upgrade in 1 click from the Scaling Plan Roadmap.",
    ],
    keywords: ["scaling", "scale", "90%", "400k", "capital", "upgrade"],
    href: "/scaling-plan",
    linkLabel: "Inspect Scaling Roadmap",
  },
  {
    id: "hc-payout-rails",
    category: "Payouts & Scaling",
    q: "Which payout settlement rails are fastest and cheapest?",
    a: "USDT/USDC (TRC-20) settles in 1–3 hours; Riseworks & Wise settle same business day; Bank Wire/ACH settles in 1–2 business days.",
    details: [
      "Verified funded traders with 2+ prior settlements qualify for automated <2-hour stablecoin disbursements up to $25,000.",
      "Adding a new destination triggers a 24-hour whitelist cooling-off window when Payout Whitelist Lock is enabled.",
    ],
    keywords: ["usdc", "usdt", "rise", "wise", "wire", "crypto", "settlement", "rail"],
    href: "/withdrawal-methods",
    linkLabel: "Manage Payout Rails",
  },
  {
    id: "hc-mt5-setup",
    category: "Platform Setup: MT5/cTrader/TradeLocker",
    q: "Connecting MetaTrader 5 Desktop & Mobile to ApexMarkets servers",
    a: "Open MT5 → File → Login to Trade Account → search 'ApexMarkets-Live04' (or your Eval server) and enter your numeric Login ID and Master Password.",
    details: [
      "Ensure you select the exact server listed on your Platform Login Credentials page (e.g. ApexMarkets-Live04 vs ApexMarkets-Eval01).",
      "If you see 'Authorization Failed', verify whether you pasted the read-only Investor Password instead of the Master Password.",
      "Always use the suffix-free symbols (EURUSD, XAUUSD, NAS100) from Market Watch.",
    ],
    keywords: ["mt5", "metatrader", "login", "server", "password", "authorization"],
    href: "/trading-credentials",
    linkLabel: "Open Bridge Credentials",
  },
  {
    id: "hc-ctrader-setup",
    category: "Platform Setup: MT5/cTrader/TradeLocker",
    q: "Setting up cTrader & TradeLocker with TradingView charts",
    a: "cTrader accounts authenticate via your linked cTrader ID email; TradeLocker accounts log in directly at live.tradelocker.com with your bridge server.",
    details: [
      "cTrader offers Level II Depth of Market, native cBot automation, and partial take-profit ladders.",
      "TradeLocker integrates native TradingView charting and built-in risk-% lot sizing directly inside web and mobile browsers.",
    ],
    keywords: ["ctrader", "tradelocker", "tradingview", "bridge", "web", "terminal"],
    href: "/web-terminal",
    linkLabel: "Launch Web Terminal",
  },
  {
    id: "hc-kyc-tax",
    category: "Platform Setup: MT5/cTrader/TradeLocker",
    q: "Completing Sumsub/Veriff KYC & W-8BEN / W-9 Tax Residency",
    a: "Upload front & back government ID, a Proof of Address (<90 days), pass the 5-second biometric selfie check, and e-sign your W-8BEN or W-9.",
    details: [
      "KYC verification averages under 90 seconds via Sumsub NFC or Veriff AI checks.",
      "Non-US residents complete W-8BEN; US residents complete W-9 in the Tax Residency portal before first payout release.",
    ],
    keywords: ["kyc", "sumsub", "veriff", "tax", "w-8ben", "w-9", "verification", "poa"],
    href: "/verification",
    linkLabel: "Open Verification Portal",
  },
];

const EXPANDED_TICKET_CATEGORIES: Array<{
  id: string;
  label: string;
  storeCategory: SupportTicketItem["category"];
}> = [
  { id: "payouts", label: "Payouts & Settlement", storeCategory: "Payouts" },
  { id: "breach_dispute", label: "Breach / Slippage Dispute", storeCategory: "Trading Rules" },
  { id: "scaling", label: "Scaling Request", storeCategory: "Payouts" },
  { id: "affiliate", label: "Affiliate Payout", storeCategory: "Payouts" },
  { id: "reset_billing", label: "Reset / Billing", storeCategory: "KYC & Billing" },
  { id: "ea_whitelist", label: "EA / Copy-Trade Whitelist", storeCategory: "Platform / Bridge" },
  { id: "rules", label: "Trading Rules", storeCategory: "Trading Rules" },
  { id: "platform", label: "Platform / Bridge", storeCategory: "Platform / Bridge" },
  { id: "kyc", label: "KYC & Legal Name Change", storeCategory: "KYC & Billing" },
];

const PRIORITY_SLA_MAP: Record<
  SupportTicketItem["priority"],
  { target: string; countdown: string; badgeClass: string }
> = {
  urgent: {
    target: "SLA < 1h",
    countdown: "Target reply in ~28m",
    badgeClass: "border-destructive/40 bg-destructive/10 text-destructive",
  },
  high: {
    target: "SLA < 4h",
    countdown: "Target reply in ~1h 45m",
    badgeClass: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  },
  normal: {
    target: "SLA < 12h",
    countdown: "Target reply in ~4h 10m",
    badgeClass: "border-border bg-muted/40 text-muted-foreground",
  },
  low: {
    target: "SLA < 24h",
    countdown: "Target reply in ~14h",
    badgeClass: "border-border bg-muted/30 text-muted-foreground",
  },
};

export function SupportPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [subject, setSubject] = useState("");
  const [expandedCatId, setExpandedCatId] = useState("payouts");
  const [priority, setPriority] = useState<SupportTicketItem["priority"]>("normal");
  const [linkedRef, setLinkedRef] = useState(`account:${store.activeAccountId}`);
  const [attachmentName, setAttachmentName] = useState("");
  const [body, setBody] = useState("");

  const hasFundedAccount = store.accounts.some((a) => a.phase === "funded");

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
    if (
      query.trim() &&
      !`${t.id} ${t.subject} ${t.category} ${t.linkedEntityId ?? ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  // Contextual Help Center suggestions while typing ticket subject
  const suggestedArticles = useMemo(() => {
    const q = subject.trim().toLowerCase();
    if (q.length < 3) return [];
    const tokens = q.split(/\s+/).filter((w) => w.length >= 3);
    if (tokens.length === 0) return [];
    return HELP_ARTICLES.filter((art) => {
      const hay = `${art.q} ${art.a} ${art.keywords.join(" ")}`.toLowerCase();
      return tokens.some((tok) => hay.includes(tok));
    }).slice(0, 3);
  }, [subject]);

  const selectedCatMeta =
    EXPANDED_TICKET_CATEGORIES.find((c) => c.id === expandedCatId) ??
    EXPANDED_TICKET_CATEGORIES[0];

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

    const taggedSubject = `[${selectedCatMeta.label}] ${subject.trim()}`;
    const created = createSupportTicket({
      subject: taggedSubject,
      category: selectedCatMeta.storeCategory,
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
      title: `Ticket ${created.id} submitted (${PRIORITY_SLA_MAP[priority].target})`,
      description: hasFundedAccount
        ? "Tagged VIP Funded Fast-Track and synced live to Prop Support Desk."
        : "Synced live to Prop Support Desk.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trader Support Desk"
        description="24/7 institutional specialist queue for payouts, breach disputes, EA whitelisting, and bridge diagnostics."
        badge={
          hasFundedAccount ? (
            <Badge className="bg-emerald-600 text-white">
              <Sparkles className="me-1 h-3 w-3" />
              VIP Funded Fast-Track
            </Badge>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/risk-consultation">1-on-1 Risk Desk</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/help-center">Help Center</Link>
            </Button>
          </div>
        }
      />

      {/* 24/7 Live Desk Availability Banner */}
      <Card className="border-emerald-500/35 bg-gradient-to-r from-emerald-500/[0.08] via-card to-card">
        <CardContent className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-xs">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                <span>24/7 Live Prop Desk Online</span>
                <Badge variant="secondary" className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                  Avg Response &lt; 4 min
                </Badge>
                {hasFundedAccount ? (
                  <Badge variant="outline" className="border-emerald-500/40 text-[10px] text-emerald-700 dark:text-emerald-400">
                    Funded Priority Queue Active
                  </Badge>
                ) : null}
              </div>
              <p className="text-muted-foreground">
                London, New York &amp; Dubai Risk/Payout specialists online · Urgent &lt;1h · High &lt;4h · Normal &lt;12h SLA
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" asChild className="shrink-0 whitespace-nowrap">
            <Link href="/help-center">
              <BookOpen className="me-1.5 h-3.5 w-3.5" />
              Browse 12+ Guides
            </Link>
          </Button>
        </CardContent>
      </Card>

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
          hint="Closed with CSAT audit trail"
          tone="positive"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Filter tickets..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="ps-8"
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
                  <RotateCcw className="me-1.5 h-3.5 w-3.5" />
                  Reset Filters
                </Button>
              </CardContent>
            </Card>
          ) : (
            filtered.map((t) => {
              const sla = PRIORITY_SLA_MAP[t.priority];
              return (
                <Card key={t.id}>
                  <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                    <div>
                      <CardTitle className="text-base">{t.subject}</CardTitle>
                      <CardDescription className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span>
                          {t.id} · {t.category} · Updated {t.updatedAt}
                        </span>
                        {t.linkedEntityId ? (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            <Link2 className="me-1 h-2.5 w-2.5" />
                            {(t.linkedEntityType ?? "account").toUpperCase()}: {t.linkedEntityId}
                          </Badge>
                        ) : null}
                        {t.attachmentName ? (
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            <Paperclip className="me-1 h-2.5 w-2.5" />
                            {t.attachmentName}
                          </Badge>
                        ) : null}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Badge variant="outline" className={`font-mono text-[10px] ${sla.badgeClass}`}>
                        <Clock className="me-1 h-2.5 w-2.5" />
                        {sla.target}
                      </Badge>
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
              );
            })
          )}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2 text-base">
              <span className="flex items-center gap-2">
                <LifeBuoy className="h-4 w-4 text-primary" />
                New Support Ticket
              </span>
              <Badge variant="outline" className={`font-mono text-[10px] ${PRIORITY_SLA_MAP[priority].badgeClass}`}>
                {PRIORITY_SLA_MAP[priority].target}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="tkt-subj">Subject</Label>
                <Input
                  id="tkt-subj"
                  placeholder="e.g. XAUUSD slippage dispute or EA VPS whitelist..."
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>

              {/* Contextual Help Center Suggestions */}
              {suggestedArticles.length > 0 ? (
                <div className="space-y-1.5 rounded-lg border border-primary/25 bg-primary/[0.04] p-2.5 text-xs">
                  <div className="flex items-center gap-1 font-semibold text-primary">
                    <BookOpen className="h-3.5 w-3.5" />
                    Instant Help Center Matches
                  </div>
                  {suggestedArticles.map((art) => (
                    <Link
                      key={art.id}
                      href="/help-center"
                      className="block rounded bg-background/80 px-2 py-1.5 text-[11px] hover:bg-background"
                    >
                      <div className="font-medium text-foreground">{art.q}</div>
                      <div className="truncate text-muted-foreground">{art.a}</div>
                    </Link>
                  ))}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label>Prop Category</Label>
                  <Select value={expandedCatId} onValueChange={setExpandedCatId}>
                    <SelectTrigger className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPANDED_TICKET_CATEGORIES.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Priority &amp; SLA</Label>
                  <Select
                    value={priority}
                    onValueChange={(v) => setPriority(v as SupportTicketItem["priority"])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="urgent">Urgent (&lt;1h SLA)</SelectItem>
                      <SelectItem value="high">High (&lt;4h SLA)</SelectItem>
                      <SelectItem value="normal">Normal (&lt;12h SLA)</SelectItem>
                      <SelectItem value="low">Low (&lt;24h SLA)</SelectItem>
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
                      <Paperclip className="me-1 h-3 w-3" />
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
                  placeholder="Include ticket/trade IDs, VPS IP, or payout hashes if applicable..."
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </div>
              <Button type="submit" className="w-full">
                <Plus className="me-1.5 h-4 w-4" />
                Submit Ticket ({PRIORITY_SLA_MAP[priority].target})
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
  const [replyAttachment, setReplyAttachment] = useState("");
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [csatRating, setCsatRating] = useState<number>(0);
  const [csatSubmitted, setCsatSubmitted] = useState(false);

  if (!ticket) {
    return <PageHeader title="Ticket Detail" description="Ticket not found." />;
  }

  const sla = PRIORITY_SLA_MAP[ticket.priority];

  const handleReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reply.trim()) return;
    const messageBody = replyAttachment
      ? `${reply.trim()}\n[Attachment: ${replyAttachment}]`
      : reply.trim();
    replyToSupportTicket(ticket.id, messageBody);
    setReply("");
    setReplyAttachment("");
    toast({ title: "Reply added to ticket thread" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${ticket.id} · ${ticket.subject}`}
        description={`${ticket.category} · Priority: ${ticket.priority} · ${sla.target} (${sla.countdown})`}
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className={`font-mono text-[10px] ${sla.badgeClass}`}>
              {sla.target}
            </Badge>
            <Badge>{ticket.status.replace("_", " ")}</Badge>
          </div>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/support">
                <ArrowLeft className="me-1.5 h-3.5 w-3.5" />
                Back to Tickets
              </Link>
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
              <CheckCircle2 className="me-1.5 h-3.5 w-3.5" />
              {ticket.status === "resolved" ? "Reopen Ticket" : "Mark Resolved"}
            </Button>
          </div>
        }
      />

      {ticket.linkedEntityId || ticket.attachmentName ? (
        <div className="flex flex-wrap items-center gap-2">
          {ticket.linkedEntityId ? (
            <Badge variant="outline" className="font-mono text-xs">
              <Link2 className="me-1 h-3 w-3 text-primary" />
              Linked {(ticket.linkedEntityType ?? "account").toUpperCase()}: {ticket.linkedEntityId}
            </Badge>
          ) : null}
          {ticket.attachmentName ? (
            <Badge variant="secondary" className="font-mono text-xs">
              <Paperclip className="me-1 h-3 w-3" />
              {ticket.attachmentName}
            </Badge>
          ) : null}
        </div>
      ) : null}

      <div className="max-w-3xl space-y-3">
        {ticket.messages.map((m) => (
          <Card key={m.id} className={m.sender === "agent" ? "border-primary/30 bg-primary/5" : ""}>
            <CardHeader className="pb-1">
              <div className="flex justify-between text-xs">
                <strong>{m.senderName}</strong>
                <span className="text-muted-foreground">{m.at}</span>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="whitespace-pre-line">{m.body}</p>
              {m.attachmentName ? (
                <Badge variant="outline" className="font-mono text-[10px]">
                  <Paperclip className="me-1 h-2.5 w-2.5" />
                  {m.attachmentName}
                </Badge>
              ) : null}
            </CardContent>
          </Card>
        ))}

        {/* 1-5 Star CSAT Rating on Resolved Tickets */}
        {ticket.status === "resolved" ? (
          <Card className="border-emerald-500/35 bg-emerald-500/[0.04]">
            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-foreground">
                  {csatSubmitted
                    ? `Thank you for rating this resolution (${csatRating}/5)`
                    : "Rate your Support Specialist experience"}
                </div>
                <p className="text-xs text-muted-foreground">
                  Your feedback directly shapes our 24/7 Prop Desk quality metrics.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    disabled={csatSubmitted}
                    onClick={() => {
                      setCsatRating(star);
                      setCsatSubmitted(true);
                      toast({
                        title: `CSAT rating recorded (${star}/5)`,
                        description: "Thank you for reviewing Apex Markets Support.",
                      });
                    }}
                    aria-label={`Rate ${star} out of 5 stars`}
                    className="rounded p-1 transition hover:scale-110 disabled:cursor-default"
                  >
                    <Star
                      className={`h-5 w-5 ${
                        star <= csatRating
                          ? "fill-amber-400 text-amber-500"
                          : "text-muted-foreground hover:text-amber-400"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardContent className="pt-4">
            <form onSubmit={handleReply} className="space-y-3">
              <Textarea
                rows={3}
                placeholder="Write a reply to the specialist..."
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Label
                    htmlFor="reply-file"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    Attach File
                  </Label>
                  <input
                    id="reply-file"
                    type="file"
                    accept="image/*,.pdf,.csv,.txt,.log"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      setReplyAttachment(f ? f.name : "");
                    }}
                  />
                  {replyAttachment ? (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {replyAttachment}
                      <button
                        type="button"
                        className="ms-1.5 text-muted-foreground hover:text-foreground"
                        onClick={() => setReplyAttachment("")}
                      >
                        ×
                      </button>
                    </Badge>
                  ) : null}
                </div>
                <Button type="submit">
                  <Send className="me-1.5 h-4 w-4" />
                  Send Reply
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Subtle Collapsible Sandbox Controls */}
        <div className="rounded-lg border border-dashed border-border/80 bg-muted/15 px-3 py-2 text-xs">
          <button
            type="button"
            onClick={() => setSandboxOpen((v) => !v)}
            className="flex w-full items-center justify-between font-medium text-muted-foreground hover:text-foreground"
          >
            <span>Sandbox Desk Controls</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${sandboxOpen ? "rotate-180" : ""}`}
            />
          </button>
          {sandboxOpen ? (
            <div className="mt-2 border-t border-border/60 pt-2">
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  simulateSupportSpecialistReply(ticket.id);
                  toast({
                    title: "Specialist reply received",
                    description: "Synced live from Prop Support Desk.",
                  });
                }}
              >
                <Sparkles className="me-1.5 h-3 w-3" />
                Simulate Specialist Reply
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function HelpCenterPage() {
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<
    | "ALL"
    | "Rules & Drawdown"
    | "Prohibited Strategies & EAs"
    | "Payouts & Scaling"
    | "Platform Setup: MT5/cTrader/TradeLocker"
  >("ALL");
  const [activeArticle, setActiveArticle] = useState<HelpArticle | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, "yes" | "no">>({});

  const visibleFaqs = HELP_ARTICLES.filter((f) => {
    if (catFilter !== "ALL" && f.category !== catFilter) return false;
    const q = query.trim().toLowerCase();
    if (
      q &&
      !`${f.q} ${f.a} ${f.category} ${f.keywords.join(" ")}`.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const submitHelpful = (articleId: string, vote: "yes" | "no") => {
    setFeedbackMap((prev) => ({ ...prev, [articleId]: vote }));
    toast({
      title: vote === "yes" ? "Marked helpful" : "Feedback recorded",
      description:
        vote === "yes"
          ? "Glad this documentation answered your question."
          : "Our Documentation Team will expand this article. Need help now? Open a ticket.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Help Center & Knowledge Base"
        description={`${HELP_ARTICLES.length} institutional guides covering drawdown calculations, prohibited EAs, payouts, scaling, and platform bridges.`}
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
              [
                "ALL",
                "Rules & Drawdown",
                "Prohibited Strategies & EAs",
                "Payouts & Scaling",
                "Platform Setup: MT5/cTrader/TradeLocker",
              ] as const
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
                {cat === "ALL" ? `All Topics (${HELP_ARTICLES.length})` : cat}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-64">
            <Search className="absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search knowledge base..."
              className="h-9 ps-8 text-xs"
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
              <RotateCcw className="me-1.5 h-3.5 w-3.5" />
              Reset Search
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleFaqs.map((f) => {
            const vote = feedbackMap[f.id];
            return (
              <Card key={f.id} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="text-[10px]">
                      {f.category}
                    </Badge>
                    {vote ? (
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        {vote === "yes" ? "Helpful ✓" : "Feedback sent"}
                      </span>
                    ) : null}
                  </div>
                  <CardTitle className="mt-1.5 flex items-start gap-2 text-base">
                    <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{f.q}</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-muted-foreground">
                  <p className="text-xs leading-relaxed">{f.a}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setActiveArticle(f)}
                      className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Read Full Guide
                    </button>
                    <Link
                      href={f.href}
                      className="inline-flex font-medium text-primary hover:underline"
                    >
                      {f.linkLabel} →
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Expandable Full-Article Reader Drawer */}
      <Sheet
        open={activeArticle !== null}
        onOpenChange={(open) => {
          if (!open) setActiveArticle(null);
        }}
      >
        <SheetContent side="right" className="flex w-full flex-col overflow-y-auto sm:max-w-lg">
          {activeArticle ? (
            <>
              <SheetHeader className="border-b border-border/70 pb-4">
                <Badge variant="outline" className="w-fit text-[10px]">
                  {activeArticle.category}
                </Badge>
                <SheetTitle className="text-lg">{activeArticle.q}</SheetTitle>
                <SheetDescription>{activeArticle.a}</SheetDescription>
              </SheetHeader>
              <div className="flex-1 space-y-4 py-5 text-sm">
                <div className="space-y-3">
                  {activeArticle.details.map((para, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-border/70 bg-muted/20 p-3.5 text-xs leading-relaxed text-foreground"
                    >
                      {para}
                    </div>
                  ))}
                </div>

                <Button size="sm" variant="outline" asChild className="w-full">
                  <Link href={activeArticle.href}>{activeArticle.linkLabel} →</Link>
                </Button>

                <div className="rounded-xl border border-border bg-muted/25 p-4 text-xs">
                  <div className="font-semibold text-foreground">Was this article helpful?</div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={feedbackMap[activeArticle.id] === "yes" ? "default" : "outline"}
                      className="h-8 text-xs"
                      onClick={() => submitHelpful(activeArticle.id, "yes")}
                    >
                      <ThumbsUp className="me-1.5 h-3.5 w-3.5" />
                      Yes, solved it
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={feedbackMap[activeArticle.id] === "no" ? "destructive" : "outline"}
                      className="h-8 text-xs"
                      onClick={() => submitHelpful(activeArticle.id, "no")}
                    >
                      <ThumbsDown className="me-1.5 h-3.5 w-3.5" />
                      Needs more detail
                    </Button>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

const AVAILABLE_RISK_SLOTS = [
  "09:00 UTC",
  "11:30 UTC",
  "14:00 UTC",
  "16:30 UTC",
  "19:00 UTC",
];

const RISK_TOPICS = [
  "Drawdown Recovery & Lot Sizing Audit",
  "Pre-Payout Consistency & Scaling Review",
  "News Volatility & Stop-Loss Placement",
  "Multi-Account Correlation & Risk Cap Planning",
];

export function RiskConsultationPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const activePerf = summarizeTradePerformance(
    store.closedTrades.filter((t) => t.accountId === active.id),
  );
  const { toast } = useToast();

  const tomorrowIso = useMemo(() => {
    const d = new Date(Date.now() + 86_400_000);
    return d.toISOString().slice(0, 10);
  }, []);

  const [selectedDate, setSelectedDate] = useState(tomorrowIso);
  const [selectedTime, setSelectedTime] = useState("14:00 UTC");
  const [timezone, setTimezone] = useState(store.profile.timezone || "America/New_York (UTC-5)");
  const [topic, setTopic] = useState(RISK_TOPICS[0]);
  const [editingId, setEditingId] = useState<string | null>(null);

  const formattedSlot = `${selectedDate} · ${selectedTime} (${timezone.split(" ")[0]})`;
  const dailyDdUsedPct = Math.max(
    0,
    Number((((active.dailyStartEquity - active.equity) / Math.max(1, active.dailyStartEquity)) * 100).toFixed(2)),
  );
  const overallDdUsedPct = Math.max(
    0,
    Number((((active.startingBalance - active.equity) / Math.max(1, active.startingBalance)) * 100).toFixed(2)),
  );

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate || !selectedTime || !topic.trim()) {
      toast({ title: "Select a date, slot, and focus area", variant: "destructive" });
      return;
    }
    if (editingId) {
      rescheduleRiskConsultation(editingId, formattedSlot, topic);
      toast({
        title: `Consultation ${editingId} rescheduled`,
        description: `Updated slot: ${formattedSlot}.`,
      });
      setEditingId(null);
      return;
    }
    const booked = bookRiskConsultation({
      accountId: active.id,
      slot: formattedSlot,
      topic,
    });
    toast({
      title: `Risk consultation ${booked.id} booked`,
      description: `Confirmed with Senior Analyst Marcus Vance for ${booked.slot}.`,
    });
  };

  const downloadIcs = (c: { id: string; slot: string; topic: string; accountId: string }) => {
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Apex Markets//Risk Desk//EN",
      "BEGIN:VEVENT",
      `UID:${c.id}@apexmarkets.io`,
      `SUMMARY:Apex Markets 1-on-1 Risk Desk — ${c.topic}`,
      `DESCRIPTION:Account ${c.accountId} Telemetry Review with Marcus Vance (Senior Risk Manager). Slot: ${c.slot}`,
      "LOCATION:Apex Markets Video Desk",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `apex-risk-session-${c.id}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `Calendar invite (.ics) downloaded for ${c.id}` });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="1-on-1 Risk Desk Consultation"
        description="Book structured timezone-aware reviews with institutional risk analysts using live telemetry from your active account."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/risk-dashboard">Return to Risk Monitor</Link>
          </Button>
        }
      />

      {/* Assigned Risk Analyst Card + Auto-Attached Telemetry Preview */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <UserCheck className="h-4 w-4 text-primary" />
              Assigned Institutional Risk Analyst
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-start gap-3.5 text-xs">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/15 font-serif text-base font-bold text-primary">
              MV
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-foreground">Marcus Vance, CFA</span>
                <Badge variant="secondary" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                  Available Today
                </Badge>
              </div>
              <p className="text-muted-foreground">
                Senior Prop Risk Manager · 11 yrs FX/Metals Desk · Specializes in expectancy audits &amp; drawdown recovery.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Activity className="h-4 w-4 text-primary" />
              Auto-Attached Account Telemetry Snapshot ({active.id})
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="rounded-lg border bg-muted/20 p-2.5">
              <div className="text-muted-foreground">Live Equity</div>
              <div className="mt-0.5 font-mono font-semibold text-foreground">
                {formatUsd(active.equity)}
              </div>
            </div>
            <div className="rounded-lg border bg-muted/20 p-2.5">
              <div className="text-muted-foreground">Daily Loss Used</div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
                {dailyDdUsedPct}% / {active.maxDailyLossPct}%
              </div>
            </div>
            <div className="rounded-lg border bg-muted/20 p-2.5">
              <div className="text-muted-foreground">Max Drawdown Used</div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
                {overallDdUsedPct}% / {active.maxDrawdownPct}%
              </div>
            </div>
            <div className="rounded-lg border bg-muted/20 p-2.5">
              <div className="text-muted-foreground">Win Rate · Profit Factor</div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {activePerf.winRatePct}% · {activePerf.profitFactor.toFixed(2)}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarCheck className="h-4 w-4 text-primary" />
              {editingId ? `Reschedule Session ${editingId}` : "Select Date & Timezone Slot"}
            </CardTitle>
            <CardDescription>
              30-minute video desk session with live {active.id} execution metrics pre-loaded.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="risk-date">Session Date</Label>
                  <Input
                    id="risk-date"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="risk-tz">Display Timezone</Label>
                  <Select value={timezone} onValueChange={setTimezone}>
                    <SelectTrigger id="risk-tz" className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="America/New_York (UTC-5)">America/New_York (UTC-5)</SelectItem>
                      <SelectItem value="Europe/London (UTC+0)">Europe/London (UTC+0)</SelectItem>
                      <SelectItem value="Asia/Dubai (UTC+4)">Asia/Dubai (UTC+4)</SelectItem>
                      <SelectItem value="UTC (UTC+0)">UTC (Coordinated)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Available 30-Min Desk Slots (UTC)</Label>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {AVAILABLE_RISK_SLOTS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSelectedTime(t)}
                      className={`rounded-lg border px-2 py-2 font-mono text-xs font-medium transition ${
                        selectedTime === t
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-muted/20 text-foreground hover:bg-muted/50"
                      }`}
                    >
                      {t.replace(" UTC", "")}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="risk-topic">Focus Area</Label>
                <Select value={topic} onValueChange={setTopic}>
                  <SelectTrigger id="risk-topic" className="w-full truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RISK_TOPICS.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2 font-mono text-xs text-muted-foreground">
                Selected Slot: <strong className="text-foreground">{formattedSlot}</strong>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="submit">
                  <Calendar className="me-1.5 h-4 w-4" />
                  {editingId ? "Save Rescheduled Slot" : "Confirm Session"}
                </Button>
                {editingId ? (
                  <Button type="button" variant="ghost" onClick={() => setEditingId(null)}>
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
              Download .ics calendar invites, reschedule, or cancel unused slots.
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
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => downloadIcs(c)}
                      >
                        <Download className="me-1 h-3 w-3" />
                        Download .ics
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setEditingId(c.id);
                          setTopic(RISK_TOPICS.includes(c.topic) ? c.topic : RISK_TOPICS[0]);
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
                        <XCircle className="me-1 h-3.5 w-3.5" />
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
  const store = useTraderStore();
  const { toast } = useToast();
  const [policyTab, setPolicyTab] = useState<"terms" | "privacy" | "refund" | "jurisdictions">("terms");

  const acceptedAt = store.profile.eSignedAt
    ? store.profile.eSignedAt.slice(0, 19).replace("T", " ") + " UTC"
    : "2026-10-12 09:12:00 UTC";

  const handleDownloadTerms = () => {
    const content = [
      "APEX MARKETS — TERMS OF SERVICE & RISK DISCLOSURES (v3.2)",
      "Effective Date: 2026-10-01",
      `Accepted By: ${store.profile.fullName} (${store.profile.traderId})`,
      `Electronic Acceptance Timestamp: ${acceptedAt}`,
      "",
      "1. Simulated Institutional Execution Environment: All evaluation and funded phases operate on simulated liquidity mirroring live interbank pricing. No retail brokerage deposits are accepted.",
      "2. Profit Split & Settlement: Funded payouts represent performance service fees settled after passing KYC/AML, tax residency (W-8BEN/W-9), and integrity screening.",
      "3. Drawdown & Rule Enforcement: Breaching hard daily equity loss or maximum drawdown permanently closes the evaluation or funded account.",
      "4. Refund Policy: Challenge registration fees are 100% refundable upon first approved funded payout, or within 14 days if zero trades have been executed.",
      "5. Restricted Jurisdictions: OFAC & FATF sanctioned territories (North Korea, Iran, Syria, Cuba, Belarus, Russia) are prohibited from onboarding or payouts.",
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "apex-markets-terms-v3.2.txt";
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Terms v3.2 downloaded" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Terms of Service & Risk Disclosures"
        description="Evaluations and funded accounts operate on simulated institutional liquidity environments governed by your signed Trader Agreement."
        badge={
          <Badge variant="outline" className="font-mono text-xs">
            Document v3.2 · Effective 2026-10-01
          </Badge>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="me-1.5 h-3.5 w-3.5" />
              Print / Save PDF
            </Button>
            <Button size="sm" onClick={handleDownloadTerms}>
              <Download className="me-1.5 h-3.5 w-3.5" />
              Download Copy
            </Button>
          </div>
        }
      />

      {/* Accepted Timestamp Audit Strip */}
      <Card className="border-emerald-500/35 bg-emerald-500/[0.04]">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-xs">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>
              E-Signed &amp; Accepted by <strong>{store.profile.fullName}</strong> (
              <code className="font-mono">{store.profile.traderId}</code>)
            </span>
          </div>
          <div className="font-mono text-muted-foreground">
            Accepted: <strong className="text-foreground">{acceptedAt}</strong> · Version v3.2
          </div>
        </CardContent>
      </Card>

      {/* Policy Navigation Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
        {(
          [
            { id: "terms", label: "Trader Terms (v3.2)" },
            { id: "privacy", label: "Privacy Policy" },
            { id: "refund", label: "Refund Policy" },
            { id: "jurisdictions", label: "Restricted Jurisdictions" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPolicyTab(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              policyTab === tab.id
                ? "bg-card text-foreground shadow-xs border border-border/60"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4 text-primary" />
            {policyTab === "terms"
              ? "Master Trader Terms & Risk Disclosure (v3.2)"
              : policyTab === "privacy"
                ? "Data Protection & Privacy Policy (GDPR / CCPA)"
                : policyTab === "refund"
                  ? "Challenge Fee & First-Payout Refund Policy"
                  : "Restricted & Sanctioned Jurisdictions Schedule"}
          </CardTitle>
          <CardDescription className="text-xs">
            Effective 2026-10-01 · Applies to all Evaluation, Express, Instant Funded, and Competition accounts.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pt-2 text-sm leading-relaxed text-muted-foreground">
          {policyTab === "terms" ? (
            <>
              <p>
                1. All evaluation and funded phases utilize simulated capital accounts mirroring live interbank pricing. No customer deposits are accepted for retail brokerage margin trading.
              </p>
              <p>
                2. Funded trader payouts reflect independent contractor performance fees settled strictly after passing automated compliance, KYC/AML, tax residency, and copy-trade integrity checks.
              </p>
              <p>
                3. Breach of daily equity drawdown or maximum overall drawdown permanently closes the evaluation or funded account without recourse, though discounted resets remain available.
              </p>
              <p>
                4. High-impact Tier-1 news execution restrictions (±5 minutes) apply exclusively to Funded Live accounts; evaluation phases permit unrestricted news trading.
              </p>
            </>
          ) : policyTab === "privacy" ? (
            <>
              <p>
                1. Identity documents uploaded via Sumsub or Veriff are encrypted at rest (AES-256) and retained strictly for AML/CTF compliance and payout verification.
              </p>
              <p>
                2. Public Leaderboard and Verified Track Record visibility is opt-in and can be masked or disabled anytime from your Profile Privacy controls.
              </p>
              <p>
                3. Traders may request a full GDPR data export or account erasure (excluding mandatory statutory financial records) via Support Desk.
              </p>
            </>
          ) : policyTab === "refund" ? (
            <>
              <p>
                1. <strong>100% Evaluation Fee Refund:</strong> Your original challenge fee is automatically refunded alongside your first approved funded profit-split withdrawal.
              </p>
              <p>
                2. <strong>14-Day Unused Cooling-Off:</strong> If zero trades have been executed on a newly purchased evaluation account within 14 calendar days, a full refund may be requested via Billing Support.
              </p>
              <p>
                3. Once the first trade is executed on an evaluation account, the service fee is deemed consumed and non-refundable outside of first-payout reimbursement.
              </p>
            </>
          ) : (
            <>
              <p>
                In compliance with OFAC, EU, UK HM Treasury, and FATF international sanctions regulations, Apex Markets does not onboard residents or process payouts to the following restricted jurisdictions:
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {["North Korea", "Iran", "Syria", "Cuba", "Belarus", "Russia"].map((c) => (
                  <Badge key={c} variant="destructive" className="text-xs">
                    {c}
                  </Badge>
                ))}
              </div>
              <p className="pt-1 text-xs">
                VPN masking or falsified residency documentation during KYC results in permanent disqualification and fee forfeiture.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
