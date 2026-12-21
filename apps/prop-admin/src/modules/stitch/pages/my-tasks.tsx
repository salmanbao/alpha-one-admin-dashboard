"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type TaskStatus = "Open" | "In Progress" | "Snoozed" | "Resolved";
type TaskPriority = "Critical" | "High" | "Medium" | "Low";
type TaskCategory = "Treasury" | "Risk Rules" | "Compliance" | "Challenges" | "Platform Tech" | "Marketing";
type DueBucket = "overdue" | "today" | "this-week";

interface MyTaskItem {
  id: string;
  title: string;
  actorName: string;
  actorIcon: string;
  metaChips: string[];
  category: TaskCategory;
  categoryIcon: string;
  priority: TaskPriority;
  status: TaskStatus;
  assignedAt: string;
  dueLabel: string;
  dueBucket: DueBucket;
  dueIcon: string;
  primaryAction: string;
}

const INITIAL_TASKS: MyTaskItem[] = [
  {
    id: "#TSK-94182",
    title: "Authorize Tier-1 Profit Split ($24,500.00)",
    actorName: "Elena Althaus",
    actorIcon: "person",
    metaChips: ["PO: #PO-8841", "MT5: #MT5-882049", "Bank Wire / Wise"],
    category: "Treasury",
    categoryIcon: "account_balance",
    priority: "Critical",
    status: "Open",
    assignedAt: "Today 11:20 UTC",
    dueLabel: "In 42m (SLA Warning)",
    dueBucket: "today",
    dueIcon: "timer",
    primaryAction: "Authorize",
  },
  {
    id: "#TSK-94179",
    title: "Review Disputed High-Watermark Breach",
    actorName: "David Zhao",
    actorIcon: "gavel",
    metaChips: ["MT5: #MT5-774012", "Drawdown Ticket: #DXT-88910", "Spike Audit Req."],
    category: "Risk Rules",
    categoryIcon: "security",
    priority: "Critical",
    status: "In Progress",
    assignedAt: "Today 09:15 UTC",
    dueLabel: "Overdue by 34m",
    dueBucket: "overdue",
    dueIcon: "emergency_home",
    primaryAction: "Resolve",
  },
  {
    id: "#TSK-94166",
    title: "Sumsub PEP False-Positive Clearing",
    actorName: "Sarah Jenkins",
    actorIcon: "person",
    metaChips: ["KYC Ref: #KYC-94185", "Jurisdiction: United Kingdom", "PEP Tier 3 Match"],
    category: "Compliance",
    categoryIcon: "policy",
    priority: "High",
    status: "Open",
    assignedAt: "Today 12:00 UTC",
    dueLabel: "In 1h 50m",
    dueBucket: "today",
    dueIcon: "hourglass_top",
    primaryAction: "Review",
  },
  {
    id: "#TSK-94154",
    title: "Verify Phase 2 Funded Allocation ($200k)",
    actorName: "Liam Henderson",
    actorIcon: "person",
    metaChips: ["Account: #MT5-901824", "Challenge: Stellar 2-Step Elite", "Profit Target 100% Passed"],
    category: "Challenges",
    categoryIcon: "emoji_events",
    priority: "High",
    status: "Open",
    assignedAt: "Today 13:10 UTC",
    dueLabel: "Today 17:30 UTC",
    dueBucket: "today",
    dueIcon: "today",
    primaryAction: "Authorize",
  },
  {
    id: "#TSK-94098",
    title: "Reconcile Broker Bridge FIX Socket Jitter",
    actorName: "BLC Bridge #BRG-8821",
    actorIcon: "hub",
    metaChips: ["Enclave: Equinix LD4 (Rack C-14)", "Packets Drop 0.04%"],
    category: "Platform Tech",
    categoryIcon: "dns",
    priority: "Medium",
    status: "In Progress",
    assignedAt: "Yesterday 18:30 UTC",
    dueLabel: "Tomorrow 12:00 UTC",
    dueBucket: "this-week",
    dueIcon: "calendar_clock",
    primaryAction: "Review",
  },
  {
    id: "#TSK-94042",
    title: "Approve VIP Affiliate Commission Tier",
    actorName: "Alpha Capital Media",
    actorIcon: "campaign",
    metaChips: ["Ref: #AFF-9410", "Proposed Tier: 18% Recurring Net Revenue"],
    category: "Marketing",
    categoryIcon: "storefront",
    priority: "Medium",
    status: "Snoozed",
    assignedAt: "Today 08:30 UTC",
    dueLabel: "Tomorrow 18:00 UTC",
    dueBucket: "this-week",
    dueIcon: "event",
    primaryAction: "Wake",
  },
  {
    id: "#TSK-94002",
    title: "Secondary Sign-off for Manual Refund",
    actorName: "Marco Rossi",
    actorIcon: "person",
    metaChips: ["Refund ID: #RF-1084", "Amount: €340.00 (Billing Discrepancy)", "Stripe Dual-Key"],
    category: "Treasury",
    categoryIcon: "account_balance",
    priority: "Low",
    status: "Open",
    assignedAt: "Today 13:40 UTC",
    dueLabel: "In 2d 4h",
    dueBucket: "this-week",
    dueIcon: "update",
    primaryAction: "Sign Off",
  },
];

