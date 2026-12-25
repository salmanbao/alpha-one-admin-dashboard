"use client";

/**
 * Pending Tasks — role-aware operational inbox for Platform Admin.
 *
 * Scopes tasks to the signed-in role by default (with a 1-click toggle to view
 * all platform tasks), verifies route permissions before rendering "Act", highlights
 * overdue due dates, and scopes batch review strictly to the currently visible tasks.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/platform/console-store";
import {
  getRoleTaskCategories,
  getRoleWorkspaceProfile,
  resolvePlatformRoleId,
} from "@/lib/platform/role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import {
  listAllTasks,
  startTask,
  reviewTask,
  reopenTask,
  reviewTasksByIds,
  createPendingTask,
  usePendingTasksVersion,
  type PendingTask,
  type TaskCategory,
  type TaskPriority,
} from "@/lib/platform/pending-tasks-store";
import {
  Zap,
  CheckCircle2,
  AlertTriangle,
  Shield,
  Clock,
  Folder,
  Plus,
  Search,
  ArrowRight,
  CheckCheck,
  Lock,
  Download,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const categoryIcons: Record<TaskCategory, React.ReactElement> = {
  billing: <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
  approval: <AlertTriangle className="h-4 w-4 text-orange-600 dark:text-orange-400" />,
  security: <Shield className="h-4 w-4 text-rose-600 dark:text-rose-400" />,
  compliance: <Folder className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />,
  operations: <Zap className="h-4 w-4 text-sky-600 dark:text-sky-400" />,
};

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const ROUTE_OPTIONS: Array<{ value: string; label: string; permission?: string | string[] }> = [
  { value: "platform-operations", label: "Operations Home", permission: "platform.operations.read" },
  { value: "platform-billing", label: "Billing & Invoices", permission: "platform.billing.*" },
  { value: "approval-center", label: "Approval Center", permission: "platform.approvals.read" },
  { value: "security-overview", label: "Security Overview" },
  { value: "incident-center", label: "Incident Center", permission: "platform.incidents.read" },
  { value: "public-status-publisher", label: "Public Status Publisher", permission: ["platform.incidents.read", "platform.config.manage"] },
  { value: "emergency-controls", label: "Emergency Controls", permission: "platform.emergency.manage" },
  { value: "integrations", label: "Integrations & Connectors", permission: ["platform.provider-registry.read", "platform.config.manage"] },
  { value: "provider-registry", label: "Provider Registry", permission: ["platform.provider-registry.read", "platform.config.manage"] },
  { value: "provider-pool", label: "Provider Pool & BYOK", permission: ["platform.provider-registry.read", "platform.config.manage"] },
  { value: "cross-tenant-queues", label: "Cross-Tenant Queues", permission: "platform.queues.read" },
  { value: "payout-operations", label: "Payout Operations", permission: ["payout.read", "payout.*"] },
  { value: "feature-flags", label: "Feature Flags", permission: "platform.config.manage" },
  { value: "backups-dr", label: "Backups & DR", permission: "platform.infra.manage" },
  { value: "module-catalog", label: "Service Catalog", permission: "platform.config.manage" },
  { value: "ai-copilot", label: "AI Task Copilot" },
];

const ROUTE_PERMISSION_MAP: Record<string, string | string[]> = {
  "platform-operations": "platform.operations.read",
  "approval-center": "platform.approvals.read",
  "incident-center": "platform.incidents.read",
  "public-status-publisher": ["platform.incidents.read", "platform.config.manage"],
  "payout-operations": ["payout.read", "payout.*"],
  "emergency-controls": "platform.emergency.manage",
  "integrations": ["platform.provider-registry.read", "platform.config.manage"],
  "provider-registry": ["platform.provider-registry.read", "platform.config.manage"],
  "provider-pool": ["platform.provider-registry.read", "platform.config.manage"],
  "jobs-dashboard": "platform.jobs.read",
  "system-health": "platform.system-health.read",
  "cross-tenant-queues": "platform.queues.read",
  "platform-billing": "platform.billing.*",
  "feature-flags": "platform.config.manage",
  "backups-dr": "platform.infra.manage",
  "module-catalog": "platform.config.manage",
};

const priorityTone = (p: TaskPriority) =>
  p === "urgent" ? "danger" : p === "high" ? "warning" : p === "medium" ? "info" : "muted";

const statusTone = (s: PendingTask["status"]) =>
  s === "reviewed" ? "success" : s === "in-progress" ? "info" : s === "blocked" ? "danger" : "muted";

export function PendingTasksPage() {
  const { navigate, user } = usePlatform();
  usePendingTasksVersion();

  const roleId = resolvePlatformRoleId(user);
  const roleProfile = getRoleWorkspaceProfile(user);
  const ownedCategories = getRoleTaskCategories(roleId);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const canOpenTaskRoute = (targetRoute: string): boolean => {
    const req = ROUTE_PERMISSION_MAP[targetRoute];
    if (!req) return true;
    return can(req, user);
  };

  const permittedRouteOptions = useMemo(
    () => ROUTE_OPTIONS.filter((opt) => !opt.permission || can(opt.permission, user)),
    [user],
  );

  const allTasks = listAllTasks();

  const [scopeMode, setScopeMode] = useState<"role" | "all">(
    ownedCategories ? "role" : "all",
  );
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | TaskCategory>("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | TaskPriority>("all");
  const [sortBy, setSortBy] = useState<"priority" | "due">("priority");
  const [viewMode, setViewMode] = useState<"open" | "all">("open");

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<TaskCategory>(
    ownedCategories?.[0] ?? "operations",
  );
  const [priority, setPriority] = useState<TaskPriority>("high");
  const [route, setRoute] = useState(
    permittedRouteOptions[0]?.value ?? "super-overview",
  );
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
  );

  const scopedAllTasks = useMemo(() => {
    if (!ownedCategories || scopeMode === "all") return allTasks;
    return allTasks.filter((t) => ownedCategories.includes(t.category));
  }, [allTasks, ownedCategories, scopeMode]);

  const scopedOpenTasks = useMemo(
    () => scopedAllTasks.filter((t) => t.status !== "reviewed"),
    [scopedAllTasks],
  );

  const reviewedCount = scopedAllTasks.filter((t) => t.status === "reviewed").length;
  const overdueCount = scopedOpenTasks.filter((t) => t.dueDate < todayIso).length;
  const urgentHighCount = scopedOpenTasks.filter(
    (t) => t.priority === "urgent" || t.priority === "high",
  ).length;
  const inProgressCount = scopedOpenTasks.filter((t) => t.status === "in-progress").length;

  const visibleTasks = useMemo(() => {
    const base = viewMode === "open" ? scopedOpenTasks : scopedAllTasks;
    const q = query.trim().toLowerCase();
    const filtered = base.filter((t) => {
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.priority.toLowerCase().includes(q) ||
        t.route.toLowerCase().includes(q)
      );
    });
    return [...filtered].sort((a, b) => {
      if (a.status === "reviewed" && b.status !== "reviewed") return 1;
      if (a.status !== "reviewed" && b.status === "reviewed") return -1;
      if (sortBy === "due") {
        const cmp = a.dueDate.localeCompare(b.dueDate);
        return cmp !== 0 ? cmp : PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      }
      const rankCmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      return rankCmp !== 0 ? rankCmp : a.dueDate.localeCompare(b.dueDate);
    });
  }, [scopedAllTasks, scopedOpenTasks, categoryFilter, priorityFilter, query, viewMode, sortBy]);

  const visibleOpenIds = useMemo(
    () => visibleTasks.filter((t) => t.status !== "reviewed").map((t) => t.id),
    [visibleTasks],
  );

  const hasActiveFilters =
    query.trim().length > 0 || categoryFilter !== "all" || priorityFilter !== "all";

  const handleTakeAction = (task: PendingTask) => {
    startTask(task.id, user.name);
    navigate(task.route, task.routeParams);
  };

  const handleStartInline = (task: PendingTask) => {
    startTask(task.id, user.name);
    toast({
      title: "Task started",
      description: `"${task.title}" moved to in-progress.`,
    });
  };

  const handleReviewSingle = (task: PendingTask) => {
    reviewTask(task.id, user.name);
    toast({
      title: "Task marked reviewed",
      description: `"${task.title}" cleared from the open inbox and audited.`,
    });
  };

  const handleReopenSingle = (task: PendingTask) => {
    reopenTask(task.id, user.name);
    toast({
      title: "Task reopened",
      description: `"${task.title}" returned to the open inbox.`,
    });
  };

  const handleReviewVisible = () => {
    const cleared = reviewTasksByIds(visibleOpenIds, user.name);
    if (cleared === 0) {
      toast({ title: "No visible open tasks", description: "Everything in the current view is reviewed." });
      return;
    }
    toast({
      title: "Visible tasks reviewed",
      description: `${cleared} scoped task(s) cleared from the inbox and audited.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      visibleTasks,
      [
        { key: "id", header: "ID", value: (t) => t.id },
        { key: "title", header: "Title", value: (t) => t.title },
        { key: "category", header: "Category", value: (t) => t.category },
        { key: "priority", header: "Priority", value: (t) => t.priority },
        { key: "status", header: "Status", value: (t) => t.status },
        { key: "dueDate", header: "Due Date", value: (t) => t.dueDate },
        {
          key: "overdue",
          header: "Overdue",
          value: (t) => (t.status !== "reviewed" && t.dueDate < todayIso ? "yes" : "no"),
        },
        { key: "route", header: "Workspace", value: (t) => t.route },
        { key: "description", header: "Description", value: (t) => t.description },
      ],
      `pending-tasks-${todayIso}.csv`,
    );
    if (visibleTasks.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "task.csv_exported",
      target: "pending-tasks",
      severity: "info",
      detail: `Exported ${visibleTasks.length} pending task record(s) to CSV.`,
    });
    toast({
      title: "Tasks exported",
      description: `Downloaded ${visibleTasks.length} task records for operations handoff.`,
    });
  };

  const handleCreateTask = () => {
    if (title.trim().length < 3) return;
    const res = createPendingTask({
      title: title.trim(),
      description: description.trim() || "Operator follow-up queued from Pending Tasks.",
      category,
      priority,
      route,
      dueDate,
      actor: user.name,
    });
    setCreateOpen(false);
    setTitle("");
    setDescription("");
    toast({
      title: res.created ? "Task queued" : "Task already open",
      description: res.created
        ? `"${res.task.title}" added to the operations inbox.`
        : `"${res.task.title}" is already in the open queue.`,
    });
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  overdueCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : scopedOpenTasks.length > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    overdueCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : scopedOpenTasks.length > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {scopedOpenTasks.length === 0
                  ? "Inbox clear"
                  : overdueCount > 0
                    ? `${scopedOpenTasks.length} open · ${overdueCount} overdue`
                    : `${scopedOpenTasks.length} open tasks`}
              </span>
              <span className="text-[11px] text-muted-foreground">
                Role scope:{" "}
                <span className="font-medium text-foreground">
                  {ownedCategories && scopeMode === "role" ? roleProfile.title : "All Platform"}
                </span>
              </span>
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Pending Tasks
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {ownedCategories && scopeMode === "role"
                  ? `Operational follow-ups matched to ${roleProfile.title}. Switch to All Platform to inspect other teams.`
                  : "Triage, start, review, and reopen operational follow-ups across platform workspaces."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {!isReadOnlyRole ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleReviewVisible}
                  disabled={visibleOpenIds.length === 0}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark visible reviewed ({visibleOpenIds.length})
                </Button>
                <Button
                  size="sm"
                  onClick={() => setCreateOpen(true)}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Task
                </Button>
              </>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Pending task metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setViewMode("open")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Open Tasks</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  scopedOpenTasks.length > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {scopedOpenTasks.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              In {ownedCategories && scopeMode === "role" ? "your role scope" : "all platform teams"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode("open");
              setPriorityFilter(priorityFilter === "urgent" ? "all" : "urgent");
            }}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Urgent &amp; Overdue</span>
              <Shield
                className={cn(
                  "h-4 w-4 shrink-0",
                  overdueCount > 0 || urgentHighCount > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {urgentHighCount} · {overdueCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {urgentHighCount} urgent/high · {overdueCount} past due date
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">In Progress</span>
              <Zap className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {inProgressCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Actively picked up by operators
            </p>
          </div>

          <button
            type="button"
            onClick={() => setViewMode("all")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Reviewed</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {reviewedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Cleared items available to reopen
            </p>
          </button>
        </section>

        {/* ══ ZONE 3: Unified Filter Toolbar ══ */}
        <Card className="border-border/80">
          <CardContent className="space-y-3 p-3.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <div className="relative w-full max-w-xs">
                  <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search title, route, category…"
                    className="h-8 ps-8 pe-8 text-xs"
                  />
                  {query ? (
                    <button
                      type="button"
                      aria-label="Clear task search"
                      onClick={() => setQuery("")}
                      className="absolute end-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>

                <Select
                  value={priorityFilter}
                  onValueChange={(v) => setPriorityFilter(v as "all" | TaskPriority)}
                >
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue placeholder="Priority" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All priorities</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={sortBy}
                  onValueChange={(v) => setSortBy(v as "priority" | "due")}
                >
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="priority">Priority first</SelectItem>
                    <SelectItem value="due">Due date</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
                {ownedCategories ? (
                  <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setScopeMode("role")}
                      className={cn(
                        "rounded px-2.5 py-1 transition-colors",
                        scopeMode === "role"
                          ? "bg-background font-medium text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      My Role
                    </button>
                    <button
                      type="button"
                      onClick={() => setScopeMode("all")}
                      className={cn(
                        "rounded px-2.5 py-1 transition-colors",
                        scopeMode === "all"
                          ? "bg-background font-medium text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      All Platform
                    </button>
                  </div>
                ) : null}

                <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setViewMode("open")}
                    className={cn(
                      "rounded px-2.5 py-1 transition-colors tabular-nums",
                      viewMode === "open"
                        ? "bg-background font-medium text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Open ({scopedOpenTasks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("all")}
                    className={cn(
                      "rounded px-2.5 py-1 transition-colors tabular-nums",
                      viewMode === "all"
                        ? "bg-background font-medium text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    All ({scopedAllTasks.length})
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
              {(["all", "billing", "approval", "security", "compliance", "operations"] as const).map(
                (cat) => (
                  <Button
                    key={cat}
                    size="sm"
                    variant={categoryFilter === cat ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs capitalize"
                    onClick={() => setCategoryFilter(cat)}
                  >
                    {cat}
                  </Button>
                ),
              )}
              {hasActiveFilters ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ms-auto h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setQuery("");
                    setCategoryFilter("all");
                    setPriorityFilter("all");
                  }}
                >
                  Reset filters
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Task Cards Grid ══ */}
        {visibleTasks.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-600/70" />
              <p className="text-sm font-medium text-foreground">
                {scopedOpenTasks.length === 0 && viewMode === "open"
                  ? scopeMode === "role" && ownedCategories
                    ? `No open tasks for ${roleProfile.title}`
                    : "Operations inbox is clear"
                  : "No tasks match the current filter"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {scopedOpenTasks.length === 0 && viewMode === "open"
                  ? scopeMode === "role" && ownedCategories
                    ? "Switch to All Platform to inspect tasks owned by other teams."
                    : "All pending tasks have been reviewed or completed."
                  : "Try clearing search, changing priority, or switching to All tasks."}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {ownedCategories && scopeMode === "role" ? (
                  <Button size="sm" variant="outline" onClick={() => setScopeMode("all")}>
                    Show all platform tasks
                  </Button>
                ) : null}
                {hasActiveFilters ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setCategoryFilter("all");
                      setPriorityFilter("all");
                    }}
                  >
                    Reset filters
                  </Button>
                ) : null}
                {viewMode === "open" && reviewedCount > 0 ? (
                  <Button size="sm" variant="outline" onClick={() => setViewMode("all")}>
                    View reviewed ({reviewedCount})
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleTasks.map((task) => {
              const isReviewed = task.status === "reviewed";
              const isOverdue = !isReviewed && task.dueDate < todayIso;
              const routeAccessible = canOpenTaskRoute(task.route);
              return (
                <Card
                  key={task.id}
                  className={cn(
                    "flex flex-col p-4 transition-colors",
                    isReviewed
                      ? "bg-muted/20 opacity-80"
                      : isOverdue
                        ? "border-rose-500/40 hover:border-rose-500/60"
                        : "hover:border-primary/40",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border bg-muted/50">
                      {categoryIcons[task.category]}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <StatusBadge tone={priorityTone(task.priority)}>{task.priority}</StatusBadge>
                          {isOverdue ? (
                            <Badge
                              variant="destructive"
                              className="h-5 px-1.5 text-[10px] font-medium"
                            >
                              Overdue
                            </Badge>
                          ) : null}
                        </div>
                        <span
                          className={cn(
                            "font-mono text-[11px] tabular-nums",
                            isOverdue ? "font-semibold text-rose-700 dark:text-rose-400" : "text-muted-foreground",
                          )}
                        >
                          Due {task.dueDate}
                        </span>
                      </div>
                      <h3 className="mt-1.5 truncate text-sm font-semibold text-foreground">
                        {task.title}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {task.description}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs capitalize text-muted-foreground">{task.category}</span>
                      <StatusBadge tone={statusTone(task.status)}>{task.status}</StatusBadge>
                    </div>
                    {!isReviewed ? (
                      isReadOnlyRole ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Lock className="h-3 w-3" /> Read-only
                        </span>
                      ) : (
                        <div className="flex items-center gap-1">
                          {task.status === "pending" ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                              onClick={() => handleStartInline(task)}
                              title="Mark in-progress"
                            >
                              <Play className="h-3 w-3" />
                              Start
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-emerald-700 dark:hover:text-emerald-400"
                            onClick={() => handleReviewSingle(task)}
                            title="Mark reviewed"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </Button>
                          {routeAccessible ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2.5 text-xs"
                              onClick={() => handleTakeAction(task)}
                            >
                              Act <ArrowRight className="h-3 w-3" />
                            </Button>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] text-muted-foreground"
                              title="This task links to a workspace outside your role's permissions"
                            >
                              <Lock className="h-3 w-3" /> Other role
                            </span>
                          )}
                        </div>
                      )
                    ) : isReadOnlyRole ? (
                      <span className="text-xs text-emerald-700 dark:text-emerald-400">Cleared</span>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => handleReopenSingle(task)}
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reopen
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </PageContent>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Queue new operational task</DialogTitle>
            <DialogDescription>
              Adds a persisted follow-up item to the operations inbox and logs it to Platform Audit.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="task-title" className="text-xs">Title</Label>
              <Input
                id="task-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Audit MT5 bridge failover threshold"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-desc" className="text-xs">Description</Label>
              <Textarea
                id="task-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Context and expected resolution outcome…"
                rows={3}
                className="text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Category</Label>
                <Select value={category} onValueChange={(v) => setCategory(v as TaskCategory)}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="operations">Operations</SelectItem>
                    <SelectItem value="billing">Billing</SelectItem>
                    <SelectItem value="approval">Approval</SelectItem>
                    <SelectItem value="security">Security</SelectItem>
                    <SelectItem value="compliance">Compliance</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Priority</Label>
                <Select value={priority} onValueChange={(v) => setPriority(v as TaskPriority)}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="urgent">Urgent</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Target workspace</Label>
                <Select value={route} onValueChange={setRoute}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {permittedRouteOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="task-due" className="text-xs">Due date</Label>
                <Input
                  id="task-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={title.trim().length < 3} onClick={handleCreateTask}>
              Queue task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
