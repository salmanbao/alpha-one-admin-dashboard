"use client";

/**
 * CSAT / Feedback Review — Stitch conversion (view-id: `support-csat`)
 *
 * Source: stitch_screens/csat_feedback_review
 * Spec: [NEW] · overlay states: 2/2 wired
 * States: csat_feedback_dispute_rating_alertdialog_state✓, csat_feedback_follow_up_outreach_resolution_drawer_state✓
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { useEscapeKey } from "@/hooks/use-escape-key";

type FollowupState = "needed" | "done" | "na";

interface CsatReview {
  id: string;
  trader: string;
  traderId: string;
  accountLogin: string;
  subject: string;
  rating: number;
  tag?: string;
  disputed?: boolean;
  vip?: boolean;
  comment: string;
  agent: string;
  agentInitials: string;
  agentRole: string;
  category: string;
  submitted: string;
  submittedOrder: number;
  followup: FollowupState;
  followupLabel: string;
}

const INITIAL_REVIEWS: CsatReview[] = [
  {
    id: "#TCK-9418",
    trader: "Henrik Lindqvist",
    traderId: "#TR-8021",
    accountLogin: "MT5-882049",
    subject: "EURUSD Bridge Spread Spike",
    rating: 1,
    tag: "Disputed",
    disputed: true,
    vip: true,
    comment:
      "Drawdown floor triggered instantly when EURUSD spiked 4 pips at London open. Support said it's standard rule 4.2 but didn't review my broker bridge log.",
    agent: "Marcus Vance",
    agentInitials: "MV",
    agentRole: "CRO / Lead",
    category: "Trading & Rules",
    submitted: "24m ago",
    submittedOrder: 1,
    followup: "needed",
    followupLabel: "Follow-up Needed",
  },
  {
    id: "#TCK-9388",
    trader: "Javier Ortega",
    traderId: "#TR-7740",
    accountLogin: "MT5-774019",
    subject: "USDT Escrow Hash Delay",
    rating: 2,
    tag: "Payout Delay",
    vip: true,
    comment:
      "Payout in USDT took almost 5 hours to generate hash. Usually it takes 20 minutes. Need confirmation of wallet address validation.",
    agent: "David O'Connor",
    agentInitials: "DO",
    agentRole: "Treasury Ops",
    category: "Payouts & Crypto",
    submitted: "1h ago",
    submittedOrder: 2,
    followup: "needed",
    followupLabel: "Follow-up Needed",
  },
  {
    id: "#TCK-9340",
    trader: "Elena Althaus",
    traderId: "#TR-6922",
    accountLogin: "MT5-692214",
    subject: "Weekend Hold Policy Inquiry",
    rating: 3,
    vip: true,
    comment:
      "Agent explained the rule clearly but took 3 hours for the first reply. Once Marcus stepped in, the issue was fixed immediately.",
    agent: "Marcus Vance",
    agentInitials: "MV",
    agentRole: "CRO / Lead",
    category: "Trading & Rules",
    submitted: "3h ago",
    submittedOrder: 3,
    followup: "done",
    followupLabel: "Resolved by Marcus V.",
  },
  {
    id: "#TCK-9312",
    trader: "Sarah Jenkins",
    traderId: "#TR-6401",
    accountLogin: "DXT-931208",
    subject: "DXTrade Disconnect Slippage",
    rating: 2,
    tag: "Bridge Drop",
    vip: false,
    comment:
      "DXTrade bridge disconnected right before NY close. Lost 0.8% due to slippage before stop loss executed. Need desk manager call.",
    agent: "Liam Thorne",
    agentInitials: "LT",
    agentRole: "Bridge Engineer",
    category: "Technical & Bridge",
    submitted: "5h ago",
    submittedOrder: 4,
    followup: "needed",
    followupLabel: "Follow-up Needed",
  },
  {
    id: "#TCK-9290",
    trader: "Mateusz Kowalski",
    traderId: "#TR-6118",
    accountLogin: "MT5-611800",
    subject: "Funded Account Provisioning",
    rating: 5,
    vip: true,
    comment:
      "Fastest KYC approval I've ever experienced in prop trading. Biometric check took under 60 seconds and funded account was provisioned right after.",
    agent: "Sarah Jenkins",
    agentInitials: "SJ",
    agentRole: "Compliance Specialist",
    category: "KYC & Compliance",
    submitted: "8h ago",
    submittedOrder: 5,
    followup: "na",
    followupLabel: "N/A — High Satisfaction",
  },
  {
    id: "#TCK-9255",
    trader: "Chen Wei",
    traderId: "#TR-5902",
    accountLogin: "MT5-590233",
    subject: "Trailing Drawdown Calculation",
    rating: 5,
    vip: false,
    comment:
      "Marcus Vance investigated my high-water mark trailing drawdown question thoroughly and provided exact server timestamps. Excellent transparency.",
    agent: "Marcus Vance",
    agentInitials: "MV",
    agentRole: "CRO / Lead",
    category: "Trading & Rules",
    submitted: "14h ago",
    submittedOrder: 6,
    followup: "na",
    followupLabel: "N/A — High Satisfaction",
  },
  {
    id: "#TCK-9210",
    trader: "Sofia Rossi",
    traderId: "#TR-5411",
    accountLogin: "MT5-541102",
    subject: "Corporate Reverse VAT Invoice",
    rating: 4,
    vip: true,
    comment:
      "Great help from support team, resolved reverse VAT invoicing for our corporate fund entity. One minor delay on email relay.",
    agent: "Liam Thorne",
    agentInitials: "LT",
    agentRole: "Bridge Engineer",
    category: "Billing & Invoices",
    submitted: "1d ago",
    submittedOrder: 7,
    followup: "done",
    followupLabel: "Follow-up Done",
  },
  {
    id: "#TCK-9180",
    trader: "Oliver Berg",
    traderId: "#TR-5104",
    accountLogin: "MT5-510489",
    subject: "Scaling Plan Tier 3 Unlock",
    rating: 5,
    vip: true,
    comment:
      "Scaling plan phase 3 unlock was processed automatically without requiring manual ticket escalation. Super smooth dashboard UX.",
    agent: "Sarah Jenkins",
    agentInitials: "SJ",
    agentRole: "Compliance Specialist",
    category: "Trader Allocations",
    submitted: "1d ago",
    submittedOrder: 8,
    followup: "na",
    followupLabel: "N/A — High Satisfaction",
  },
];

const SORT_MODES = ["Most Recent", "Lowest Rating First", "Highest Rating First"] as const;

export function SupportCsatStitchPage() {
  const { navigate } = usePlatform();

  const [reviews, setReviews] = React.useState<CsatReview[]>(INITIAL_REVIEWS);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = React.useState("");
  const [agentFilter, setAgentFilter] = React.useState("all");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [periodFilter, setPeriodFilter] = React.useState("Last 30 Days (Apr 19 – May 18)");
  const [ratingFilter, setRatingFilter] = React.useState<string>("all");
  const [followupOnly, setFollowupOnly] = React.useState(false);
  const [vipOnly, setVipOnly] = React.useState(false);
  const [sortIndex, setSortIndex] = React.useState(0);
  const [page, setPage] = React.useState(1);

  // Modals / drawers
  const [so0, setSo0] = React.useState(false); // Dispute rating AlertDialog
  const [so1, setSo1] = React.useState(false); // Follow-up outreach resolution drawer
  const [ticketModalTarget, setTicketModalTarget] = React.useState<CsatReview | null>(null);
  const [replyModalTarget, setReplyModalTarget] = React.useState<CsatReview | null>(null);
  const [replyNoteText, setReplyNoteText] = React.useState("");
  const [replyMarkResolved, setReplyMarkResolved] = React.useState(true);

  // Dispute modal state (so0)
  const [disputeTargetId, setDisputeTargetId] = React.useState("#TCK-9418");
  const [disputeReason, setDisputeReason] = React.useState("Out-of-Scope Rule / Trader Error");
  const [disputeNarrative, setDisputeNarrative] = React.useState(
    "Agent followed standard operating runbook SOP-TRD-12 perfectly. Bridge latency logs and LP tick data were shared with trader within 4 minutes of inquiry. The spread widening occurred during high-impact FOMC release where variable slippage is explicitly governed by Section 8.4 of the Trader Agreement."
  );
  const [prioritySupervisor, setPrioritySupervisor] = React.useState(true);

  // Outreach drawer state (so1)
  const [outreachTargetId, setOutreachTargetId] = React.useState("#TCK-9418");
  const [rootCause, setRootCause] = React.useState("Bridge Latency / LP Widening");
  const [deskNotes, setDeskNotes] = React.useState(
    "Bridge telemetry logs on LD4 confirm Liquidity Provider LP-03 experienced 48ms spike during NY open. Slippage of 14 pips exceeded normal 3-pip threshold. Risk desk confirmed goodwill compensation of $1,420 is warranted to restore account equity."
  );
  const [creditCompEnabled, setCreditCompEnabled] = React.useState(true);
  const [creditAmount, setCreditAmount] = React.useState("1,420.00");
  const [resetHwmEnabled, setResetHwmEnabled] = React.useState(true);
  const [voucherEnabled, setVoucherEnabled] = React.useState(true);
  const [supervisoryAuditEnabled, setSupervisoryAuditEnabled] = React.useState(false);
  const [outreachTemplate, setOutreachTemplate] = React.useState(
    "#macro-gap-slip-02 — Market Gap & Slippage Compensation Explanation"
  );
  const [outreachSubject, setOutreachSubject] = React.useState(
    "Resolution & Goodwill Credit Regarding Ticket #TCK-9418 (EURUSD Spread Event)"
  );
  const [outreachBody, setOutreachBody] = React.useState(
    "Dear Henrik,\n\nThank you for your patience while our trading operations desk investigated your trade execution on EURUSD during the New York open today. Following an analysis of our London LD4 bridge logs, we confirmed that Liquidity Provider LP-03 experienced an abnormal 48ms latency fluctuation.\n\nWe have credited your funded account (MT5-882049) with $1,420.00 USD in equity restoration and reset the daily high-water mark timestamp.\n\nSincerely,\nMarcus Vance · CRO & Operations Principal"
  );
  const [sendInAppPush, setSendInAppPush] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(ticketModalTarget !== null, () => setTicketModalTarget(null));
  useEscapeKey(replyModalTarget !== null, () => setReplyModalTarget(null));

  const disputeTarget = React.useMemo(
    () => reviews.find((r) => r.id === disputeTargetId) ?? reviews[0],
    [reviews, disputeTargetId]
  );

  const outreachTarget = React.useMemo(
    () => reviews.find((r) => r.id === outreachTargetId) ?? reviews[0],
    [reviews, outreachTargetId]
  );

  const filteredReviews = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = reviews.filter((r) => {
      if (agentFilter !== "all" && r.agent !== agentFilter) return false;
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (ratingFilter !== "all" && String(r.rating) !== ratingFilter) return false;
      if (followupOnly && r.followup !== "needed") return false;
      if (vipOnly && !r.vip) return false;
      if (q) {
        const hit =
          r.id.toLowerCase().includes(q) ||
          r.trader.toLowerCase().includes(q) ||
          r.subject.toLowerCase().includes(q) ||
          r.comment.toLowerCase().includes(q) ||
          r.agent.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const mode = SORT_MODES[sortIndex];
    if (mode === "Lowest Rating First") {
      return [...list].sort((a, b) => a.rating - b.rating || a.submittedOrder - b.submittedOrder);
    }
    if (mode === "Highest Rating First") {
      return [...list].sort((a, b) => b.rating - a.rating || a.submittedOrder - b.submittedOrder);
    }
    return [...list].sort((a, b) => a.submittedOrder - b.submittedOrder);
  }, [reviews, searchQuery, agentFilter, categoryFilter, ratingFilter, followupOnly, vipOnly, sortIndex]);

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedReviews = filteredReviews.slice((safePage - 1) * pageSize, safePage * pageSize);

  const pendingFollowupsCount = reviews.filter((r) => r.followup === "needed").length;
  const lowRatingsCount = reviews.filter((r) => r.rating <= 2).length;
  const avgScore =
    reviews.length > 0 ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(2) : "4.86";

  const resetFilters = () => {
    setSearchQuery("");
    setAgentFilter("all");
    setCategoryFilter("all");
    setPeriodFilter("Last 30 Days (Apr 19 – May 18)");
    setRatingFilter("all");
    setFollowupOnly(false);
    setVipOnly(false);
    setSortIndex(0);
    setPage(1);
    toast({ title: "Filters reset", description: "Restored default 30-day CSAT view.", variant: "info" });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredReviews.map((r) => ({
        ticketId: r.id,
        trader: r.trader,
        subject: r.subject,
        rating: `${r.rating}.0`,
        agent: r.agent,
        category: r.category,
        submitted: r.submitted,
        followup: r.followupLabel,
        comment: r.comment,
      })),
      [
        { key: "ticketId", header: "Ticket ID" },
        { key: "trader", header: "Trader" },
        { key: "subject", header: "Subject" },
        { key: "rating", header: "Rating" },
        { key: "agent", header: "Handling Agent" },
        { key: "category", header: "Category" },
        { key: "submitted", header: "Submitted" },
        { key: "followup", header: "Follow-up Status" },
        { key: "comment", header: "Comment" },
      ],
      "csat-feedback-ledger.csv"
    );
    recordAudit({
      action: "csat.export_csv",
      entity: "CsatSurvey",
      summary: `Exported ${filteredReviews.length} CSAT feedback rows (${periodFilter}) to CSV.`,
      module: "support-csat",
    });
    toast({
      title: "CSAT ledger exported",
      description: `Downloaded ${filteredReviews.length} verified trader survey entries.`,
      variant: "success",
    });
  };

  const handleMarkFollowupDone = (review: CsatReview) => {
    setReviews((prev) =>
      prev.map((r) =>
        r.id === review.id ? { ...r, followup: "done", followupLabel: "Follow-up Done" } : r
      )
    );
    recordAudit({
      action: "csat.mark_followup_done",
      entity: "CsatSurvey",
      entityId: review.id,
      summary: `Marked CSAT follow-up completed for ${review.id} (${review.trader}).`,
      module: "support-csat",
    });
    toast({
      title: "Follow-up marked resolved",
      description: `${review.id} (${review.trader}) closed in QA queue.`,
      variant: "success",
    });
  };

  const handleOpenReply = (review: CsatReview) => {
    setReplyModalTarget(review);
    setReplyNoteText(
      `Hi ${review.trader.split(" ")[0]}, we reviewed ticket ${review.id} (${review.subject}) and documented the remediation details on your account.`
    );
    setReplyMarkResolved(true);
  };

  const handleSendReply = () => {
    if (!replyModalTarget) return;
    if (!replyNoteText.trim()) {
      toast({
        title: "Reply text required",
        description: "Please enter a manager follow-up message before sending.",
        variant: "destructive",
      });
      return;
    }
    if (replyMarkResolved) {
      setReviews((prev) =>
        prev.map((r) =>
          r.id === replyModalTarget.id
            ? { ...r, followup: "done", followupLabel: "Resolved via Reply" }
            : r
        )
      );
    }
    recordAudit({
      action: "csat.dispatch_reply",
      entity: "CsatSurvey",
      entityId: replyModalTarget.id,
      summary: `Dispatched CSAT follow-up note to ${replyModalTarget.trader} (${replyModalTarget.id})${
        replyMarkResolved ? " and marked resolved." : "."
      }`,
      module: "support-csat",
    });
    toast({
      title: "Follow-up dispatched",
      description: `Sent resolution message to ${replyModalTarget.trader} for ${replyModalTarget.id}.`,
      variant: "success",
    });
    setReplyModalTarget(null);
  };

  const handleSubmitDispute = () => {
    if (!disputeNarrative.trim()) {
      toast({
        title: "Justification required",
        description: "Enter evidence narrative for QA supervisor adjudication.",
        variant: "destructive",
      });
      return;
    }
    setReviews((prev) =>
      prev.map((r) =>
        r.id === disputeTarget.id ? { ...r, disputed: true, tag: "QA Disputed" } : r
      )
    );
    recordAudit({
      action: "csat.dispute_rating",
      entity: "CsatSurvey",
      entityId: disputeTarget.id,
      summary: `Submitted QA dispute on ${disputeTarget.id} (${disputeReason})${
        prioritySupervisor ? " [Priority Supervisor: Sarah Jenkins]" : ""
      }.`,
      severity: "warning",
      module: "support-csat",
    });
    toast({
      title: "Rating dispute submitted",
      description: `${disputeTarget.id} excluded pending QA adjudication (${disputeReason}).`,
      variant: "info",
    });
    setSo0(false);
  };

  const handleOpenOutreachForFirstNeeded = () => {
    const first = reviews.find((r) => r.followup === "needed") ?? reviews[0];
    setOutreachTargetId(first.id);
    setOutreachSubject(`Resolution & Goodwill Credit Regarding Ticket ${first.id} (${first.subject})`);
    setSo1(true);
  };

  const handleSendOutreach = (asDraft: boolean) => {
    if (asDraft) {
      recordAudit({
        action: "csat.outreach_draft_saved",
        entity: "CsatSurvey",
        entityId: outreachTarget.id,
        summary: `Saved outreach resolution draft for ${outreachTarget.id} (${rootCause}).`,
        module: "support-csat",
      });
      toast({
        title: "Outreach draft saved",
        description: `Saved draft remedies and notes for ${outreachTarget.id}.`,
        variant: "info",
      });
      setSo1(false);
      return;
    }

    setReviews((prev) =>
      prev.map((r) =>
        r.id === outreachTarget.id
          ? { ...r, followup: "done", followupLabel: "Resolved by Marcus V." }
          : r
      )
    );
    recordAudit({
      action: "csat.outreach_resolve",
      entity: "CsatSurvey",
      entityId: outreachTarget.id,
      summary: `Sent outreach & resolved ${outreachTarget.id} (${outreachTarget.trader}); credit=${
        creditCompEnabled ? `$${creditAmount}` : "$0"
      }, resetHWM=${resetHwmEnabled}, voucher=${voucherEnabled}.`,
      module: "support-csat",
    });
    toast({
      title: "Outreach sent & ticket resolved",
      description: `${outreachTarget.trader} notified via email${sendInAppPush ? " + Portal Push" : ""}.`,
      variant: "success",
    });
    setSo1(false);
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="p-6 lg:p-8 space-y-6 max-w-[1600px] mx-auto w-full">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-container-low px-4 py-2.5 rounded-xl">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              <button
                className="hover:text-primary transition-colors uppercase cursor-pointer"
                type="button"
                onClick={() => navigate("overview")}
              >
                Operations
              </button>
              <span className="text-muted-foreground/60">/</span>
              <button
                className="hover:text-primary transition-colors uppercase cursor-pointer"
                type="button"
                onClick={() => navigate("support")}
              >
                Support &amp; Helpdesk
              </button>
              <span className="text-muted-foreground/60">/</span>
              <span className="text-on-surface">CSAT &amp; Feedback</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono bg-surface-container px-3 py-1 rounded-full text-on-surface-variant">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              <span className="font-bold text-primary">FEEDBACK ENGINE:</span>
              <span className="text-on-surface">
                Real-time Ingest · 30d Window · CSAT Target: ≥ 4.80 · Node: LND-PROD-01 (14ms)
              </span>
            </div>
          </div>

          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5 bg-surface-container-lowest p-6 lg:p-8 rounded-xl shadow-sm">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                <PortalIcon name="hotel_class" className="text-[32px]" fill />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="font-headline text-2xl lg:text-3xl font-bold text-on-surface tracking-tight leading-none">
                    CSAT &amp; Feedback
                  </h1>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-primary-fixed text-primary-foreground-fixed flex items-center gap-1.5">
                    <PortalIcon name="verified_user" className="text-[14px]" />
                    v2.6 Quality Assurance
                  </span>
                </div>
                <p className="text-sm text-muted-foreground font-body max-w-3xl leading-relaxed">
                  Centralized review and sentiment telemetry for trader support tickets — track customer satisfaction
                  velocity, triage low-rating escalations, and audit agent resolution quality across global prop desks.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0 self-start xl:self-center">
              <button
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors text-xs font-semibold"
                type="button"
                onClick={() => navigate("reports")}
              >
                <span>Analytics Deep Dive</span>
                <PortalIcon name="arrow_outward" className="text-[16px]" />
              </button>
              <button
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 transition-all shadow-sm text-xs font-semibold"
                id="exportCsvBtn"
                type="button"
                onClick={handleExportCsv}
              >
                <PortalIcon name="file_download" className="text-[16px]" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Avg CSAT (Sample)</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary-fixed text-primary-foreground-fixed flex items-center gap-1">
                  <PortalIcon name="trending_up" className="text-[13px]" />
                  +0.14 vs last mo
                </span>
              </div>
              <div className="mt-3">
                <div className="font-headline text-3xl font-bold text-on-surface flex items-baseline gap-1.5">
                  {avgScore}
                  <span className="text-base font-normal text-muted-foreground font-body">/ 5.0</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5">
                  <PortalIcon name="gavel" className="text-[15px] text-primary" />
                  Institutional benchmark: ≥ 4.70
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Responses (30d)</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-surface-container-high text-on-surface-variant flex items-center gap-1">
                  94.2% response rate
                </span>
              </div>
              <div className="mt-3">
                <div className="font-headline text-3xl font-bold text-on-surface">1,428</div>
                <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5">
                  <PortalIcon name="analytics" className="text-[15px] text-tertiary" />
                  {reviews.length} active ledger entries inspected
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Low Ratings (1–2★)</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-error-container text-destructive-foreground-container flex items-center gap-1">
                  {lowRatingsCount} flagged
                </span>
              </div>
              <div className="mt-3">
                <div className="font-headline text-3xl font-bold text-error">{lowRatingsCount}</div>
                <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5">
                  <PortalIcon name="verified" className="text-[15px] text-primary" />
                  Target threshold: &lt; 2.50% · Within bounds
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Follow-ups Needed</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-tertiary-fixed text-on-tertiary-fixed flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-error animate-ping"></span>
                  {pendingFollowupsCount} urgent
                </span>
              </div>
              <div className="mt-3">
                <div className="font-headline text-3xl font-bold text-tertiary">{pendingFollowupsCount} Pending</div>
                <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5">
                  <PortalIcon name="schedule" className="text-[15px] text-muted-foreground" />
                  Avg TAT: 38m (SLA Target: &lt; 2h)
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-surface-container-lowest p-6 rounded-xl shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="font-headline text-base font-bold text-on-surface">14-Day CSAT Trend Velocity</h2>
                    <p className="text-xs text-muted-foreground font-body mt-0.5">
                      Daily mean satisfaction score vs. 4.70 institutional benchmark line
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-surface-container text-on-surface-variant font-mono">
                    Daily Telemetry
                  </span>
                </div>
                <div className="mt-6 relative h-48 w-full">
                  <svg className="w-full h-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 560 170">
                    <defs>
                      <linearGradient id="csatGradient" x1="0%" x2="0%" y1="0%" y2="100%">
                        <stop offset="0%" stopColor="#4a7c59" stopOpacity={0.28}></stop>
                        <stop offset="100%" stopColor="#4a7c59" stopOpacity={0.0}></stop>
                      </linearGradient>
                    </defs>
                    <line stroke="#eae6de" strokeWidth={1} x1={0} x2={560} y1={20} y2={20}></line>
                    <text fill="#74796e" fontFamily="Nunito Sans" fontSize={9} x={5} y={16}>
                      5.00
                    </text>
                    <line stroke="#eae6de" strokeWidth={1} x1={0} x2={560} y1={60} y2={60}></line>
                    <text fill="#74796e" fontFamily="Nunito Sans" fontSize={9} x={5} y={56}>
                      4.85
                    </text>
                    <line stroke="#705c30" strokeDasharray="4,4" strokeWidth={1.5} x1={0} x2={560} y1={105} y2={105}></line>
                    <text fill="#705c30" fontFamily="Nunito Sans" fontSize={9} fontWeight={600} x={440} y={100}>
                      Threshold 4.70 SLA
                    </text>
                    <path
                      d="M 10 75 Q 50 68, 90 70 T 170 55 T 250 48 T 330 60 T 410 32 T 490 38 T 550 42 L 550 145 L 10 145 Z"
                      fill="url(#csatGradient)"
                    ></path>
                    <path
                      d="M 10 75 Q 50 68, 90 70 T 170 55 T 250 48 T 330 60 T 410 32 T 490 38 T 550 42"
                      fill="none"
                      stroke="#4a7c59"
                      strokeLinecap="round"
                      strokeWidth={2.5}
                    ></path>
                    <circle cx={10} cy={75} fill="#4a7c59" r={3.5}></circle>
                    <circle cx={90} cy={70} fill="#4a7c59" r={3.5}></circle>
                    <circle cx={170} cy={55} fill="#4a7c59" r={3.5}></circle>
                    <circle cx={250} cy={48} fill="#4a7c59" r={3.5}></circle>
                    <circle cx={330} cy={60} fill="#4a7c59" r={3.5}></circle>
                    <circle
                      className="animate-pulse"
                      cx={410}
                      cy={32}
                      fill="#705c30"
                      r={4.5}
                      stroke="#ffffff"
                      strokeWidth={2}
                    ></circle>
                    <circle cx={490} cy={38} fill="#4a7c59" r={3.5}></circle>
                    <circle cx={550} cy={42} fill="#4a7c59" r={3.5}></circle>
                    <g transform="translate(350, 10)">
                      <rect fill="#705c30" height={18} rx={4} width={115} x={0} y={0}></rect>
                      <text fill="#ffffff" fontFamily="Nunito Sans" fontSize={8.5} fontWeight={600} x={5} y={12}>
                        Day 12 Surge: 4.94 Score
                      </text>
                    </g>
                  </svg>
                </div>
                <div className="flex justify-between items-center text-[10px] font-mono text-muted-foreground px-2 mt-2">
                  <span>May 05</span>
                  <span>May 07</span>
                  <span>May 09</span>
                  <span>May 11</span>
                  <span>May 13</span>
                  <span className="text-tertiary font-bold">May 16 (Surge)</span>
                  <span>May 18</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-4 mt-4 bg-surface-container-low p-3 rounded-xl">
                <div className="flex items-center gap-1.5 text-xs text-on-surface">
                  <span className="font-bold text-primary">Period High:</span>
                  <span className="font-mono font-semibold">4.94</span>
                </div>
                <span className="text-muted-foreground/60">•</span>
                <div className="flex items-center gap-1.5 text-xs text-on-surface">
                  <span className="font-bold text-muted-foreground">Period Low:</span>
                  <span className="font-mono font-semibold">4.81</span>
                </div>
                <span className="text-muted-foreground/60">•</span>
                <div className="flex items-center gap-1.5 text-xs text-on-surface">
                  <span className="font-bold text-tertiary">Consistency Index:</span>
                  <span className="font-mono font-semibold">99.4%</span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-6 rounded-xl shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="font-headline text-base font-bold text-on-surface">Rating Distribution Breakdown</h2>
                    <p className="text-xs text-muted-foreground font-body mt-0.5">
                      Breakdown across 1,428 verified trader survey submissions
                    </p>
                  </div>
                  <div className="px-2.5 py-1 rounded-full text-xs font-semibold bg-primary-fixed text-primary-foreground-fixed">
                    94.8% Satisfied (4–5★)
                  </div>
                </div>
                <div className="space-y-2.5 mt-5">
                  {[
                    { star: "5 Stars", count: "1,186 ratings", pct: "83.0%", color: "bg-primary", text: "text-primary" },
                    {
                      star: "4 Stars",
                      count: "168 ratings",
                      pct: "11.8%",
                      color: "bg-primary-container",
                      text: "text-[#446d51]",
                    },
                    {
                      star: "3 Stars",
                      count: "56 ratings",
                      pct: "3.9%",
                      color: "bg-tertiary-container",
                      text: "text-tertiary",
                    },
                    { star: "2 Stars", count: "12 ratings", pct: "0.8%", color: "bg-error/70", text: "text-error" },
                    { star: "1 Star", count: "6 ratings", pct: "0.4%", color: "bg-error", text: "text-error" },
                  ].map((row) => (
                    <div key={row.star} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold text-on-surface">
                        <span className="flex items-center gap-1.5">
                          <span className={`${row.text} font-bold`}>{row.star}</span>
                          <span className="text-[11px] text-muted-foreground font-normal">({row.count})</span>
                        </span>
                        <span className={`font-mono ${row.text} font-bold`}>{row.pct}</span>
                      </div>
                      <div className="w-full h-3 rounded-full bg-surface-container overflow-hidden">
                        <div className={`h-full ${row.color} rounded-full`} style={{ width: row.pct }}></div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between bg-surface-container-low p-3.5 rounded-xl mt-4">
                <div className="flex items-center gap-2">
                  <PortalIcon name="thumb_up" className="text-primary text-[20px]" />
                  <span className="text-xs font-bold text-on-surface">Net Delight Index: +82 NDI</span>
                </div>
                <span className="text-xs font-mono text-muted-foreground">Cohort: Apr 19 – May 18</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low p-5 rounded-xl space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-4 relative">
                <PortalIcon name="search" className="absolute start-3 top-2.5 text-outline text-[18px]" />
                <input
                  className="w-full ps-9 pe-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface placeholder:text-outline outline-none focus:ring-1 focus:ring-primary transition-all"
                  id="feedbackSearch"
                  placeholder="Search feedback by keyword, trader name, ticket ID..."
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="lg:col-span-2">
                <select
                  className="w-full px-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary font-body"
                  id="agentSelect"
                  value={agentFilter}
                  onChange={(e) => {
                    setAgentFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All Agents (14)</option>
                  <option value="Marcus Vance">Marcus Vance</option>
                  <option value="Sarah Jenkins">Sarah Jenkins</option>
                  <option value="Liam Thorne">Liam Thorne</option>
                  <option value="David O'Connor">David O&apos;Connor</option>
                </select>
              </div>
              <div className="lg:col-span-3">
                <select
                  className="w-full px-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary font-body"
                  id="categorySelect"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All Categories</option>
                  <option value="Trading & Rules">Trading &amp; Rules</option>
                  <option value="Technical & Bridge">Technical &amp; Bridge</option>
                  <option value="KYC & Compliance">KYC &amp; Compliance</option>
                  <option value="Payouts & Crypto">Payouts &amp; Crypto</option>
                  <option value="Billing & Invoices">Billing &amp; Invoices</option>
                  <option value="Trader Allocations">Trader Allocations</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  className="w-full px-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary font-body"
                  value={periodFilter}
                  onChange={(e) => setPeriodFilter(e.target.value)}
                >
                  <option>Last 30 Days (Apr 19 – May 18)</option>
                  <option>Last 7 Days</option>
                  <option>Previous Quarter</option>
                  <option>Year to Date</option>
                </select>
              </div>
              <div className="lg:col-span-1 text-end">
                <button
                  className="text-xs font-semibold text-primary hover:underline px-2 py-1"
                  id="resetFiltersBtn"
                  type="button"
                  onClick={resetFilters}
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-semibold text-muted-foreground me-1">Rating:</span>
              {[
                { key: "all", label: "All Ratings" },
                { key: "5", label: "5★" },
                { key: "4", label: "4★" },
                { key: "3", label: "3★" },
                { key: "2", label: "2★" },
                { key: "1", label: "1★" },
              ].map((chip) => {
                const active = ratingFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    className={`rating-filter-chip px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                      active
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-container-lowest text-on-surface hover:bg-surface-container-high"
                    }`}
                    type="button"
                    onClick={() => {
                      setRatingFilter(chip.key);
                      setPage(1);
                    }}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 bg-surface-container/60 p-3 rounded-xl">
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    checked={followupOnly}
                    className="sr-only peer"
                    id="toggleFollowupOnly"
                    type="checkbox"
                    onChange={(e) => {
                      setFollowupOnly(e.target.checked);
                      setPage(1);
                    }}
                  />
                  <div className="w-9 h-5 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-surface-container-lowest after:border-border after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary relative"></div>
                  <span className="text-xs font-semibold text-on-surface">Only Follow-up Needed</span>
                </label>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed">
                  {pendingFollowupsCount} Open
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  className="quick-preset-chip px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-container-lowest text-muted-foreground hover:text-on-surface hover:bg-surface-container-high transition-colors"
                  type="button"
                  onClick={handleOpenOutreachForFirstNeeded}
                >
                  Unassigned Follow-ups ({pendingFollowupsCount})
                </button>
                <button
                  className="quick-preset-chip px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-container-lowest text-muted-foreground hover:text-on-surface hover:bg-surface-container-high transition-colors"
                  type="button"
                  onClick={() => {
                    const low = reviews.find((r) => r.rating <= 2) ?? reviews[0];
                    setDisputeTargetId(low.id);
                    setSo0(true);
                  }}
                >
                  Low Rating Disputes ({lowRatingsCount})
                </button>
                <button
                  className={`quick-preset-chip px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    vipOnly
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface-container-lowest text-muted-foreground hover:text-on-surface hover:bg-surface-container-high"
                  }`}
                  type="button"
                  onClick={() => {
                    setVipOnly((v) => !v);
                    setPage(1);
                  }}
                >
                  Funded VIP Traders Only
                </button>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
            <div className="p-5 flex flex-wrap items-center justify-between gap-3 bg-surface-container-low/50">
              <div>
                <h3 className="font-headline text-base font-bold text-on-surface">Feedback &amp; Trader Sentiments</h3>
                <p className="text-xs text-muted-foreground font-body">
                  Showing {filteredReviews.length} of {reviews.length} ledger reviews ({periodFilter})
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground">Sort:</span>
                <button
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors"
                  type="button"
                  onClick={() => setSortIndex((i) => (i + 1) % SORT_MODES.length)}
                >
                  {SORT_MODES[sortIndex]}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs border-collapse">
                <thead>
                  <tr className="bg-surface-container text-muted-foreground text-[11px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-4">Ticket &amp; Trader</th>
                    <th className="py-3 px-3">Rating</th>
                    <th className="py-3 px-4 max-w-sm">Sentiment &amp; Verbatim Comment</th>
                    <th className="py-3 px-4">Handling Agent</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Submitted</th>
                    <th className="py-3 px-3">Follow-up Status</th>
                    <th className="py-3 px-4 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-on-surface" id="feedbackTableBody">
                  {paginatedReviews.length === 0 ? (
                    <tr>
                      <td className="py-10 px-4 text-center text-muted-foreground" colSpan={8}>
                        No CSAT survey entries match your filters.{" "}
                        <button className="text-primary font-bold underline" type="button" onClick={resetFilters}>
                          Reset filters
                        </button>
                      </td>
                    </tr>
                  ) : (
                    paginatedReviews.map((review) => (
                      <tr key={review.id} className="hover:bg-surface-container-low transition-colors table-row-item">
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-mono font-bold text-primary">{review.id}</div>
                          <div className="font-semibold text-on-surface mt-0.5">{review.trader}</div>
                          <div className="text-[11px] text-muted-foreground">{review.subject}</div>
                        </td>
                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          <div
                            className={`flex items-center gap-1 font-bold ${
                              review.rating <= 1
                                ? "text-error"
                                : review.rating <= 3
                                  ? "text-tertiary"
                                  : "text-primary"
                            }`}
                          >
                            <PortalIcon name="star" className="text-[16px]" fill />
                            <span>{review.rating}.0</span>
                          </div>
                          {review.tag && (
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full mt-1 inline-block ${
                                review.disputed || review.rating === 1
                                  ? "text-error bg-error-container"
                                  : "text-tertiary bg-tertiary-fixed"
                              }`}
                            >
                              {review.tag}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top max-w-sm">
                          <p className="text-xs leading-relaxed text-on-surface line-clamp-2 hover:line-clamp-none transition-all">
                            &ldquo;{review.comment}&rdquo;
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-[10px]">
                              {review.agentInitials}
                            </div>
                            <div>
                              <div className="font-semibold text-on-surface">{review.agent}</div>
                              <div className="text-[10px] text-muted-foreground">{review.agentRole}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-surface-container-high text-on-surface-variant">
                            {review.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 align-top whitespace-nowrap text-muted-foreground font-mono text-[11px]">
                          {review.submitted}
                        </td>
                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          {review.followup === "needed" && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-error-container text-destructive-foreground-container flex items-center gap-1 w-fit">
                              <span className="w-1.5 h-1.5 rounded-full bg-error animate-pulse"></span>
                              {review.followupLabel}
                            </span>
                          )}
                          {review.followup === "done" && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed flex items-center gap-1 w-fit">
                              <PortalIcon name="check" className="text-[12px]" />
                              {review.followupLabel}
                            </span>
                          )}
                          {review.followup === "na" && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-container text-muted-foreground flex items-center gap-1 w-fit">
                              {review.followupLabel}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-end whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              className="p-1.5 hover:bg-surface-container rounded-lg text-muted-foreground hover:text-on-surface"
                              title="Open Ticket"
                              type="button"
                              onClick={() => setTicketModalTarget(review)}
                            >
                              <PortalIcon name="visibility" className="text-[17px]" />
                            </button>
                            {review.followup === "needed" && (
                              <button
                                className="p-1.5 hover:bg-surface-container rounded-lg text-primary"
                                title="Mark Follow-up Done"
                                type="button"
                                onClick={() => handleMarkFollowupDone(review)}
                              >
                                <PortalIcon name="check_circle" className="text-[17px]" />
                              </button>
                            )}
                            <button
                              className="p-1.5 hover:bg-surface-container rounded-lg text-muted-foreground hover:text-on-surface"
                              title="Reply to Trader"
                              type="button"
                              onClick={() => handleOpenReply(review)}
                            >
                              <PortalIcon name="reply" className="text-[17px]" />
                            </button>
                            {review.rating <= 2 && (
                              <button
                                className="p-1.5 hover:bg-error-container/40 rounded-lg text-error"
                                title="Dispute Rating"
                                type="button"
                                onClick={() => {
                                  setDisputeTargetId(review.id);
                                  setSo0(true);
                                }}
                              >
                                <PortalIcon name="gavel" className="text-[16px]" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-4 bg-surface-container-low/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <span>
                  Showing <strong className="text-on-surface font-semibold">{paginatedReviews.length}</strong> of{" "}
                  <strong className="text-on-surface font-semibold">{filteredReviews.length}</strong> reviews
                </span>
                <span className="text-muted-foreground/60">•</span>
                <span className="text-tertiary font-bold">{pendingFollowupsCount} Pending Follow-ups</span>
                <span className="text-muted-foreground/60">•</span>
                <span>Filtered by {agentFilter === "all" ? "All Agents" : agentFilter}</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface disabled:opacity-40 transition-colors"
                  disabled={safePage <= 1}
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <PortalIcon name="chevron_left" className="text-[16px]" />
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    className={`px-3 py-1.5 rounded-lg font-bold transition-colors ${
                      n === safePage
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-container hover:bg-surface-container-high text-on-surface"
                    }`}
                    type="button"
                    onClick={() => setPage(n)}
                  >
                    {n}
                  </button>
                ))}
                <button
                  className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface disabled:opacity-40 transition-colors"
                  disabled={safePage >= totalPages}
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  <PortalIcon name="chevron_right" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low p-4 rounded-xl flex items-start gap-3 text-[11px] leading-relaxed text-muted-foreground font-mono">
            <PortalIcon name="shield" className="text-primary text-[18px] flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-on-surface">
                SEC Rule 17a-4 &amp; FINRA Rule 4511 Trader Feedback &amp; Sentiment Governance:
              </span>{" "}
              All trader ratings, CSAT communications, and manager follow-up audit entries are cryptographically stamped
              into immutable WORM storage. Node: <span className="text-tertiary font-semibold">LND-VAULT-04</span> ·
              Hash: <span className="text-primary font-semibold">0x9f18a2...7c14</span> · Retained 7 Years.
            </div>
          </div>
        </div>
      </div>

      {ticketModalTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
          id="ticketModal"
          onClick={() => setTicketModalTarget(null)}
        >
          <div
            className="bg-surface-container-lowest max-w-lg w-full rounded-xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PortalIcon name="confirmation_number" className="text-primary" />
                <h4 className="font-headline font-bold text-base text-on-surface" id="modalTicketTitle">
                  Ticket {ticketModalTarget.id} — {ticketModalTarget.trader}
                </h4>
              </div>
              <button
                className="p-1 rounded-lg text-muted-foreground hover:bg-surface-container"
                type="button"
                onClick={() => setTicketModalTarget(null)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="p-4 bg-surface-container-low rounded-xl text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subject:</span>
                <span className="font-semibold text-on-surface">{ticketModalTarget.subject}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Assigned Agent:</span>
                <span className="font-semibold text-on-surface">{ticketModalTarget.agent}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Account Login:</span>
                <span className="font-mono text-primary">{ticketModalTarget.accountLogin}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Latency Trace:</span>
                <span className="font-mono text-primary">12.4ms (FIX Protocol Bridge)</span>
              </div>
            </div>
            <p className="text-xs text-on-surface leading-relaxed bg-surface-container p-3 rounded-lg">
              &ldquo;{ticketModalTarget.comment}&rdquo;
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface"
                type="button"
                onClick={() => setTicketModalTarget(null)}
              >
                Close
              </button>
              <button
                className="px-4 py-2 rounded-xl bg-primary text-xs font-semibold text-primary-foreground"
                type="button"
                onClick={() => {
                  setTicketModalTarget(null);
                  navigate("support-tickets");
                }}
              >
                Open Full Desk Blotter
              </button>
            </div>
          </div>
        </div>
      )}

      {replyModalTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
          id="replyModal"
          onClick={() => setReplyModalTarget(null)}
        >
          <div
            className="bg-surface-container-lowest max-w-lg w-full rounded-xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PortalIcon name="forum" className="text-primary" />
                <h4 className="font-headline font-bold text-base text-on-surface" id="replyModalTitle">
                  Reply to {replyModalTarget.trader} ({replyModalTarget.id})
                </h4>
              </div>
              <button
                className="p-1 rounded-lg text-muted-foreground hover:bg-surface-container"
                type="button"
                onClick={() => setReplyModalTarget(null)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-muted-foreground">Manager Follow-up Resolution Note</label>
              <textarea
                className="w-full p-3 bg-surface-container-low rounded-xl text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary font-body placeholder:text-outline"
                id="replyNoteText"
                placeholder="Enter follow-up memo or compensation resolution to dispatch via email & trader portal..."
                rows={4}
                value={replyNoteText}
                onChange={(e) => setReplyNoteText(e.target.value)}
              ></textarea>
            </div>
            <div className="flex items-center justify-between pt-2">
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                <input
                  checked={replyMarkResolved}
                  className="rounded border-outline text-primary focus:ring-primary"
                  type="checkbox"
                  onChange={(e) => setReplyMarkResolved(e.target.checked)}
                />
                <span>Mark CSAT follow-up as Resolved</span>
              </label>
              <div className="flex gap-2">
                <button
                  className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface"
                  type="button"
                  onClick={() => setReplyModalTarget(null)}
                >
                  Cancel
                </button>
                <button
                  className="px-4 py-2 rounded-xl bg-primary text-xs font-semibold text-primary-foreground flex items-center gap-1.5"
                  type="button"
                  onClick={handleSendReply}
                >
                  <PortalIcon name="send" className="text-[15px]" />
                  <span>Send Follow-up</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so0 && (
        <div
          className="fixed inset-0 z-50 bg-[#2e3230]/55 backdrop-blur-[3px] flex items-center justify-center p-4 overflow-y-auto"
          id="disputeModalBackdrop"
          onClick={() => setSo0(false)}
        >
          <div
            className="relative w-full max-w-[580px] my-6 bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_rgba(46,50,48,0.22)] p-7 flex flex-col gap-5 text-on-surface"
            id="disputeModalDialog"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="absolute top-5 end-5 p-1.5 rounded-xl text-outline hover:text-on-surface hover:bg-surface-container transition-colors"
              title="Close Dialog"
              type="button"
              onClick={() => setSo0(false)}
            >
              <PortalIcon name="close" className="text-[22px]" />
            </button>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-secondary-container flex items-center justify-center text-tertiary flex-shrink-0 shadow-sm">
                <PortalIcon name="gavel" className="text-[28px]" fill />
              </div>
              <div className="pe-6">
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-tertiary">
                  <PortalIcon name="verified_user" className="text-[14px]" />
                  <span>{"Quality Assurance // Dispute Review Protocol"}</span>
                </div>
                <h2 className="text-xl font-headline font-bold text-on-surface tracking-tight mt-0.5">
                  Dispute Trader CSAT Rating?
                </h2>
                <p className="text-xs text-on-surface-variant font-body mt-1 leading-relaxed">
                  Flag low rating for internal Quality Assurance review and supervisor adjudication.
                </p>
              </div>
            </div>
            <div className="bg-surface-container-low p-4 rounded-xl flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-on-surface">Ticket {disputeTarget.id}</span>
                  <span className="text-muted-foreground/60">•</span>
                  <span className="text-muted-foreground">Submitted {disputeTarget.submitted}</span>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-error-container text-destructive-foreground-container text-[11px] font-bold">
                  <PortalIcon name="star" className="text-[13px]" fill />
                  <span>{disputeTarget.rating}.0 ★</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs py-1">
                <div>
                  <span className="text-outline font-medium">Trader: </span>
                  <span className="font-bold text-on-surface">{disputeTarget.trader}</span>
                  <span className="font-mono text-[11px] text-on-surface-variant block mt-0.5">
                    {disputeTarget.traderId} · {disputeTarget.accountLogin}
                  </span>
                </div>
                <div>
                  <span className="text-outline font-medium">Handling Agent: </span>
                  <span className="font-bold text-on-surface block">{disputeTarget.agent}</span>
                  <span className="text-[11px] text-tertiary font-semibold">{disputeTarget.agentRole}</span>
                </div>
              </div>
              <div className="p-3 bg-surface-container-lowest rounded-lg text-xs leading-relaxed text-on-surface-variant">
                <span className="font-bold text-on-surface text-[11px] uppercase tracking-wide block mb-1">
                  Trader Verbatim Feedback:
                </span>
                &ldquo;{disputeTarget.comment}&rdquo;
              </div>
            </div>
            <div className="flex flex-col gap-4">
              <div className="p-3.5 bg-secondary-container rounded-xl flex items-start gap-3">
                <PortalIcon name="warning" className="text-tertiary text-[20px] flex-shrink-0 mt-0.5" />
                <p className="text-xs text-on-secondary-container leading-relaxed font-medium">
                  Disputing a rating temporarily excludes it from the agent&apos;s rolling 30-day CSAT score and Net
                  Delight Index while an independent QA supervisor reviews telemetry and chat transcripts.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Formal Grounds for Dispute</label>
                <div className="flex flex-col gap-2">
                  {[
                    {
                      title: "Out-of-Scope Rule / Trader Error",
                      desc: "Trader breached established platform rules; agent executed protocol correctly without deviation.",
                    },
                    {
                      title: "Third-Party Infrastructure Failure",
                      desc: "Bridge LP outage or cross-connect packet loss completely outside desk control.",
                    },
                    {
                      title: "Abusive or Inappropriate Feedback",
                      desc: "Trader commentary violates desk Terms of Service or institutional code of conduct.",
                    },
                    {
                      title: "Erroneous Rating",
                      desc: "Trader explicitly intended 5 stars or duplicate survey click misrouted in portal.",
                    },
                  ].map((item) => (
                    <label
                      key={item.title}
                      className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-all"
                    >
                      <input
                        checked={disputeReason === item.title}
                        className="mt-0.5 text-primary focus:ring-0 accent-[#4a7c59] w-4 h-4"
                        name="dispute_reason"
                        type="radio"
                        onChange={() => setDisputeReason(item.title)}
                      />
                      <div className="text-xs">
                        <span className="font-bold text-on-surface block">{item.title}</span>
                        <span className="text-on-surface-variant text-[11px] leading-snug block mt-0.5">{item.desc}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Justification &amp; Evidence Narrative
                    <span className="text-error font-semibold">*</span>
                  </label>
                  <span className="text-[11px] text-outline">SOP-TRD-12 Reference</span>
                </div>
                <textarea
                  className="w-full p-3 bg-surface-container text-xs text-on-surface leading-relaxed rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none font-body"
                  rows={3}
                  value={disputeNarrative}
                  onChange={(e) => setDisputeNarrative(e.target.value)}
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low">
                <div className="flex items-center gap-2">
                  <PortalIcon name="attachment" className="text-[18px] text-primary" />
                  <div className="text-[11px]">
                    <span className="font-mono font-semibold text-on-surface">FIX_engine_telemetry_NY_open.log</span>
                    <span className="text-outline ms-1">(128 KB)</span>
                    <span className="text-primary font-bold ms-1.5">✓ Attached</span>
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    checked={prioritySupervisor}
                    className="accent-[#4a7c59] rounded w-4 h-4 text-primary focus:ring-0"
                    type="checkbox"
                    onChange={(e) => setPrioritySupervisor(e.target.checked)}
                  />
                  <span className="text-[11px] font-semibold text-on-surface">Priority Supervisor (Sarah Jenkins)</span>
                </label>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
                type="button"
                onClick={() => setSo0(false)}
              >
                Cancel &amp; Retain Rating
              </button>
              <button
                className="px-5 py-2.5 rounded-xl bg-[#b83230] hover:bg-[#a02b29] text-destructive-foreground text-xs font-bold shadow-sm transition-all flex items-center gap-2"
                type="button"
                onClick={handleSubmitDispute}
              >
                <span>Submit Dispute for QA Adjudication</span>
                <PortalIcon name="balance" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <>
          <div
            className="fixed inset-0 bg-black/45 z-50 transition-opacity backdrop-blur-[1.5px]"
            onClick={() => setSo1(false)}
          ></div>
          <div
            className="fixed top-0 end-0 bottom-0 w-[640px] max-w-[95vw] bg-surface-container-lowest shadow-2xl z-50 flex flex-col overflow-hidden"
            id="drawer-container"
          >
            <div className="px-7 pt-6 pb-5 bg-surface-container-lowest flex flex-col gap-2 shrink-0">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-tertiary-container/30 text-on-tertiary-container text-[11px] font-bold tracking-wider uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                  <span>{"TRADER OUTREACH & RETENTION // SEV-2 FEEDBACK"}</span>
                </div>
                <button
                  className="w-8 h-8 rounded-lg bg-surface-container-high hover:bg-surface-variant text-on-surface-variant flex items-center justify-center transition-colors"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="flex items-start justify-between gap-4 mt-1">
                <div>
                  <h2 className="font-headline text-2xl font-bold text-on-surface flex items-center gap-2">
                    <span>Follow-up with {outreachTarget.trader}</span>
                    <PortalIcon name="star" className="text-tertiary text-[22px]" fill />
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1 font-medium">
                    Ticket <span className="font-mono font-bold text-on-surface">{outreachTarget.id}</span> •{" "}
                    {outreachTarget.subject} • Rating:{" "}
                    <span className="font-bold text-error">{outreachTarget.rating}.0 ★</span>
                  </p>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-7 py-5 flex flex-col gap-6 bg-surface-container-lowest">
              <div className="bg-surface-container-low rounded-2xl p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between pb-3">
                  <div className="flex items-center gap-3">
                    <div className="px-2.5 py-1 bg-error rounded-lg text-destructive-foreground font-headline font-bold text-sm tracking-wide">
                      {outreachTarget.rating}.0 / 5.0 ★
                    </div>
                    <div className="flex flex-col">
                      <span className="text-xs text-muted-foreground font-medium">
                        Submitted {outreachTarget.submitted} by{" "}
                        <span className="font-bold text-on-surface">{outreachTarget.trader}</span>
                      </span>
                      <span className="text-[11px] text-outline font-mono">
                        ID: {outreachTarget.traderId} • {outreachTarget.accountLogin}
                      </span>
                    </div>
                  </div>
                  <div className="text-end">
                    <span className="px-2.5 py-1 bg-surface-container-highest text-on-surface text-[11px] font-semibold rounded-md">
                      {outreachTarget.category}
                    </span>
                  </div>
                </div>
                <div className="p-4 bg-surface-container-lowest rounded-xl flex gap-3.5">
                  <PortalIcon name="format_quote" className="text-muted-foreground text-[24px] shrink-0 mt-0.5" />
                  <div className="flex flex-col gap-1">
                    <p className="text-sm text-on-surface italic leading-relaxed">&ldquo;{outreachTarget.comment}&rdquo;</p>
                    <span className="text-[11px] font-mono text-outline">
                      Terminal Telemetry: Latency Ping 124ms • Account {outreachTarget.accountLogin}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-base font-bold text-on-surface">Root Cause Investigation Findings</h3>
                  <span className="text-[11px] font-bold text-primary uppercase tracking-wider">Ops Protocol Verified</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { title: "Bridge Latency / LP Widening", sub: "Confirmed 48ms spike on LP-03 feed" },
                    { title: "Platform Misunderstanding", sub: "Evaluation rule or margin threshold" },
                    { title: "Trader Execution Error", sub: "Unwarranted claim / valid stop hit" },
                    { title: "Technical Gateway Disconnect", sub: "Socket drop / ISP connection packet loss" },
                  ].map((rc) => (
                    <label
                      key={rc.title}
                      className={`p-3 rounded-xl flex items-start gap-3 cursor-pointer transition-colors ${
                        rootCause === rc.title
                          ? "bg-primary-container/20"
                          : "bg-surface-container hover:bg-surface-container-high"
                      }`}
                    >
                      <input
                        checked={rootCause === rc.title}
                        className="mt-0.5 accent-primary w-4 h-4"
                        name="root_cause"
                        type="radio"
                        onChange={() => setRootCause(rc.title)}
                      />
                      <div className="flex flex-col">
                        <span className="text-xs font-bold text-on-surface">{rc.title}</span>
                        <span className="text-[11px] text-on-surface-variant">{rc.sub}</span>
                      </div>
                    </label>
                  ))}
                </div>
                <div className="flex flex-col gap-1.5 mt-1">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Internal Desk Notes (WORM Audited)
                  </label>
                  <textarea
                    className="w-full p-3.5 bg-surface-container rounded-xl text-xs text-on-surface leading-relaxed focus:outline-none focus:bg-surface-container-high transition-all resize-none font-mono"
                    rows={3}
                    value={deskNotes}
                    onChange={(e) => setDeskNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <h3 className="font-headline text-base font-bold text-on-surface">Action Plan &amp; Remedy Allocation</h3>
                <div className="flex flex-col gap-2.5">
                  <div className="p-3.5 bg-surface-container rounded-xl flex items-center justify-between">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        checked={creditCompEnabled}
                        className="w-4 h-4 accent-primary rounded cursor-pointer"
                        type="checkbox"
                        onChange={(e) => setCreditCompEnabled(e.target.checked)}
                      />
                      <div className="flex flex-col">
                        <span className="text-xs font-bold text-on-surface">Credit Slippage Compensation</span>
                        <span className="text-[11px] text-muted-foreground">
                          Instant balance restoral to funded account {outreachTarget.accountLogin}
                        </span>
                      </div>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-primary">$</span>
                      <input
                        className="w-24 px-2 py-1 text-end text-xs font-mono font-bold bg-surface-container-lowest text-on-surface rounded-lg shadow-sm focus:outline-none"
                        type="text"
                        value={creditAmount}
                        onChange={(e) => setCreditAmount(e.target.value)}
                      />
                      <span className="text-[11px] font-bold text-muted-foreground">USD</span>
                    </div>
                  </div>
                  <div className="p-3.5 bg-surface-container rounded-xl flex items-center justify-between">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        checked={resetHwmEnabled}
                        className="w-4 h-4 accent-primary rounded cursor-pointer"
                        type="checkbox"
                        onChange={(e) => setResetHwmEnabled(e.target.checked)}
                      />
                      <div className="flex flex-col">
                        <span className="text-xs font-bold text-on-surface">Reset Daily High-Water Mark Timestamp</span>
                        <span className="text-[11px] text-muted-foreground">Nullify breach flags registered during spike window</span>
                      </div>
                    </label>
                    <span className="px-2 py-0.5 bg-primary-fixed text-primary-foreground-fixed text-[10px] font-bold rounded">
                      Immediate
                    </span>
                  </div>
                  <div className="p-3.5 bg-surface-container rounded-xl flex items-center justify-between">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        checked={voucherEnabled}
                        className="w-4 h-4 accent-primary rounded cursor-pointer"
                        type="checkbox"
                        onChange={(e) => setVoucherEnabled(e.target.checked)}
                      />
                      <div className="flex flex-col">
                        <span className="text-xs font-bold text-on-surface">Issue 15% VIP Challenge Retry Voucher</span>
                        <span className="text-[11px] text-muted-foreground">Compensatory goodwill promotion token (#RET-VIP-882)</span>
                      </div>
                    </label>
                    <PortalIcon name="verified" className="text-primary text-[18px]" />
                  </div>
                  <div className="p-3.5 bg-surface-container-low rounded-xl flex items-center justify-between">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        checked={supervisoryAuditEnabled}
                        className="w-4 h-4 accent-primary rounded cursor-pointer"
                        type="checkbox"
                        onChange={(e) => setSupervisoryAuditEnabled(e.target.checked)}
                      />
                      <div className="flex flex-col">
                        <span className="text-xs font-medium text-on-surface">
                          Re-queue for Senior Desk Supervisory Audit
                        </span>
                        <span className="text-[11px] text-muted-foreground">Escalates ticket to Head of Global Clearing</span>
                      </div>
                    </label>
                    <span className="text-[10px] text-outline uppercase font-semibold">Optional</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-base font-bold text-on-surface">Institutional Outreach Composer</h3>
                  <span className="text-[11px] font-semibold text-muted-foreground">Delivery: Direct Email + Dashboard Notice</span>
                </div>
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Macro Template</label>
                    <select
                      className="w-full p-2.5 bg-surface-container rounded-xl text-xs text-on-surface font-medium focus:outline-none focus:bg-surface-container-high"
                      value={outreachTemplate}
                      onChange={(e) => setOutreachTemplate(e.target.value)}
                    >
                      <option>#macro-gap-slip-02 — Market Gap &amp; Slippage Compensation Explanation</option>
                      <option>#macro-goodwill-voucher — High Volatility Courtesy Credit</option>
                      <option>#macro-custom-resolution — Bespoke CRO Escalation Memo</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Subject</label>
                    <input
                      className="w-full p-2.5 bg-surface-container rounded-xl text-xs font-semibold text-on-surface focus:outline-none focus:bg-surface-container-high"
                      type="text"
                      value={outreachSubject}
                      onChange={(e) => setOutreachSubject(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Message Content</label>
                    <textarea
                      className="w-full p-3.5 bg-surface-container rounded-xl text-xs text-on-surface leading-relaxed focus:outline-none focus:bg-surface-container-high transition-all resize-none font-body"
                      rows={5}
                      value={outreachBody}
                      onChange={(e) => setOutreachBody(e.target.value)}
                    />
                  </div>
                  <label className="flex items-center gap-2.5 mt-1 cursor-pointer">
                    <input
                      checked={sendInAppPush}
                      className="w-4 h-4 accent-primary rounded cursor-pointer"
                      type="checkbox"
                      onChange={(e) => setSendInAppPush(e.target.checked)}
                    />
                    <span className="text-xs text-on-surface font-semibold">
                      Send simultaneously via Trader Portal Direct In-App Notification + Push
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div className="px-7 py-4 bg-surface-container-lowest shadow-[0_-4px_16px_rgba(46,50,48,0.05)] flex items-center justify-between shrink-0">
              <div className="flex flex-col">
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Approved Remedy Total</span>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-headline text-lg font-bold text-on-surface">
                    ${creditCompEnabled ? creditAmount : "0.00"} USD
                  </span>
                  <span className="text-xs text-primary font-semibold">• 1 Ticket Closing</span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold transition-all"
                  type="button"
                  onClick={() => handleSendOutreach(true)}
                >
                  Save as Draft
                </button>
                <button
                  className="px-6 py-2.5 rounded-xl bg-primary hover:bg-[#3d6849] text-primary-foreground text-xs font-bold shadow-md transition-all flex items-center gap-2"
                  type="button"
                  onClick={() => handleSendOutreach(false)}
                >
                  <span>Send Outreach &amp; Mark Resolved</span>
                  <PortalIcon name="check" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
