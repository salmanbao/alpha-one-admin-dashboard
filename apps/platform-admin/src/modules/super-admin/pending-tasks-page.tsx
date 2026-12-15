"use client";

/**
 * Pending Tasks — platform-admin
 * View, filter, create, act on, and review operational tasks across the platform.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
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
  listOpenTasks,
  startTask,
  reviewTask,
  reviewAllTasks,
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
} from "lucide-react";
import { cn } from "@/lib/utils";

const categoryIcons: Record<TaskCategory, React.ReactElement> = {
  billing: <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
  approval: <AlertTriangle className="h-4 w-4 text-orange-600 dark:text-orange-400" />,
  security: <Shield className="h-4 w-4 text-rose-600 dark:text-rose-400" />,
  compliance: <Folder className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />,
  operations: <Zap className="h-4 w-4 text-sky-600 dark:text-sky-400" />,
};

const ROUTE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "platform-billing", label: "Billing & Invoices" },
  { value: "approval-center", label: "Approval Center" },
  { value: "security-overview", label: "Security Overview" },
  { value: "incident-center", label: "Incident Center" },
  { value: "cross-tenant-queues", label: "Cross-Tenant Queues" },
  { value: "payout-operations", label: "Payout Operations" },
  { value: "feature-flags", label: "Feature Flags" },
  { value: "backups-dr", label: "Backups & DR" },
  { value: "module-catalog", label: "Service Catalog" },
];

const priorityTone = (p: TaskPriority) =>
  p === "urgent" ? "danger" : p === "high" ? "warning" : p === "medium" ? "info" : "muted";

const statusTone = (s: PendingTask["status"]) =>
  s === "reviewed" ? "success" : s === "in-progress" ? "info" : s === "blocked" ? "danger" : "muted";

export function PendingTasksPage() {
  const { navigate, user } = usePlatform();
  usePendingTasksVersion();

  const allTasks = listAllTasks();
  const openTasks = listOpenTasks();
  const reviewedCount = allTasks.filter((t) => t.status === "reviewed").length;
  const urgentHighCount = openTasks.filter(
    (t) => t.priority === "urgent" || t.priority === "high",
  ).length;
  const inProgressCount = openTasks.filter((t) => t.status === "in-progress").length;

  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | TaskCategory>("all");
  const [viewMode, setViewMode] = useState<"open" | "all">("open");

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<TaskCategory>("operations");
  const [priority, setPriority] = useState<TaskPriority>("high");
  const [route, setRoute] = useState("platform-operations");
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
  );

  const visibleTasks = useMemo(() => {
    const base = viewMode === "open" ? openTasks : allTasks;
    const q = query.trim().toLowerCase();
    return base.filter((t) => {
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.priority.toLowerCase().includes(q)
      );
    });
  }, [allTasks, categoryFilter, openTasks, query, viewMode]);

  const handleTakeAction = (task: PendingTask) => {
    startTask(task.id, user.name);
    navigate(task.route);
  };

  const handleReviewSingle = (task: PendingTask) => {
    reviewTask(task.id, user.name);
    toast({
      title: "Task marked reviewed",
      description: `"${task.title}" cleared from the open inbox and audited.`,
    });
  };

  const handleReviewAll = () => {
    const cleared = reviewAllTasks(user.name);
    if (cleared === 0) {
      toast({ title: "Inbox already clear", description: "No open tasks to review." });
      return;
    }
    toast({
      title: "All tasks reviewed",
      description: `${cleared} task(s) cleared from the operations inbox.`,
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
    <Page>
      <PageHeader
        title="Pending Tasks"
        description="Triage, queue, and resolve operational follow-ups across platform workspaces."
        icon={AlertTriangle}
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={handleReviewAll}
              disabled={openTasks.length === 0}
              className="h-8 gap-1.5 text-xs"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all reviewed
            </Button>
            <Button
              size="sm"
              onClick={() => setCreateOpen(true)}
              className="h-8 gap-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              New task
            </Button>
          </>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Open Tasks"
            value={openTasks.length}
            icon={AlertTriangle}
            tone={openTasks.length > 0 ? "warning" : "positive"}
            onClick={() => setViewMode("open")}
          />
          <MetricCard
            label="Urgent / High"
            value={urgentHighCount}
            icon={Shield}
            tone={urgentHighCount > 0 ? "negative" : "positive"}
          />
          <MetricCard label="In Progress" value={inProgressCount} icon={Zap} />
          <MetricCard
            label="Reviewed"
            value={reviewedCount}
            icon={CheckCircle2}
            tone="positive"
            onClick={() => setViewMode("all")}
          />
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tasks…"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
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
            </div>
          </div>

          <div className="flex items-center gap-1 self-start rounded-md border bg-muted/40 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("open")}
              className={cn(
                "rounded px-2.5 py-1 transition-colors",
                viewMode === "open"
                  ? "bg-background font-medium text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Open ({openTasks.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("all")}
              className={cn(
                "rounded px-2.5 py-1 transition-colors",
                viewMode === "all"
                  ? "bg-background font-medium text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All ({allTasks.length})
            </button>
          </div>
        </div>

        {visibleTasks.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-600/70" />
              <p className="text-sm font-medium text-foreground">
                {openTasks.length === 0 && viewMode === "open"
                  ? "Operations inbox is clear"
                  : "No tasks match the current filter"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {openTasks.length === 0 && viewMode === "open"
                  ? "All pending tasks have been reviewed or completed."
                  : "Try clearing search or switching to All tasks."}
              </p>
              <div className="mt-4 flex justify-center gap-2">
                {query || categoryFilter !== "all" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setCategoryFilter("all");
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
              return (
                <Card
                  key={task.id}
                  className={cn(
                    "flex flex-col p-4 transition-colors",
                    isReviewed ? "opacity-75" : "hover:border-primary/40",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border bg-muted/50">
                      {categoryIcons[task.category]}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge tone={priorityTone(task.priority)}>{task.priority}</StatusBadge>
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          Due {task.dueDate}
                        </span>
                      </div>
                      <h3 className="mt-1.5 truncate text-sm font-medium text-foreground">
                        {task.title}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {task.description}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs capitalize text-muted-foreground">{task.category}</span>
                      <StatusBadge tone={statusTone(task.status)}>{task.status}</StatusBadge>
                    </div>
                    {!isReviewed ? (
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                          onClick={() => handleReviewSingle(task)}
                          title="Mark reviewed"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2.5 text-xs"
                          onClick={() => handleTakeAction(task)}
                        >
                          Act <ArrowRight className="h-3 w-3" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-emerald-700 dark:text-emerald-400">Cleared</span>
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
                    {ROUTE_OPTIONS.map((opt) => (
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