export function MyTasksStitchPage() {
  const { navigate } = usePlatform();
  const [tasks, setTasks] = React.useState<MyTaskItem[]>(INITIAL_TASKS);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | TaskStatus>("all");
  const [priorityFilter, setPriorityFilter] = React.useState<"all" | TaskPriority>("all");
  const [categoryFilter, setCategoryFilter] = React.useState<"all" | TaskCategory>("all");
  const [dueFilter, setDueFilter] = React.useState<"all" | DueBucket>("all");
  const [groupByStatus, setGroupByStatus] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [menuTaskId, setMenuTaskId] = React.useState<string | null>(null);
  const [inspectTask, setInspectTask] = React.useState<MyTaskItem | null>(null);
  const [resolutionNote, setResolutionNote] = React.useState("");

  useEscapeKey(Boolean(inspectTask), () => setInspectTask(null));
  useEscapeKey(Boolean(menuTaskId), () => setMenuTaskId(null));

  const filteredTasks = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (dueFilter !== "all" && t.dueBucket !== dueFilter) return false;
      if (!q) return true;
      return `${t.id} ${t.title} ${t.actorName} ${t.category} ${t.metaChips.join(" ")}`.toLowerCase().includes(q);
    });
    if (groupByStatus) {
      const order: Record<TaskStatus, number> = { Open: 0, "In Progress": 1, Snoozed: 2, Resolved: 3 };
      return [...list].sort((a, b) => order[a.status] - order[b.status]);
    }
    return list;
  }, [tasks, search, statusFilter, priorityFilter, categoryFilter, dueFilter, groupByStatus]);

  const activeCount = tasks.filter((t) => t.status !== "Resolved").length;
  const dueTodayCount = tasks.filter((t) => t.dueBucket === "today" && t.status !== "Resolved").length;
  const overdueCount = tasks.filter((t) => t.dueBucket === "overdue" && t.status !== "Resolved").length;
  const resolvedCount = 19 + tasks.filter((t) => t.status === "Resolved").length;

  const allSelected = filteredTasks.length > 0 && filteredTasks.every((t) => selectedIds.includes(t.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredTasks.map((t) => t.id));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleTransitionTask = (task: MyTaskItem, nextStatus: TaskStatus, summaryAction: string) => {
    setTasks((prev) =>
      prev.map((item) =>
        item.id === task.id
          ? {
              ...item,
              status: nextStatus,
              primaryAction: nextStatus === "Snoozed" ? "Wake" : nextStatus === "Resolved" ? "Reopen" : "Resolve",
            }
          : item,
      ),
    );
    setMenuTaskId(null);
    recordAudit({
      action: `${summaryAction}: ${task.id}`,
      entity: "task",
      entityId: task.id,
      summary: `${summaryAction} "${task.title}" (${task.actorName}) -> ${nextStatus}.`,
    });
    toast({
      title: `${task.id} ${nextStatus}`,
      description: `${summaryAction} completed for ${task.actorName}.`,
    });
  };

  const handleBulkResolve = () => {
    if (!selectedIds.length) return;
    setTasks((prev) =>
      prev.map((item) =>
        selectedIds.includes(item.id)
          ? { ...item, status: "Resolved", primaryAction: "Reopen" }
          : item,
      ),
    );
    recordAudit({
      action: "Bulk resolved operator tasks",
      entity: "task",
      entityId: selectedIds.join(","),
      summary: `Resolved ${selectedIds.length} selected operational dispatch tasks.`,
    });
    toast({
      title: `${selectedIds.length} task(s) resolved`,
      description: "Dispatched sign-offs sealed to WORM compliance ledger.",
    });
    setSelectedIds([]);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredTasks,
      [
        { key: "id", header: "Task ID", value: (t) => t.id },
        { key: "title", header: "Title", value: (t) => t.title },
        { key: "actorName", header: "Entity / Trader", value: (t) => t.actorName },
        { key: "category", header: "Category", value: (t) => t.category },
        { key: "priority", header: "Priority", value: (t) => t.priority },
        { key: "status", header: "Status", value: (t) => t.status },
        { key: "assignedAt", header: "Assigned At", value: (t) => t.assignedAt },
        { key: "dueLabel", header: "Due / SLA", value: (t) => t.dueLabel },
      ],
      "my-tasks-dispatch.csv",
    );
    recordAudit({
      action: "Exported My Tasks CSV",
      entity: "task",
      entityId: "my-tasks",
      summary: `Exported ${filteredTasks.length} filtered operational tasks.`,
    });
    toast({ title: "CSV exported", description: `Downloaded ${filteredTasks.length} operational tasks.` });
  };

  return (
    <>
      <div className="flex flex-col w-full pb-16 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 py-2">
          <div className="flex flex-wrap items-center gap-3">
            <nav className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
              <button
                type="button"
                onClick={() => navigate("overview")}
                className="hover:text-primary transition-colors flex items-center gap-1"
              >
                <PortalIcon name="home" className="text-[15px]" />
                <span>Home</span>
              </button>
              <span className="text-muted-foreground/60 text-[11px]">/</span>
              <button
                type="button"
                onClick={() => navigate("overview")}
                className="hover:text-primary transition-colors cursor-pointer"
              >
                Platform Operations
              </button>
              <span className="text-muted-foreground/60 text-[11px]">/</span>
              <button
                type="button"
                onClick={() => navigate("pending-tasks")}
                className="hover:text-primary transition-colors cursor-pointer"
              >
                Operational Hub
              </button>
              <span className="text-muted-foreground/60 text-[11px]">/</span>
              <span className="text-on-surface font-semibold">My Tasks</span>
            </nav>
            <span className="inline-block w-1 h-1 rounded-full bg-border"></span>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-surface-container-high text-xs text-on-surface">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
              </span>
              <span className="font-medium text-[11px]">Assigned Operator:</span>
              <span className="font-semibold text-[11px] text-primary">Marcus Vance (CRO · L5)</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-muted-foreground">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface">
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
              <span>
                LD4-Edge: <strong className="font-semibold text-on-surface">0.38ms</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface">
              <PortalIcon name="verified" className="text-[13px] text-tertiary" />
              <span>FINRA 4511 &amp; SEC 17a-4</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-secondary-container text-on-secondary-container">
              <PortalIcon name="key" className="text-[13px] text-primary" />
              <span className="font-semibold">HSM Signed</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-2">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex items-center gap-3">
              <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight text-on-surface">My Tasks</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-bold tracking-wider uppercase">
                Active Dispatch
              </span>
            </div>
            <p className="text-sm md:text-base text-muted-foreground font-body leading-relaxed">
              Personal operational dispatch — {activeCount} active tasks assigned to you requiring administrative authorization, risk sign-off, or compliance review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate("pending-tasks")}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold shadow-sm transition-all hover:shadow"
            >
              <span>Switch to all pending (47)</span>
              <PortalIcon name="arrow_outward" className="text-[15px] text-primary" />
            </button>
            <button
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold shadow-sm transition-all ${
                groupByStatus
                  ? "bg-primary-fixed text-primary-foreground-fixed"
                  : "bg-surface-container hover:bg-surface-container-high text-on-surface"
              }`}
              id="toggleGroupingBtn"
              type="button"
              onClick={() => {
                setGroupByStatus((prev) => !prev);
                toast({
                  title: !groupByStatus ? "Grouped by status" : "Ungrouped dispatch view",
                  description: !groupByStatus ? "Ordered Open -> In Progress -> Snoozed -> Resolved." : "Restored default SLA order.",
                });
              }}
            >
              <PortalIcon name="view_agenda" className="text-[16px] text-muted-foreground" />
              <span id="groupToggleText">{groupByStatus ? "Grouped by Status ✓" : "Group by Status"}</span>
            </button>
            <button
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground hover:bg-on-primary-fixed-variant text-xs font-semibold shadow-sm transition-all hover:shadow-md"
              type="button"
              onClick={handleExportCsv}
            >
              <PortalIcon name="download" className="text-[16px]" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between">
            <div className="absolute -end-4 -bottom-4 w-24 h-24 rounded-full bg-primary/5 pointer-events-none"></div>
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground">Assigned to Me</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-3xl font-headline font-bold text-on-surface">{activeCount}</span>
                  <span className="text-xs font-medium text-muted-foreground">Active Tasks</span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-primary">
                <PortalIcon name="assignment_ind" className="text-[20px]" />
              </div>
            </div>
            <div className="mt-4 pt-3 flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-tertiary-container/30 text-on-tertiary-container text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                <span>{tasks.filter((t) => (t.priority === "Critical" || t.priority === "High") && t.status !== "Resolved").length} High/Critical</span>
              </div>
              <span className="text-[11px] text-muted-foreground font-mono">Capacity 58%</span>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between">
            <div className="absolute -end-4 -bottom-4 w-24 h-24 rounded-full bg-tertiary/5 pointer-events-none"></div>
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs uppercase font-bold tracking-wider text-muted-foreground">Due Today</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-3xl font-headline font-bold text-on-surface">{dueTodayCount}</span>
                  <span className="text-xs font-medium text-muted-foreground">Target Sign-offs</span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-tertiary">
                <PortalIcon name="schedule" className="text-[20px]" />
              </div>
            </div>
            <div className="mt-4 pt-3 flex items-center gap-2">
              <span className="text-xs text-muted-foreground truncate">Payout authorizations &amp; KYC PEP reviews</span>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between">
            <div className="absolute -end-4 -bottom-4 w-24 h-24 rounded-full bg-error/10 pointer-events-none"></div>
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs uppercase font-bold tracking-wider text-error">Overdue</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-3xl font-headline font-bold text-error">{overdueCount}</span>
                  <span className="text-xs font-medium text-error font-semibold">Action Required</span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-error-container text-error flex items-center justify-center">
                <PortalIcon name="warning" className="text-[20px]" />
              </div>
            </div>
            <div className="mt-4 pt-3 flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-error text-destructive-foreground text-xs font-semibold">
                <PortalIcon name="alarm" className="text-[12px]" />
                <span>{overdueCount > 0 ? "SLA Breached by 34m" : "SLA Compliant"}</span>
              </div>
              <span className="text-[11px] text-muted-foreground truncate max-w-[110px]" title="High-watermark drawdown dispute">
                Drawdown dispute
              </span>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between">
            <div className="absolute -end-4 -bottom-4 w-24 h-24 rounded-full bg-primary/10 pointer-events-none"></div>
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs uppercase font-bold tracking-wider text-primary">Resolved This Week</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-3xl font-headline font-bold text-primary">{resolvedCount}</span>
                  <span className="text-xs font-medium text-muted-foreground">Dispatched</span>
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-primary-fixed text-primary-foreground-fixed flex items-center justify-center">
                <PortalIcon name="task_alt" className="text-[20px]" />
              </div>
            </div>
            <div className="mt-4 pt-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                <PortalIcon name="trending_up" className="text-[14px]" />
                <span>+4 vs last week</span>
              </span>
              <span className="text-[11px] font-mono text-muted-foreground">Avg speed: 18m</span>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-high shadow-sm space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[260px]">
              <PortalIcon name="search" className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[18px] text-muted-foreground" />
              <input
                className="w-full bg-surface-container-lowest ps-10 pe-4 py-2 rounded-xl text-xs text-on-surface placeholder:text-muted-foreground focus:outline-none focus:bg-surface-container-lowest shadow-sm transition-all"
                id="taskSearchInput"
                placeholder="Filter my tasks by title, account ID, or trader..."
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="relative">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | TaskStatus)}
                className="appearance-none bg-surface-container-lowest ps-3.5 pe-8 py-2 rounded-xl text-xs font-medium text-on-surface focus:outline-none shadow-sm cursor-pointer hover:bg-surface"
                id="filterStatus"
              >
                <option value="all">Status: All</option>
                <option value="Open">Status: Open</option>
                <option value="In Progress">Status: In Progress</option>
                <option value="Snoozed">Status: Snoozed</option>
                <option value="Resolved">Status: Resolved</option>
              </select>
              <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground pointer-events-none" />
            </div>
            <div className="relative">
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as "all" | TaskPriority)}
                className="appearance-none bg-surface-container-lowest ps-3.5 pe-8 py-2 rounded-xl text-xs font-medium text-on-surface focus:outline-none shadow-sm cursor-pointer hover:bg-surface"
                id="filterPriority"
              >
                <option value="all">Priority: All</option>
                <option value="Critical">Priority: Critical</option>
                <option value="High">Priority: High</option>
                <option value="Medium">Priority: Medium</option>
                <option value="Low">Priority: Low</option>
              </select>
              <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground pointer-events-none" />
            </div>
            <div className="relative">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as "all" | TaskCategory)}
                className="appearance-none bg-surface-container-lowest ps-3.5 pe-8 py-2 rounded-xl text-xs font-medium text-on-surface focus:outline-none shadow-sm cursor-pointer hover:bg-surface"
                id="filterCategory"
              >
                <option value="all">Category: All Categories</option>
                <option value="Treasury">Treasury</option>
                <option value="Risk Rules">Risk Rules</option>
                <option value="Compliance">Compliance &amp; AML</option>
                <option value="Challenges">Challenges</option>
                <option value="Platform Tech">Platform Tech</option>
                <option value="Marketing">Marketing &amp; VIP</option>
              </select>
              <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground pointer-events-none" />
            </div>
            <div className="relative">
              <select
                value={dueFilter}
                onChange={(e) => setDueFilter(e.target.value as "all" | DueBucket)}
                className="appearance-none bg-surface-container-lowest ps-3.5 pe-8 py-2 rounded-xl text-xs font-medium text-on-surface focus:outline-none shadow-sm cursor-pointer hover:bg-surface"
                id="filterDue"
              >
                <option value="all">Due Date: All Timelines</option>
                <option value="overdue">Overdue SLA</option>
                <option value="today">Due Today</option>
                <option value="this-week">This Week</option>
              </select>
              <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-muted-foreground pointer-events-none" />
            </div>
            <button
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
              id="clearFiltersBtn"
              type="button"
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
                setPriorityFilter("all");
                setCategoryFilter("all");
                setDueFilter("all");
              }}
            >
              <PortalIcon name="filter_alt_off" className="text-[15px]" />
              <span>Clear Filters</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Active Query:</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-surface-container-lowest text-on-surface text-[11px] shadow-sm">
                Scope: Marcus Vance (Me)
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-surface-container-lowest text-on-surface text-[11px] shadow-sm">
                Active ({activeCount})
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-surface-container-lowest text-on-surface text-[11px] shadow-sm">
                SLA Active Mode
              </span>
            </div>
            {selectedIds.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleBulkResolve}
                  className="px-3 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-semibold shadow-sm"
                >
                  Resolve Selected ({selectedIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2.5 py-1 rounded-lg bg-surface-container text-xs font-medium text-on-surface"
                >
                  Clear Selection
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-surface-container-lowest shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-x-auto w-full">
            <table className="w-full text-start border-collapse" id="tasksTable">
              <thead>
                <tr className="bg-surface-container-low text-muted-foreground text-[11px] font-bold uppercase tracking-wider">
                  <th className="py-3.5 ps-6 pe-3 w-10">
                    <input
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded text-primary focus:ring-0 cursor-pointer accent-primary"
                      id="selectAllTasks"
                      type="checkbox"
                    />
                  </th>
                  <th className="py-3.5 px-4 font-semibold">Task &amp; Related Entity</th>
                  <th className="py-3.5 px-4 font-semibold">Category</th>
                  <th className="py-3.5 px-4 font-semibold">Priority</th>
                  <th className="py-3.5 px-4 font-semibold">Status</th>
                  <th className="py-3.5 px-4 font-semibold">Assigned At</th>
                  <th className="py-3.5 px-4 font-semibold">Due / SLA Target</th>
                  <th className="py-3.5 ps-4 pe-6 text-end font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container text-xs text-on-surface" id="tasksTableBody">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-xs text-muted-foreground">
                      No tasks match your filters. Click Clear Filters to view all assigned tasks.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => {
                    const checked = selectedIds.includes(task.id);
                    const nextStatus: TaskStatus =
                      task.status === "Snoozed" ? "Open" : task.status === "Resolved" ? "Open" : "Resolved";
                    const actionLabel =
                      task.status === "Resolved" ? "Reopen" : task.status === "Snoozed" ? "Wake" : task.primaryAction;

                    return (
                      <tr
                        key={task.id}
                        className={`hover:bg-surface-container-low/70 transition-colors group ${
                          task.dueBucket === "overdue" && task.status !== "Resolved"
                            ? "bg-error-container/10"
                            : task.status === "Snoozed"
                              ? "opacity-85"
                              : ""
                        }`}
                      >
                        <td className="py-4 ps-6 pe-3 align-top">
                          <input
                            checked={checked}
                            onChange={() => toggleRow(task.id)}
                            className="task-checkbox w-4 h-4 rounded text-primary focus:ring-0 cursor-pointer accent-primary"
                            type="checkbox"
                          />
                        </td>
                        <td className="py-4 px-4 align-top">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setInspectTask(task)}
                                className="font-headline font-semibold text-sm text-on-surface hover:text-primary cursor-pointer leading-tight text-start"
                              >
                                {task.title}
                              </button>
                              <span className="font-mono text-[11px] text-muted-foreground font-medium">{task.id}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground font-body">
                              <span className="inline-flex items-center gap-1 font-semibold text-on-surface">
                                <PortalIcon name={task.actorIcon} className="text-[13px] text-primary" />
                                <span>{task.actorName}</span>
                              </span>
                              {task.metaChips.map((chip) => (
                                <React.Fragment key={chip}>
                                  <span>•</span>
                                  <span className="font-mono">{chip}</span>
                                </React.Fragment>
                              ))}
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-4 align-top">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container font-medium text-on-surface text-[11px]">
                            <PortalIcon name={task.categoryIcon} className="text-[13px] text-primary" />
                            <span>{task.category}</span>
                          </span>
                        </td>
                        <td className="py-4 px-4 align-top">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold text-[11px] ${
                              task.priority === "Critical"
                                ? "bg-error-container text-error"
                                : task.priority === "High"
                                  ? "bg-tertiary-container/30 text-on-tertiary-container"
                                  : "bg-surface-container-high text-on-surface"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                task.priority === "Critical"
                                  ? "bg-error"
                                  : task.priority === "High"
                                    ? "bg-tertiary"
                                    : "bg-muted-foreground"
                              }`}
                            ></span>
                            <span>{task.priority}</span>
                          </span>
                        </td>
                        <td className="py-4 px-4 align-top">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold text-[11px] ${
                              task.status === "Resolved"
                                ? "bg-primary-fixed text-primary-foreground-fixed"
                                : task.status === "Snoozed"
                                  ? "bg-secondary-container text-on-secondary-container"
                                  : task.status === "In Progress"
                                    ? "bg-tertiary-container/40 text-on-tertiary-container"
                                    : "bg-surface-container text-on-surface"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                task.status === "Resolved"
                                  ? "bg-primary"
                                  : task.status === "In Progress"
                                    ? "bg-tertiary animate-pulse"
                                    : "bg-primary"
                              }`}
                            ></span>
                            <span>{task.status}</span>
                          </span>
                        </td>
                        <td className="py-4 px-4 align-top font-mono text-muted-foreground text-[11px]">{task.assignedAt}</td>
                        <td className="py-4 px-4 align-top">
                          <div
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold text-[11px] ${
                              task.dueBucket === "overdue" && task.status !== "Resolved"
                                ? "bg-error text-destructive-foreground shadow-sm"
                                : "bg-surface-container text-on-surface"
                            }`}
                          >
                            <PortalIcon name={task.dueIcon} className="text-[13px]" />
                            <span>{task.status === "Resolved" ? "Completed" : task.dueLabel}</span>
                          </div>
                        </td>
                        <td className="py-4 ps-4 pe-6 align-top text-end">
                          <div className="flex items-center justify-end gap-1.5 relative">
                            <button
                              type="button"
                              onClick={() => navigate("pending-task-detail")}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                              title="Open Full Task Detail Page"
                            >
                              <PortalIcon name="visibility" className="text-[17px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTransitionTask(task, nextStatus, actionLabel)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold shadow-sm transition-all ${
                                task.status === "Resolved"
                                  ? "bg-surface-container text-on-surface hover:bg-surface-container-high"
                                  : task.dueBucket === "overdue"
                                    ? "bg-error text-destructive-foreground hover:opacity-90"
                                    : "bg-primary text-primary-foreground hover:bg-on-primary-fixed-variant"
                              }`}
                            >
                              {actionLabel}
                            </button>
                            <button
                              type="button"
                              aria-label={`More actions for ${task.id}`}
                              onClick={() => setMenuTaskId(menuTaskId === task.id ? null : task.id)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                            >
                              <PortalIcon name="more_vert" className="text-[17px]" />
                            </button>
                            {menuTaskId === task.id && (
                              <div className="absolute end-0 top-9 z-30 w-44 rounded-xl bg-surface-container-lowest shadow-lg border border-border/20 py-1.5 text-start">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMenuTaskId(null);
                                    setInspectTask(task);
                                  }}
                                  className="w-full px-3 py-1.5 text-xs hover:bg-surface-container text-on-surface flex items-center gap-2"
                                >
                                  <PortalIcon name="info" className="text-[14px]" />
                                  Inspect Dispatch
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMenuTaskId(null);
                                    navigate("pending-task-detail");
                                  }}
                                  className="w-full px-3 py-1.5 text-xs hover:bg-surface-container text-on-surface flex items-center gap-2"
                                >
                                  <PortalIcon name="open_in_new" className="text-[14px]" />
                                  Full Detail View
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleTransitionTask(task, "Snoozed", "Snoozed 4h")}
                                  className="w-full px-3 py-1.5 text-xs hover:bg-surface-container text-on-surface flex items-center gap-2"
                                >
                                  <PortalIcon name="snooze" className="text-[14px]" />
                                  Snooze 4 Hours
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleTransitionTask(task, "Resolved", "Signed Off")}
                                  className="w-full px-3 py-1.5 text-xs hover:bg-surface-container text-primary font-semibold flex items-center gap-2"
                                >
                                  <PortalIcon name="check_circle" className="text-[14px]" />
                                  Mark Resolved
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="px-6 py-4 bg-surface-container-low flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="font-medium">
                Showing <strong className="text-on-surface">1–{filteredTasks.length}</strong> of{" "}
                <strong className="text-on-surface">{tasks.length}</strong> tasks assigned to Marcus Vance
              </span>
              <span className="inline-block w-1 h-1 rounded-full bg-border"></span>
              <span className={`text-primary font-semibold ${selectedIds.length === 0 ? "hidden" : ""}`} id="selectedCount">
                {selectedIds.length} selected
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                className="p-2 rounded-xl text-muted-foreground/60 bg-surface-container-lowest cursor-not-allowed"
                disabled
                type="button"
                aria-label="Previous page"
                onClick={() => toast({ title: "First page", description: "Already viewing page 1 of tasks." })}
              >
                <PortalIcon name="chevron_left" className="text-[16px]" />
              </button>
              <span className="px-3 py-1 rounded-xl bg-primary text-primary-foreground text-xs font-bold">1</span>
              <button
                className="p-2 rounded-xl text-muted-foreground/60 bg-surface-container-lowest cursor-not-allowed"
                disabled
                type="button"
                aria-label="Next page"
                onClick={() => toast({ title: "End of queue", description: "All matching tasks fit on page 1." })}
              >
                <PortalIcon name="chevron_right" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-surface-container shadow-sm flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <PortalIcon name="balance" className="text-[22px]" />
            </div>
            <div className="space-y-0.5 text-xs">
              <div className="font-bold text-on-surface">Operator Workload Balancing</div>
              <p className="text-muted-foreground leading-snug">
                {activeCount} Assigned • <strong>14.8m</strong> Mean Time to First Action • Next Auto-Rebalance in <strong>45m</strong>
              </p>
            </div>
          </div>
          <div className="lg:col-span-2 p-4 rounded-xl bg-surface-container-low shadow-sm flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
              <PortalIcon name="verified_user" className="text-[20px]" />
            </div>
            <div className="space-y-0.5 text-[11px] text-muted-foreground leading-relaxed">
              <span className="font-bold uppercase tracking-wider text-on-surface">Institutional Compliance Safeguard</span>
              <p>
                All operations performed in this queue adhere to FINRA Rule 4511 &amp; SEC 17a-4 record retention standards. Critical risk decisions and fund authorizations require dual-custody delegation and write-once, read-many (WORM) cryptographic audit logging.
              </p>
            </div>
          </div>
        </div>
      </div>

      {inspectTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-mono font-bold text-primary">{inspectTask.id} · {inspectTask.category}</span>
                <h3 className="text-lg font-headline font-bold text-on-surface mt-0.5">{inspectTask.title}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Entity: <strong className="text-on-surface">{inspectTask.actorName}</strong> · Priority: {inspectTask.priority}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close task inspector"
                onClick={() => setInspectTask(null)}
                className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {inspectTask.metaChips.map((chip) => (
                <span key={chip} className="px-2.5 py-1 rounded-lg bg-surface-container text-[11px] font-mono text-on-surface">
                  {chip}
                </span>
              ))}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-on-surface">Operator Sign-Off Memo (Optional)</label>
              <textarea
                rows={3}
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Enter FINRA 4511 sign-off memo..."
                className="w-full rounded-xl bg-surface-container-low p-3 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setInspectTask(null);
                  navigate("pending-task-detail");
                }}
                className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface"
              >
                Open Full Detail Page ↗
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInspectTask(null)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-muted-foreground hover:bg-surface-container"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleTransitionTask(inspectTask, "Resolved", inspectTask.primaryAction);
                    setResolutionNote("");
                    setInspectTask(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold shadow-sm"
                >
                  {inspectTask.primaryAction} &amp; Seal Task
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
