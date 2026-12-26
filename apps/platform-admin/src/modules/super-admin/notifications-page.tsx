"use client";

/**
 * Notifications Page — console notification centre (Terra Operations Control Plane).
 *
 * Shares notification read state with the topbar bell via `usePlatform()`.
 * Alert rules subscribe directly to `alert-rules-store` (no legacy localStorage writes
 * in useEffect) and use local draft numbers with explicit Save buttons so typing never
 * spams audit rows or toasts.
 */

import { useMemo, useState, useEffect } from "react";
import {
  resetAlertRules,
  readAlertRules,
  toggleAlertRule,
  updateAlertRuleThreshold,
  useAlertRulesVersion,
  type AlertRuleId,
} from "@/lib/platform/alert-rules-store";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { usePlatform } from "@/lib/platform/platform-context";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { StatusBadge } from "@/components/platform/status";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Inbox,
  XCircle,
  CheckCheck,
  Check,
  AlertTriangle,
  Info,
  Bell,
  RotateCcw,
  Save,
  ArrowRight,
  Download,
  Sparkles,
  Lock,
} from "lucide-react";

type Filter = "all" | "unread" | "critical";

const sevTone = (s: string) =>
  s === "critical" ? "danger" : s === "warning" ? "warning" : s === "success" ? "success" : "info";

const sevIcon = (s: string) =>
  s === "critical" ? XCircle : s === "warning" ? AlertTriangle : s === "success" ? Check : Info;

const timeAgo = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.round(diff / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
};

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "critical", label: "Critical" },
];

