"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

interface HistoryTaskItem {
  id: string;
  title: string;
  entityLine: string;
  category: "Treasury" | "Risk Rules" | "Compliance" | "Platform Tech" | "Marketing";
  timestamp: string;
  timestampSub: string;
  operator: string;
  operatorInitials: string;
  operatorRole: string;
  reason: string;
  extraRef: string;
  resurfaceOrTime: string;
  resurfaceSub: string;
  bucket: "snoozed" | "resolved";
  urgent?: boolean;
}

const INITIAL_HISTORY: HistoryTaskItem[] = [
  {
    id: "#TSK-94842",
    title: "Approve VIP Affiliate Commission Tier",
    entityLine: "Alpha Capital Media · #AFF-9410 · 18% Recurring Net Rev",
    category: "Marketing",
    timestamp: "Today, 08:30 UTC",
    timestampSub: "4h ago",
    operator: "Marcus Vance",
    operatorInitials: "MV",
    operatorRole: "Principal Admin",
    reason: "Awaiting CMO signed endorsement for revenue split override. Scheduled commercial review follow-up.",
    extraRef: "contract_tier_override_v2.pdf",
    resurfaceOrTime: "In 3h 25m",
    resurfaceSub: "Today, 16:00 UTC",
    bucket: "snoozed",
    urgent: true,
  },
  {
    id: "#TSK-94179",
    title: "Disputed High-Watermark Breach Review",
    entityLine: "David Zhao · #MT5-774012 · #DXT-88910",
    category: "Risk Rules",
    timestamp: "Today, 09:15 UTC",
    timestampSub: "3h ago",
    operator: "Sarah Jenkins",
    operatorInitials: "SJ",
    operatorRole: "Risk Supervisor",
    reason: "Liquidity provider bridge raw tick logs requested from Equinix LD4 cross-connect. Awaiting pcap file dump.",
    extraRef: "Cross-Connect #XCON-LD4-991",
    resurfaceOrTime: "In 4h 40m",
    resurfaceSub: "Today, 17:15 UTC",
    bucket: "snoozed",
  },
  {
    id: "#TSK-94166",
    title: "Sumsub PEP Level-3 False-Positive Screening",
    entityLine: "Sarah Jenkins · #KYC-94185 · Jurisdiction: United Kingdom",
    category: "Compliance",
    timestamp: "Yesterday, 18:40 UTC",
    timestampSub: "17h ago",
    operator: "Marcus Vance",
    operatorInitials: "MV",
    operatorRole: "Principal Admin",
    reason: "Secondary document review assigned to regional legal counsel in London to clear name collision on OFSI list.",
    extraRef: "Legal Dispatch #LDN-882",
    resurfaceOrTime: "In 21h",
    resurfaceSub: "Tomorrow, 10:00 UTC",
    bucket: "snoozed",
  },
  {
    id: "#TSK-94098",
    title: "Reconcile Broker Bridge FIX Socket Jitter",
    entityLine: "BLC Bridge Gateway · #BRG-8821 · Rack C-14 Equinix LD4",
    category: "Platform Tech",
    timestamp: "May 17, 22:00 UTC",
    timestampSub: "1d ago",
    operator: "DevOps Bot",
    operatorInitials: "DB",
    operatorRole: "Automated Scheduler",
    reason: "Scheduled maintenance window set for weekend off-hours settlement to avoid trade execution dropouts.",
    extraRef: "Window: Saturday 23:00 UTC",
    resurfaceOrTime: "In 2d 11h",
    resurfaceSub: "May 20, 00:00 UTC",
    bucket: "snoozed",
  },
  {
    id: "#TSK-94002",
    title: "Secondary Sign-off for Manual Refund",
    entityLine: "Marco Rossi · #RF-1084 · €340.00 Discrepancy",
    category: "Treasury",
    timestamp: "May 17, 14:10 UTC",
    timestampSub: "1d ago",
    operator: "Elena Althaus",
    operatorInitials: "EA",
    operatorRole: "Desk Lead",
    reason: "Waiting for Stripe dual-key confirmation receipt and merchant reversal authorization token.",
    extraRef: "Stripe Chg: ch_3N2A...89a1",
    resurfaceOrTime: "Tomorrow",
    resurfaceSub: "May 19, 14:10 UTC",
    bucket: "snoozed",
  },
  {
    id: "#TSK-93902",
    title: "Manual Tier Payout Approval - €12,450.00",
    entityLine: "Quantum Apex Fund · Wire #TR-88190",
    category: "Treasury",
    timestamp: "Yesterday, 14:20 UTC",
    timestampSub: "Verified by Bank SWIFT ACK",
    operator: "Marcus Vance",
    operatorInitials: "MV",
    operatorRole: "Dual-Sign: EA",
    reason: "APPROVED & DISPATCHED — Dual key release validated against Fireblocks custody account.",
    extraRef: "WORM Block #8,419,012",
    resurfaceOrTime: "18m 42s",
    resurfaceSub: "In SLA",
    bucket: "resolved",
  },
  {
    id: "#TSK-93881",
    title: "Disputed Latency Arbitrage Order Nullification",
    entityLine: "Nexus Flow Trader #7810 · Account #MT5-90012",
    category: "Risk Rules",
    timestamp: "May 16, 11:04 UTC",
    timestampSub: "LP Match Log Corroborated",
    operator: "Sarah Jenkins",
    operatorInitials: "SJ",
    operatorRole: "Risk Supervisor",
    reason: "VOIDED (TOXIC FLOW) — Cross-referenced against LMAX FIX drop-copy logs. Rejection upheld.",
    extraRef: "WORM Block #8,418,744",
    resurfaceOrTime: "42m 10s",
    resurfaceSub: "In SLA",
    bucket: "resolved",
  },
];

export function PendingSnoozedResolvedStitchPage() {
  const { navigate } = usePlatform();
  const [items, setItems] = React.useState<HistoryTaskItem[]>(INITIAL_HISTORY);
  const [activeTab, setActiveTab] = React.useState<"snoozed" | "resolved">("snoozed");
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [operatorFilter, setOperatorFilter] = React.useState("all");
  const [timeframeFilter, setTimeframeFilter] = React.useState("7d");
  const [urgencyFilter, setUrgencyFilter] = React.useState("all");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);
  const [showMerkleProof, setShowMerkleProof] = React.useState(false);

  const [so0, setSo0] = React.useState(false);
  const [reopenTarget, setReopenTarget] = React.useState<HistoryTaskItem>(INITIAL_HISTORY[1]);
  const [reopenReason, setReopenReason] = React.useState(
    "Received expedited pcap packet from Equinix LD4 NOC showing sub-millisecond bridge slip during London open; immediate manual margin re-evaluation required.",
  );
  const [reopenAssignee, setReopenAssignee] = React.useState("Elena Althaus (Senior Risk Desk)");
  const [reopenPriority, setReopenPriority] = React.useState<"urgent" | "standard">("urgent");
  const [dualCustodyAck, setDualCustodyAck] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));

  const snoozedCount = items.filter((i) => i.bucket === "snoozed").length;
  const resolvedCount = items.filter((i) => i.bucket === "resolved").length;

  const filtered = items.filter((item) => {
    if (item.bucket !== activeTab) return false;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      item.id.toLowerCase().includes(q) ||
      item.title.toLowerCase().includes(q) ||
      item.entityLine.toLowerCase().includes(q) ||
      item.reason.toLowerCase().includes(q);
    const matchCat = categoryFilter === "all" || item.category === categoryFilter;
    const matchOp = operatorFilter === "all" || item.operator === operatorFilter;
    const matchUrg = urgencyFilter !== "4h" || Boolean(item.urgent);
    return matchQ && matchCat && matchOp && matchUrg;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const allSelected = pagedRows.length > 0 && pagedRows.every((r) => selectedIds.includes(r.id));

  const handleToggleAll = () => {
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pagedRows.some((r) => r.id === id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pagedRows.map((r) => r.id)])));
    }
  };

  const handleWakeNow = (item: HistoryTaskItem) => {
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    recordAudit({
      action: "Woke snoozed task to active queue",
      entity: "pending_task",
      entityId: item.id,
      summary: `Manually woke "${item.title}" back into live triage queue`,
    });
    toast({ title: `Woke ${item.id}`, description: "Task moved back to live Pending Tasks queue." });
  };

  const handleConfirmReopen = () => {
    if (reopenReason.trim().length < 50) {
      toast({
        title: "Minimum 50 characters required",
        description: "Compliance policy P-991 requires at least 50 characters of justification.",
        variant: "destructive",
      });
      return;
    }
    if (!dualCustodyAck) {
      toast({
        title: "Dual-custody acknowledgement required",
        description: "Confirm the Merkle ledger acknowledgement before reopening.",
        variant: "destructive",
      });
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== reopenTarget.id));
    setSo0(false);
    recordAudit({
      action: "Reopened task to active queue",
      entity: "pending_task",
      entityId: reopenTarget.id,
      summary: `Reassigned to ${reopenAssignee} (${reopenPriority.toUpperCase()}): ${reopenReason.slice(0, 80)}`,
    });
    toast({ title: `${reopenTarget.id} reopened`, description: `Dispatched to ${reopenAssignee} with ${reopenPriority.toUpperCase()} priority.` });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Task ID" },
        { key: "title", header: "Title" },
        { key: "category", header: "Category" },
        { key: "operator", header: "Operator" },
        { key: "timestamp", header: "Timestamp" },
        { key: "reason", header: "Notes / Verdict" },
      ],
      `pending-tasks-${activeTab}-history`,
    );
    toast({ title: "History CSV exported", description: `${filtered.length} ${activeTab} records exported.` });
  };

  return (
    <>
      <div className="flex flex-col w-full pb-16 space-y-6">
        <div className="flex flex-col gap-3 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2 text-on-surface-variant font-medium">
              <button
                type="button"
                onClick={() => navigate("pending-tasks")}
                className="hover:text-primary transition-colors flex items-center gap-1.5 font-semibold text-primary"
              >
                <PortalIcon name="arrow_back" className="text-sm" />
                Back to Pending Tasks Queue
              </button>
              <span className="text-muted-foreground/60">/</span>
              <button type="button" onClick={() => navigate("overview")} className="hover:text-on-surface">Platform Operations</button>
              <span className="text-muted-foreground/60">/</span>
              <button type="button" onClick={() => navigate("my-tasks")} className="hover:text-on-surface">Operational Hub</button>
              <span className="text-muted-foreground/60">/</span>
              <span className="text-on-surface font-semibold">Snoozed &amp; Resolved History</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-low text-[11px] text-on-surface-variant shadow-sm">
              <span className="inline-flex items-center gap-1 font-semibold text-primary">
                <PortalIcon name="verified" className="text-[14px]" />
                FINRA 4511 &amp; SEC 17a-4
              </span>
              <span className="w-1 h-1 rounded-full bg-border"></span>
              <span>HSM Signed</span>
              <span className="w-1 h-1 rounded-full bg-border"></span>
              <span className="font-mono text-tertiary">0.38ms Latency</span>
              <span className="w-1 h-1 rounded-full bg-border"></span>
              <span className="font-medium text-on-surface">Global Scope (8 Tenants)</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-surface-container-lowest p-6 rounded-2xl shadow-sm">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex items-center gap-3">
              <h1 className="font-headline font-bold text-2xl tracking-tight text-on-surface">Snoozed / Resolved History</h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-tertiary-fixed text-on-tertiary-fixed">Audit Ledger active</span>
            </div>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Immutable record of operational triage decisions — snoozed items awaiting resurfacing and permanently resolved records. Provides strict accountability, regulatory chain of custody, and verified pathways to reopen tickets under dual authorization.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-high transition-all shadow-sm"
              type="button"
              onClick={handleExportCsv}
            >
              <PortalIcon name="download" className="text-[18px]" />
              Export History CSV
            </button>
            <button
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-surface-tint shadow-sm transition-all"
              type="button"
              onClick={() => navigate("pending-tasks")}
            >
              <PortalIcon name="pending_actions" className="text-[18px]" />
              Open Queue (47)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-surface-container-high pb-1">
          <div className="inline-flex p-1.5 rounded-xl bg-surface-container gap-1.5" id="history-tabs-container">
            <button
              className={`flex items-center gap-2.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === "snoozed" ? "bg-surface-container-lowest text-on-surface shadow-sm" : "text-on-surface-variant hover:text-on-surface"
              }`}
              id="tab-snoozed"
              type="button"
              onClick={() => {
                setActiveTab("snoozed");
                setPage(1);
              }}
            >
              <PortalIcon name="snooze" className="text-[16px] text-tertiary" />
              <span>Snoozed Tasks</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-tertiary/15 text-tertiary font-extrabold">{snoozedCount}</span>
            </button>
            <button
              className={`flex items-center gap-2.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === "resolved" ? "bg-surface-container-lowest text-on-surface shadow-sm" : "text-on-surface-variant hover:text-on-surface"
              }`}
              id="tab-resolved"
              type="button"
              onClick={() => {
                setActiveTab("resolved");
                setPage(1);
              }}
            >
              <PortalIcon name="task_alt" className="text-[16px] text-primary" />
              <span>Resolved Archive</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-surface-container-high text-on-surface-variant font-extrabold">{resolvedCount}</span>
            </button>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container text-xs font-medium text-on-surface">
              <span className={`w-2 h-2 rounded-full ${activeTab === "snoozed" ? "bg-tertiary animate-pulse" : "bg-primary"}`}></span>
              <span>Active View: <strong>{activeTab === "snoozed" ? "Snoozed Items" : "Resolved Archive"}</strong></span>
            </div>
            <button
              className="text-xs font-bold text-primary hover:text-surface-tint flex items-center gap-1"
              type="button"
              onClick={() => toast({ title: "Triage synchronized", description: "LD4-OPS-WORM-01 stream matches latest block #8,419,021." })}
            >
              <PortalIcon name="refresh" className="text-[15px]" />
              Sync Triage
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between"><span className="text-xs font-bold tracking-wider uppercase text-on-surface-variant">Currently Snoozed</span><div className="w-8 h-8 rounded-xl bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed"><PortalIcon name="bedtime" className="text-[18px]" /></div></div>
            <div className="mt-4"><div className="flex items-baseline gap-2"><span className="font-headline font-bold text-3xl text-on-surface">{snoozedCount}</span><span className="text-xs font-semibold text-tertiary">Tasks in deferral</span></div><p className="text-xs text-on-surface-variant mt-1.5">3 resurfacing within 4h · 1 hold</p></div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between"><span className="text-xs font-bold tracking-wider uppercase text-on-surface-variant">Avg Snooze Duration</span><div className="w-8 h-8 rounded-xl bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant"><PortalIcon name="timer" className="text-[18px]" /></div></div>
            <div className="mt-4"><div className="flex items-baseline gap-2"><span className="font-headline font-bold text-3xl text-on-surface">14.2h</span><span className="text-xs font-semibold text-primary">↓ 2.4h vs last wk</span></div><p className="text-xs text-on-surface-variant mt-1.5">Max threshold capped at 72.0h policy limit</p></div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between"><span className="text-xs font-bold tracking-wider uppercase text-on-surface-variant">Resolved (Last 7d)</span><div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center text-primary-foreground"><PortalIcon name="check_circle" className="text-[18px]" /></div></div>
            <div className="mt-4"><div className="flex items-baseline gap-2"><span className="font-headline font-bold text-3xl text-on-surface">{resolvedCount + 62}</span><span className="text-xs font-semibold text-primary">98.4% in SLA</span></div><p className="text-xs text-on-surface-variant mt-1.5">Mean resolution time: 26 mins</p></div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-sm flex flex-col justify-between">
            <div className="flex items-start justify-between"><span className="text-xs font-bold tracking-wider uppercase text-on-surface-variant">Reopened Rate (30d)</span><div className="w-8 h-8 rounded-xl bg-secondary-container flex items-center justify-center text-on-secondary-container"><PortalIcon name="history" className="text-[18px]" /></div></div>
            <div className="mt-4"><div className="flex items-baseline gap-2"><span className="font-headline font-bold text-3xl text-on-surface">1.8%</span><span className="text-xs font-semibold text-on-surface-variant">3 total cases</span></div><p className="text-xs text-on-surface-variant mt-1.5">Dual-custody reconciled post-audit</p></div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-surface-container-lowest shadow-sm space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-4 relative flex items-center">
              <PortalIcon name="search" className="absolute start-3.5 text-on-surface-variant text-[18px]" />
              <input
                className="w-full bg-surface-container-low ps-10 pe-4 py-2 rounded-xl text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all"
                id="tableSearchInput"
                placeholder="Search by task ID, trader, reason, operator..."
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="md:col-span-2">
              <select className="w-full bg-surface-container-low px-3 py-2 rounded-xl text-xs font-medium text-on-surface focus:outline-none cursor-pointer" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="all">Category: All Categories</option>
                <option value="Treasury">Treasury</option>
                <option value="Risk Rules">Risk Rules</option>
                <option value="Compliance">Compliance</option>
                <option value="Platform Tech">Platform Tech</option>
                <option value="Marketing">Marketing</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <select className="w-full bg-surface-container-low px-3 py-2 rounded-xl text-xs font-medium text-on-surface focus:outline-none cursor-pointer" value={operatorFilter} onChange={(e) => setOperatorFilter(e.target.value)}>
                <option value="all">Operator: All Operators</option>
                <option value="Marcus Vance">Marcus Vance</option>
                <option value="Sarah Jenkins">Sarah Jenkins</option>
                <option value="Elena Althaus">Elena Althaus</option>
                <option value="DevOps Bot">DevOps Bot (Auto)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <select className="w-full bg-surface-container-low px-3 py-2 rounded-xl text-xs font-medium text-on-surface focus:outline-none cursor-pointer" value={timeframeFilter} onChange={(e) => setTimeframeFilter(e.target.value)}>
                <option value="7d">Date: Last 7 Days</option>
                <option value="24h">Date: Last 24 Hours</option>
                <option value="30d">Date: Last 30 Days</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <select className="w-full bg-surface-container-low px-3 py-2 rounded-xl text-xs font-medium text-on-surface focus:outline-none cursor-pointer" value={urgencyFilter} onChange={(e) => setUrgencyFilter(e.target.value)}>
                <option value="all">Urgency: All</option>
                <option value="4h">Resurfacing &lt; 4h</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between pt-1 gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-on-surface-variant font-medium text-[11px]">Applied Filters:</span>
              {categoryFilter !== "all" && (
                <button type="button" onClick={() => setCategoryFilter("all")} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-semibold text-[11px]">
                  Category: {categoryFilter}
                  <PortalIcon name="close" className="text-[13px] text-on-surface-variant" />
                </button>
              )}
              {operatorFilter !== "all" && (
                <button type="button" onClick={() => setOperatorFilter("all")} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-semibold text-[11px]">
                  Operator: {operatorFilter}
                  <PortalIcon name="close" className="text-[13px] text-on-surface-variant" />
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-semibold text-[11px]">
                Bucket: {activeTab === "snoozed" ? `Snoozed (${snoozedCount})` : `Resolved (${resolvedCount})`}
              </span>
            </div>
            <button
              className="text-tertiary hover:underline font-semibold text-[11px] flex items-center gap-1"
              type="button"
              onClick={() => {
                setSearch("");
                setCategoryFilter("all");
                setOperatorFilter("all");
                setTimeframeFilter("7d");
                setUrgencyFilter("all");
              }}
            >
              <PortalIcon name="filter_alt_off" className="text-[14px]" />
              Clear Filters
            </button>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="bg-surface-container text-[11px] font-bold uppercase tracking-wider text-on-surface-variant border-b border-surface-container-high">
                  <th className="py-3.5 ps-6 pe-3 w-10">
                    <input checked={allSelected} onChange={handleToggleAll} className="rounded text-primary accent-primary cursor-pointer" type="checkbox" aria-label="Select all rows" />
                  </th>
                  <th className="py-3.5 px-4 font-bold">Task &amp; Entity</th>
                  <th className="py-3.5 px-4 font-bold">Category</th>
                  <th className="py-3.5 px-4 font-bold">{activeTab === "snoozed" ? "Snoozed At" : "Resolved At"}</th>
                  <th className="py-3.5 px-4 font-bold">{activeTab === "snoozed" ? "Snoozed By" : "Authorized By"}</th>
                  <th className="py-3.5 px-4 font-bold max-w-xs">{activeTab === "snoozed" ? "Snooze Reason & Operational Notes" : "Resolution Verdict"}</th>
                  <th className="py-3.5 px-4 font-bold">{activeTab === "snoozed" ? "Resurfaces At / SLA" : "Resolution Time"}</th>
                  <th className="py-3.5 ps-4 pe-6 text-end font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low text-xs text-on-surface">
                {pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-muted-foreground">
                      No {activeTab} history items match the active filters.
                    </td>
                  </tr>
                ) : (
                  pagedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-container-low/60 transition-colors group">
                      <td className="py-4 ps-6 pe-3 align-top">
                        <input
                          checked={selectedIds.includes(row.id)}
                          onChange={() =>
                            setSelectedIds((prev) =>
                              prev.includes(row.id) ? prev.filter((id) => id !== row.id) : [...prev, row.id],
                            )
                          }
                          className="rounded text-primary accent-primary cursor-pointer mt-1"
                          type="checkbox"
                        />
                      </td>
                      <td className="py-4 px-4 align-top">
                        <div className="flex flex-col gap-1">
                          <button type="button" onClick={() => navigate("pending-task-detail")} className="text-start font-bold text-on-surface text-sm group-hover:text-primary transition-colors">
                            {row.title}
                          </button>
                          <span className="font-mono text-[11px] text-tertiary font-bold tracking-tight">{row.id}</span>
                          <span className="text-[11px] text-on-surface-variant">{row.entityLine}</span>
                        </div>
                      </td>
                      <td className="py-4 px-4 align-top">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-secondary-container text-on-secondary-container">{row.category}</span>
                      </td>
                      <td className="py-4 px-4 align-top whitespace-nowrap">
                        <div className="font-medium text-on-surface">{row.timestamp}</div>
                        <div className="text-[11px] text-on-surface-variant">{row.timestampSub}</div>
                      </td>
                      <td className="py-4 px-4 align-top">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-[11px] font-bold text-primary-foreground">{row.operatorInitials}</div>
                          <div className="flex flex-col">
                            <span className="font-semibold text-on-surface leading-tight">{row.operator}</span>
                            <span className="text-[10px] text-on-surface-variant">{row.operatorRole}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 align-top">
                        <div className="max-w-xs space-y-1">
                          <p className="text-on-surface text-xs leading-relaxed">{row.reason}</p>
                          <div className="text-[10px] font-mono text-muted-foreground">{row.extraRef}</div>
                        </div>
                      </td>
                      <td className="py-4 px-4 align-top whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold w-fit ${row.urgent ? "bg-error-container text-destructive-foreground-container" : "bg-surface-container text-on-surface-variant"}`}>
                            {row.resurfaceOrTime}
                          </span>
                          <span className="text-[11px] text-on-surface-variant font-mono">{row.resurfaceSub}</span>
                        </div>
                      </td>
                      <td className="py-4 ps-4 pe-6 align-top text-end whitespace-nowrap">
                        {activeTab === "snoozed" ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              className="px-3 py-1.5 rounded-xl bg-surface-container-lowest text-primary text-xs font-bold hover:bg-primary hover:text-primary-foreground shadow-sm transition-all flex items-center gap-1"
                              type="button"
                              onClick={() => handleWakeNow(row)}
                            >
                              <PortalIcon name="alarm_on" className="text-[15px]" />
                              Wake Now
                            </button>
                            <button
                              className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container transition-colors"
                              title="Reopen with Audit Note"
                              type="button"
                              onClick={() => {
                                setReopenTarget(row);
                                setSo0(true);
                              }}
                            >
                              <PortalIcon name="undo" className="text-[18px]" />
                            </button>
                          </div>
                        ) : (
                          <button
                            className="px-3 py-1.5 rounded-xl bg-surface-container text-error text-xs font-bold hover:bg-error-container transition-all flex items-center gap-1 ms-auto"
                            type="button"
                            onClick={() => {
                              setReopenTarget(row);
                              setSo0(true);
                            }}
                          >
                            <PortalIcon name="undo" className="text-[15px]" />
                            Reopen Task
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-6 py-4 bg-surface-container flex flex-wrap items-center justify-between gap-4 text-xs text-on-surface-variant">
            <div className="flex items-center gap-2">
              <span>
                Showing <strong className="text-on-surface font-semibold">{pagedRows.length}</strong> of{" "}
                <strong className="text-on-surface font-semibold">{filtered.length}</strong> {activeTab} tasks
                {selectedIds.length > 0 ? ` · ${selectedIds.length} selected` : ""}
              </span>
              <span className="text-muted-foreground/60">|</span>
              <span>Per page:</span>
              <select
                className="bg-surface-container-lowest rounded-lg px-2 py-1 text-xs text-on-surface border-none focus:outline-none"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>
            <div className="flex items-center gap-1">
              <button
                className="p-2 rounded-xl text-on-surface hover:bg-surface-container-high disabled:opacity-40"
                disabled={safePage <= 1}
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <PortalIcon name="chevron_left" className="text-[16px]" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p)}
                  className={`w-8 h-8 rounded-xl font-bold text-xs ${
                    p === safePage ? "bg-primary text-primary-foreground" : "text-on-surface-variant hover:bg-surface-container-high"
                  }`}
                >
                  {p}
                </button>
              ))}
              <button
                className="p-2 rounded-xl text-on-surface hover:bg-surface-container-high disabled:opacity-40"
                disabled={safePage >= totalPages}
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <PortalIcon name="chevron_right" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-surface-container-low flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-surface-container flex items-center justify-center text-primary shrink-0 shadow-sm"><PortalIcon name="account_tree" className="text-xl" /></div>
            <div className="space-y-1">
              <div className="flex items-center gap-2"><h4 className="font-headline font-semibold text-sm text-on-surface">Dual-Custody Operational Safeguards Active</h4><span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant">FIPS-140-3</span></div>
              <p className="text-xs text-on-surface-variant max-w-2xl">Tasks modified in this history retain cryptographic audit traces. Any manual waking or reopening creates a signed state transition on the institutional immutable ledger.</p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-on-surface-variant bg-surface-container px-3 py-1.5 rounded-xl">Ledger Block: #8,419,021</span>
        </div>

        <div className="p-6 rounded-2xl bg-surface-container-lowest shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-container pb-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <PortalIcon name="verified" className="text-base text-primary" />
              Statutory Accountability &amp; Immutable Audit Record
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono text-on-surface-variant">
              <span>Node: <strong>LD4-OPS-WORM-01</strong></span>
              <span className="text-muted-foreground/60">|</span>
              <span>Cluster Live: <strong>99.98% SLA</strong></span>
            </div>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            In accordance with <strong>SEC Rule 17a-4(f)</strong> and <strong>FINRA Rule 4511</strong>, all snooze transitions, wake triggers, and resolution sign-offs are hashed into the tamper-evident WORM operational audit stream.
          </p>
          <div className="p-3 rounded-xl bg-surface-container-low flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-on-surface-variant">
            <div className="flex items-center gap-2 truncate">
              <span className="font-semibold text-on-surface">Audit Merkle Root:</span>
              <span className="text-primary truncate">0x9f4a218de8190c42738bca8812c3fe09121ba897a518</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1 text-primary font-bold"><span className="w-2 h-2 rounded-full bg-primary"></span>HSM Validated</span>
              <button className="text-tertiary hover:underline text-[11px] font-sans font-bold" type="button" onClick={() => setShowMerkleProof((v) => !v)}>
                {showMerkleProof ? "Hide Raw Merkle Proof" : "View Raw Merkle Proof →"}
              </button>
            </div>
          </div>
          {showMerkleProof && (
            <pre className="p-3 rounded-xl bg-inverse-surface text-inverse-on-surface font-mono text-[11px] overflow-x-auto">
{`{"merkleRoot":"0x9f4a218de8190c42738bca8812c3fe09121ba897a518","node":"LD4-OPS-WORM-01","block":8419021,"sig":"ECDSA-P384-VALID"}`}
            </pre>
          )}
        </div>
      </div>

      {so0 && (
        <div className="fixed inset-0 top-16 start-72 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <div className="relative w-full max-w-xl rounded-2xl bg-surface-container-lowest shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-2.5 bg-surface-container-high flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <PortalIcon name="lock_reset" className="text-[16px] text-tertiary" />
                <span className="font-mono text-[10px] font-bold tracking-wider text-on-surface-variant uppercase">DUAL-CUSTODY GOVERNANCE · SEC RULE 17A-4(F) &amp; FINRA 4511 · WORM AUDIT LOGGED</span>
              </div>
              <span className="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase bg-surface-variant text-on-surface-variant">ACTION: REOPEN_TRIAGE</span>
            </div>
            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-tertiary-container/30 flex items-center justify-center shrink-0"><PortalIcon name="emergency_home" className="text-2xl text-tertiary" fill /></div>
                <div className="space-y-1">
                  <h2 className="font-headline text-xl font-semibold text-on-surface tracking-tight leading-snug">Reopen Task &amp; Break Deferral Quorum?</h2>
                  <p className="text-xs leading-relaxed text-on-surface-variant">Reopening an archived or snoozed task aborts the active deferral schedule, restores the item to the live operator queue with SLA clock reset, and mandates an immutable audit ledger entry.</p>
                </div>
              </div>

              <div className="rounded-xl bg-surface-container-low p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-on-surface">{reopenTarget.id}</span>
                      <span className="text-xs text-on-surface-variant font-medium">{reopenTarget.title}</span>
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground">{reopenTarget.entityLine}</div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-error-container text-destructive-foreground-container shrink-0">{reopenTarget.category}</span>
                </div>
                <div className="flex items-start gap-2 bg-surface-container/60 p-2.5 rounded-lg text-[11px] text-muted-foreground">
                  <PortalIcon name="sticky_note_2" className="text-[14px] shrink-0 text-muted-foreground mt-0.5" />
                  <span className="italic">&quot;{reopenTarget.reason}&quot;</span>
                </div>
              </div>

              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-on-surface flex items-center gap-1" htmlFor="reopen-justification">Mandatory Reopen Justification <span className="text-error">*</span></label>
                    <span className="text-[11px] font-mono text-on-surface-variant">{reopenReason.trim().length} chars (min 50)</span>
                  </div>
                  <textarea
                    className="w-full bg-surface-container rounded-xl p-3 text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary transition-all resize-none leading-relaxed"
                    id="reopen-justification"
                    rows={3}
                    value={reopenReason}
                    onChange={(e) => setReopenReason(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="font-bold text-on-surface" htmlFor="queue-select">Target Queue Assignment</label>
                    <select
                      className="w-full bg-surface-container rounded-xl px-3 py-2.5 text-xs text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                      id="queue-select"
                      value={reopenAssignee}
                      onChange={(e) => setReopenAssignee(e.target.value)}
                    >
                      <option>Elena Althaus (Senior Risk Desk)</option>
                      <option>Marcus Vance (Principal Platform Admin)</option>
                      <option>Unassigned Triage Queue</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-on-surface">Escalation Priority</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className={`flex items-center justify-center p-2 rounded-xl text-[11px] font-semibold text-center cursor-pointer ${reopenPriority === "urgent" ? "bg-tertiary-container text-on-tertiary-container" : "bg-surface-container text-on-surface"}`}>
                        <input checked={reopenPriority === "urgent"} onChange={() => setReopenPriority("urgent")} className="sr-only" name="priority" type="radio" />
                        <span>Urgent / SLA (30m)</span>
                      </label>
                      <label className={`flex items-center justify-center p-2 rounded-xl text-[11px] font-semibold text-center cursor-pointer ${reopenPriority === "standard" ? "bg-tertiary-container text-on-tertiary-container" : "bg-surface-container text-on-surface"}`}>
                        <input checked={reopenPriority === "standard"} onChange={() => setReopenPriority("standard")} className="sr-only" name="priority" type="radio" />
                        <span>Standard Queue</span>
                      </label>
                    </div>
                  </div>
                </div>
                <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low cursor-pointer hover:bg-surface-container transition-colors">
                  <input checked={dualCustodyAck} onChange={(e) => setDualCustodyAck(e.target.checked)} className="mt-0.5 w-4 h-4 rounded text-primary accent-primary cursor-pointer" type="checkbox" />
                  <span className="text-[11px] leading-snug text-on-surface select-none">I acknowledge that dual-custody approval is triggered and an unrevocable state transition will be hashed to the Merkle ledger.</span>
                </label>
              </div>
            </div>
            <div className="px-6 py-4 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3">
              <button className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-high transition-colors" type="button" onClick={() => setSo0(false)}>Cancel &amp; Keep Deferral</button>
              <button className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-tertiary text-on-tertiary hover:opacity-95 text-xs font-semibold shadow-md flex items-center justify-center gap-2" type="button" onClick={handleConfirmReopen}>
                <span>Confirm &amp; Reopen to Active Queue</span>
                <PortalIcon name="sync" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