export function NotificationsPage() {
  const { notifications, markRead, markAllRead, navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "operator";

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 250 }), []);

  const rulesVersion = useAlertRulesVersion();
  const alertRules = useMemo(() => {
    void rulesVersion;
    return readAlertRules();
  }, [rulesVersion]);

  const [filter, setFilter] = useState<Filter>("all");
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Local draft strings prevent keystroke audit/toast spam
  const [draftThresholds, setDraftThresholds] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const r of alertRules) init[r.id] = String(r.threshold);
    return init;
  });

  useEffect(() => {
    setDraftThresholds(() => {
      const next: Record<string, string> = {};
      for (const r of alertRules) next[r.id] = String(r.threshold);
      return next;
    });
  }, [alertRules]);

  const breachedRules = alertRules.filter(
    (r) =>
      r.enabled &&
      (r.higherIsWorse ? r.currentValue >= r.threshold : r.currentValue <= r.threshold),
  );

  const unread = notifications.filter((n) => !n.read);
  const critical = notifications.filter((n) => n.severity === "critical");
  const warnings = notifications.filter((n) => n.severity === "warning");

  const visible = useMemo(() => {
    const sorted = [...notifications].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    if (filter === "unread") return sorted.filter((n) => !n.read);
    if (filter === "critical") return sorted.filter((n) => n.severity === "critical");
    return sorted;
  }, [notifications, filter]);

  const dirtyRuleIds = useMemo(() => {
    return alertRules
      .filter((r) => {
        const draft = draftThresholds[r.id];
        if (draft === undefined) return false;
        const parsed = Number(draft);
        return Number.isFinite(parsed) && parsed >= 0 && parsed !== r.threshold;
      })
      .map((r) => r.id);
  }, [alertRules, draftThresholds]);

  const handleToggle = (id: AlertRuleId) => {
    if (isReadOnly) return;
    const next = toggleAlertRule(id, actor);
    const changed = next.find((r) => r.id === id);
    toast({
      title: "Alert rule updated",
      description: `${changed?.label ?? id} ${changed?.enabled ? "enabled" : "disabled"}.`,
    });
  };

  const handleSaveThreshold = (id: AlertRuleId, label: string) => {
    if (isReadOnly) return;
    const raw = draftThresholds[id];
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast({
        variant: "destructive",
        title: "Invalid threshold",
        description: `Enter a non-negative number for ${label}.`,
      });
      return;
    }
    updateAlertRuleThreshold(id, parsed, actor);
    toast({
      title: "Threshold saved",
      description: `${label} threshold updated to ${parsed.toLocaleString()}.`,
    });
  };

  const handleSaveAllThresholds = () => {
    if (isReadOnly || dirtyRuleIds.length === 0) return;
    let saved = 0;
    for (const id of dirtyRuleIds) {
      const parsed = Number(draftThresholds[id]);
      if (Number.isFinite(parsed) && parsed >= 0) {
        updateAlertRuleThreshold(id, parsed, actor);
        saved += 1;
      }
    }
    if (saved > 0) {
      toast({
        title: "Thresholds saved",
        description: `Updated ${saved} alert rule threshold${saved === 1 ? "" : "s"}.`,
      });
    }
  };

  const handleReset = () => {
    if (isReadOnly) return;
    resetAlertRules(actor);
    toast({
      title: "Alert rules reset",
      description: "All alert rules reverted to platform defaults.",
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      visible,
      [
        { key: "id", header: "ID", value: (n) => n.id },
        { key: "severity", header: "Severity", value: (n) => n.severity },
        { key: "title", header: "Title", value: (n) => n.title },
        { key: "module", header: "Module", value: (n) => n.module ?? "" },
        { key: "read", header: "Read", value: (n) => (n.read ? "yes" : "no") },
        { key: "createdAt", header: "Timestamp", value: (n) => n.createdAt },
      ],
      "platform-notifications.csv",
    );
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
                  breachedRules.length > 0 || critical.length > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : unread.length > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    breachedRules.length > 0 || critical.length > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : unread.length > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {breachedRules.length > 0
                  ? `${breachedRules.length} alert rule${breachedRules.length === 1 ? "" : "s"} breached`
                  : unread.length > 0
                    ? `${unread.length} unread event${unread.length === 1 ? "" : "s"}`
                    : "All caught up"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Notifications
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Platform events synced with the topbar bell and threshold-based alert rules with explicit save controls.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={markAllRead}
              disabled={unread.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading notifications…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Notification metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Unread</span>
                <Inbox className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {unread.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Pending acknowledgment</p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Critical</span>
                <XCircle className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {critical.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">High-priority platform alerts</p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Warnings</span>
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {warnings.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {breachedRules.length} threshold breach{breachedRules.length === 1 ? "" : "es"}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Events</span>
                <Bell className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {notifications.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Active notification inbox</p>
            </div>
          </section>

          {/* Configurable alert rules — explicit Save controls, no keystroke spam */}
          <Card>
            <CardContent className="p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-base font-semibold">Alert Rules</h2>
                  <p className="text-xs text-muted-foreground">
                    Threshold-based notifications — edit values and click Save to persist and audit once.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {breachedRules.length > 0 && (
                    <StatusBadge tone="danger">
                      {breachedRules.length} active
                    </StatusBadge>
                  )}
                  {dirtyRuleIds.length > 0 && !isReadOnly && (
                    <Button
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={handleSaveAllThresholds}
                    >
                      <Save className="me-1 h-3 w-3" />
                      Save all ({dirtyRuleIds.length})
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    disabled={isReadOnly}
                    onClick={() => setResetConfirmOpen(true)}
                  >
                    <RotateCcw className="me-1 h-3 w-3" /> Reset defaults
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {alertRules.map((rule) => {
                  const Icon = rule.icon;
                  const breached =
                    rule.enabled &&
                    (rule.higherIsWorse
                      ? rule.currentValue >= rule.threshold
                      : rule.currentValue <= rule.threshold);
                  const draftVal = draftThresholds[rule.id] ?? String(rule.threshold);
                  const parsed = Number(draftVal);
                  const isDirty = Number.isFinite(parsed) && parsed >= 0 && parsed !== rule.threshold;
                  return (
                    <div
                      key={rule.id}
                      className={cn(
                        "rounded-lg border p-3 transition-colors",
                        breached
                          ? "border-rose-500/40 bg-rose-50/50 dark:bg-rose-950/20"
                          : rule.enabled
                            ? "border-border"
                            : "border-border opacity-60",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <Icon
                            className={cn(
                              "mt-0.5 h-4 w-4 shrink-0",
                              breached ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground",
                            )}
                            aria-hidden="true"
                          />
                          <div>
                            <p className="text-xs font-semibold">{rule.label}</p>
                            <p className="text-[10px] text-muted-foreground">{rule.description}</p>
                          </div>
                        </div>
                        <Switch
                          checked={rule.enabled}
                          disabled={isReadOnly}
                          onCheckedChange={() => handleToggle(rule.id)}
                          aria-label={`Toggle ${rule.label} alert`}
                        />
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <Label htmlFor={`threshold-${rule.id}`} className="text-[10px] text-muted-foreground">
                          Threshold
                        </Label>
                        <Input
                          id={`threshold-${rule.id}`}
                          type="number"
                          min={0}
                          value={draftVal}
                          onChange={(e) =>
                            setDraftThresholds((prev) => ({ ...prev, [rule.id]: e.target.value }))
                          }
                          className="h-7 w-24 font-mono text-xs tabular-nums"
                          disabled={isReadOnly || !rule.enabled}
                          aria-label={`${rule.label} threshold in ${rule.unit}`}
                        />
                        <span className="text-[10px] text-muted-foreground">{rule.unit}</span>
                        <Button
                          size="sm"
                          variant={isDirty ? "default" : "outline"}
                          className="h-7 px-2 text-[10px]"
                          disabled={isReadOnly || !rule.enabled || !isDirty}
                          onClick={() => handleSaveThreshold(rule.id, rule.label)}
                        >
                          <Save className="me-1 h-3 w-3" /> Save
                        </Button>
                        <span className="ms-auto text-[10px] tabular-nums text-muted-foreground">
                          Current: {rule.currentValue.toLocaleString()} {rule.unit}
                        </span>
                        {breached && <StatusBadge tone="danger">Breach</StatusBadge>}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-1.5 h-6 px-2 text-[10px]"
                        onClick={() => navigate(rule.linkHref)}
                      >
                        View dashboard
                        <ArrowRight className="ms-1 h-3 w-3 rtl:rotate-180" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center gap-1.5">
            {FILTERS.map((f) => (
              <Button
                key={f.id}
                size="sm"
                variant={filter === f.id ? "default" : "ghost"}
                className="h-7 text-xs"
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </Button>
            ))}
          </div>

          {visible.length === 0 ? (
            <EmptyState
              title={filter === "unread" ? "You're all caught up" : "No notifications here"}
              description={
                filter === "unread"
                  ? "Every notification has been read."
                  : filter === "critical"
                    ? "No critical events. The platform is quiet."
                    : "New platform events will appear here as they happen."
              }
              icon={Bell}
            />
          ) : (
            <div className="space-y-2">
              {visible.map((n) => {
                const SevIcon = sevIcon(n.severity);
                const canOpen = Boolean(n.actionHref);
                return (
                  <Card key={n.id} className={n.read ? undefined : "border-s-2 border-s-primary"}>
                    <CardContent className="p-3">
                      <div className="flex items-start gap-3">
                        <SevIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold">{n.title}</h3>
                            <StatusBadge tone={sevTone(n.severity)}>{n.severity}</StatusBadge>
                            {n.module ? <StatusBadge tone="muted">{n.module}</StatusBadge> : null}
                            {!n.read ? (
                              <span className="text-[10px] font-medium text-primary">UNREAD</span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{n.message}</p>
                          <p className="mt-1 text-[10px] text-muted-foreground">{timeAgo(n.createdAt)}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {!n.read ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs"
                              onClick={() => markRead(n.id)}
                            >
                              <Check className="me-1 h-3 w-3" /> Mark read
                            </Button>
                          ) : null}
                          {canOpen ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => {
                                markRead(n.id);
                                navigate(n.actionHref!);
                              }}
                            >
                              {n.actionLabel ?? "Open"}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </PageAsyncBoundary>
      </PageContent>

      <AlertDialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset alert rule thresholds?</AlertDialogTitle>
            <AlertDialogDescription>
              All customized thresholds and enablement switches will revert to platform defaults.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                handleReset();
                setResetConfirmOpen(false);
              }}
            >
              Reset defaults
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
