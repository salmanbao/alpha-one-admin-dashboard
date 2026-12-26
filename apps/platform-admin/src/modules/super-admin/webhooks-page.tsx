"use client";

/**
 * Webhooks Page — Terra Operations Control Plane.
 *
 * Endpoint registry, event subscriptions, test/retry/pause/resume,
 * delivery log, external provider DLQ replay, and real HMAC-SHA256
 * signature verifier (compares operator-supplied expected signature
 * against computed HMAC-SHA256 digest).
 *
 * Secret rotation and endpoint deletion route through two-operator
 * `SensitiveActionDialog` maker-checker approvals via `pillar6-approvals.ts`.
 */

import { useState, useMemo, useSyncExternalStore } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import {
  listWebhooks,
  listDeliveries,
  createWebhook,
  updateWebhook,
  sendTestEvent,
  pauseWebhook,
  resumeWebhook,
  retryWebhook,
  useWebhooksVersion,
  type Webhook as WebhookRecord,
  type WebhookDelivery,
} from "@/lib/platform/webhooks-store";
import {
  DEFAULT_WEBHOOK_DIAGNOSTICS,
  readWebhookDiagnostics,
  subscribeWebhookDiagnostics,
  getWebhookDiagnosticsVersion,
  replayWebhookDiagnosticEvent,
  replayAllQuarantinedWebhooks,
  computeWebhookHmacSeal,
  verifyWebhookHmacSignature,
  type WebhookDiagnosticEvent,
} from "@pfaas/platform-core";
import { cn } from "@/lib/utils";
import {
  Webhook,
  Plus,
  RefreshCw,
  Play,
  Pause,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Activity,
  ExternalLink,
  Copy,
  Eye,
  EyeOff,
  SlidersHorizontal,
  ShieldAlert,
  RotateCcw,
  KeyRound,
  Download,
  Lock,
  Sparkles,
} from "lucide-react";

const statusTones: Record<string, "success" | "warning" | "danger" | "info"> = {
  active: "success",
  paused: "warning",
  failing: "danger",
  success: "success",
  failed: "danger",
  retrying: "info",
};

function eventBadgeClass(event: string): string {
  if (event.includes("cancelled") || event.includes("rejected") || event.includes("breach") || event.includes("failed")) {
    return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300";
  }
  if (event.includes("filled") || event.includes("warning") || event.includes("threshold")) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";
  }
  if (event.includes("created") || event.includes("executed") || event.includes("paid")) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  }
  return "border-border bg-muted/60 text-muted-foreground";
}

type WebhookSensitiveAction =
  | { kind: "delete"; webhook: WebhookRecord }
  | { kind: "rotate_secret"; webhook: WebhookRecord }
  | null;

export function WebhooksPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actorName = user?.name ?? "Console operator";

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 300 }), []);
  useWebhooksVersion();
  const webhooks = listWebhooks();
  const deliveries = listDeliveries();

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [showDeliveries, setShowDeliveries] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newEvents, setNewEvents] = useState("");
  const [newTenant, setNewTenant] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editEvents, setEditEvents] = useState("");
  const [editTenant, setEditTenant] = useState("");
  const [revealSecret, setRevealSecret] = useState(false);

  // Maker-checker dialog (never nested inside Sheet)
  const [sensitiveAction, setSensitiveAction] = useState<WebhookSensitiveAction>(null);

  // DLQ HMAC Verifier state
  const [inspectedDlq, setInspectedDlq] = useState<WebhookDiagnosticEvent | null>(null);
  const [testHmacSecret, setTestHmacSecret] = useState("whsec_docusign_live_2026");
  const [expectedHmacInput, setExpectedHmacInput] = useState("");

  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const dlqVersion = useSyncExternalStore(
    subscribeWebhookDiagnostics,
    getWebhookDiagnosticsVersion,
    () => 0,
  );
  const dlqEvents = useMemo(() => {
    void dlqVersion;
    return isHydrated ? readWebhookDiagnostics() : DEFAULT_WEBHOOK_DIAGNOSTICS;
  }, [isHydrated, dlqVersion]);

  const quarantinedCount = dlqEvents.filter((e) => e.status === "quarantined_dlq").length;
  const hmacFailCount = dlqEvents.filter((e) => e.hmacStatus === "fail").length;

  const openDlqInspector = (ev: WebhookDiagnosticEvent) => {
    setInspectedDlq(ev);
    setExpectedHmacInput("");
  };

  const handleReplayDlqEvent = (ev: WebhookDiagnosticEvent) => {
    if (isReadOnly) return;
    const updated = replayWebhookDiagnosticEvent(ev.id);
    const refreshed = updated.find((x) => x.id === ev.id) ?? null;
    if (inspectedDlq?.id === ev.id) setInspectedDlq(refreshed);
    toast({
      title: `Replayed ${ev.id} (${ev.providerName})`,
      description: "HMAC signature re-verified and state reconciled chronologically.",
    });
  };

  const handleReplayAllDlq = () => {
    if (isReadOnly) return;
    replayAllQuarantinedWebhooks();
    toast({
      title: "Chronological DLQ Replay Complete",
      description: `Replayed ${quarantinedCount} quarantined provider webhook event(s) in sequence.`,
    });
  };

  const selectedWebhook = useMemo(
    () => webhooks.find((w) => w.id === selectedId) ?? null,
    [webhooks, selectedId],
  );

  const selectedDeliveries = useMemo(
    () => (selectedId ? deliveries.filter((d) => d.webhookId === selectedId) : []),
    [deliveries, selectedId],
  );

  const openInspector = (wh: WebhookRecord) => {
    setSelectedId(wh.id);
    setEditName(wh.name);
    setEditUrl(wh.url);
    setEditEvents(wh.events.join(", "));
    setEditTenant(wh.tenant);
    setRevealSecret(false);
  };

  const handleSaveInspector = () => {
    if (isReadOnly || !selectedWebhook || !editName.trim() || !editUrl.trim()) return;
    const updated = updateWebhook(
      selectedWebhook.id,
      {
        name: editName.trim(),
        url: editUrl.trim(),
        events: editEvents.split(",").map((e) => e.trim()).filter(Boolean),
        tenant: editTenant.trim() || selectedWebhook.tenant,
      },
      actorName,
    );
    if (updated) {
      toast({ title: "Endpoint updated", description: `Saved configuration and subscriptions for "${updated.name}".` });
    }
  };

  const handleCopySecret = async (secret: string) => {
    try {
      await navigator.clipboard?.writeText(secret);
      toast({ title: "Signing secret copied", description: "HMAC-SHA256 webhook secret copied to clipboard." });
    } catch {
      toast({ title: "Signing secret", description: `Secret: ${secret}` });
    }
  };

  const handleCreate = () => {
    if (isReadOnly || !newName.trim() || !newUrl.trim()) return;
    const wh = createWebhook(
      {
        name: newName.trim(),
        url: newUrl.trim(),
        events: newEvents.split(",").map((e) => e.trim()).filter(Boolean),
        tenant: newTenant.trim() || "Platform",
      },
      actorName,
    );
    setNewName("");
    setNewUrl("");
    setNewEvents("");
    setNewTenant("");
    setShowCreate(false);
    toast({ title: "Endpoint created", description: `"${wh.name}" is now registered and active.` });
  };

  const handleTest = (id: string) => {
    if (isReadOnly) return;
    const d = sendTestEvent(id, actorName);
    if (!d) return;
    toast({
      title: d.status === "success" ? "Test delivered" : "Test failed",
      description: `Event dispatched — ${d.responseCode} in ${d.duration}ms.`,
      variant: d.status === "success" ? "default" : "destructive",
    });
  };

  const handlePause = (id: string) => {
    if (isReadOnly) return;
    const wh = pauseWebhook(id, actorName);
    if (wh) toast({ title: "Endpoint paused", description: `${wh.name} — deliveries suspended.` });
  };

  const handleResume = (id: string) => {
    if (isReadOnly) return;
    const wh = resumeWebhook(id, actorName);
    if (wh) toast({ title: "Endpoint resumed", description: `${wh.name} — deliveries restarted.` });
  };

  const handleRetry = (id: string) => {
    if (isReadOnly) return;
    const wh = retryWebhook(id, actorName);
    if (wh) toast({ title: "Retry queued", description: `Re-drive for ${wh.name} dispatched.` });
  };

  const handleExportCsv = () => {
    recordAudit({
      actor: actorName,
      action: "webhook.exported",
      target: "webhooks",
      severity: "info",
      detail: `Exported ${filtered.length} webhook endpoint(s) as CSV.`,
    });
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (w) => w.id },
        { key: "name", header: "Name", value: (w) => w.name },
        { key: "tenant", header: "Tenant", value: (w) => w.tenant },
        { key: "url", header: "URL", value: (w) => w.url },
        { key: "events", header: "Events", value: (w) => w.events.join("; ") },
        { key: "status", header: "Status", value: (w) => w.status },
        { key: "successRate", header: "Success Rate (%)", value: (w) => w.successRate },
        { key: "deliveries", header: "Deliveries", value: (w) => w.deliveries },
        { key: "lastDelivery", header: "Last Delivery", value: (w) => w.lastDelivery },
      ],
      `webhooks-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  // Close inspector sheet before opening maker-checker dialog (prevents nested modal stacking)
  const requestSensitiveAction = (action: NonNullable<WebhookSensitiveAction>) => {
    if (isReadOnly) return;
    setSelectedId(null);
    setSensitiveAction(action);
  };

  const filtered = useMemo(() => {
    return webhooks.filter((wh) => statusFilter === "all" || wh.status === statusFilter);
  }, [webhooks, statusFilter]);

  const stats = useMemo(
    () => ({
      total: webhooks.length,
      active: webhooks.filter((w) => w.status === "active").length,
      paused: webhooks.filter((w) => w.status === "paused").length,
      failing: webhooks.filter((w) => w.status === "failing").length,
      avgSuccess: webhooks.length
        ? (webhooks.reduce((s, w) => s + w.successRate, 0) / webhooks.length).toFixed(1)
        : "0.0",
      totalDeliveries: webhooks.reduce((s, w) => s + w.deliveries, 0),
    }),
    [webhooks],
  );

  const endpointColumns: Column<WebhookRecord>[] = [
    {
      key: "name",
      header: "Endpoint",
      sortValue: (wh) => wh.name,
      cell: (wh) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{wh.name}</p>
          <p className="text-[11px] text-muted-foreground">{wh.tenant}</p>
        </div>
      ),
    },
    {
      key: "url",
      header: "URL",
      sortValue: (wh) => wh.url,
      cell: (wh) => (
        <code className="block max-w-[160px] truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
          {wh.url}
        </code>
      ),
    },
    {
      key: "events",
      header: "Events",
      sortValue: (wh) => wh.events.length,
      cell: (wh) => (
        <div className="flex max-w-[140px] flex-wrap gap-1">
          {wh.events.slice(0, 2).map((evt) => (
            <Badge key={evt} variant="outline" className={cn("text-[9px]", eventBadgeClass(evt))}>
              {evt}
            </Badge>
          ))}
          {wh.events.length > 2 && (
            <Badge variant="secondary" className="text-[9px] tabular-nums">
              +{wh.events.length - 2}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "successRate",
      header: "Success",
      numeric: true,
      sortValue: (wh) => wh.successRate,
      cell: (wh) => (
        <Badge
          variant="outline"
          className={cn(
            "font-mono text-[10px] tabular-nums",
            wh.successRate > 95
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : wh.successRate > 70
                ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
          )}
        >
          {wh.successRate}%
        </Badge>
      ),
    },
    {
      key: "deliveries",
      header: "Deliveries",
      numeric: true,
      sortValue: (wh) => wh.deliveries,
      cell: (wh) => <span className="font-mono text-xs font-semibold tabular-nums">{wh.deliveries.toLocaleString()}</span>,
    },
    {
      key: "lastDelivery",
      header: "Last Delivery",
      sortValue: (wh) => wh.lastDelivery,
      cell: (wh) => (
        <span className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
          {new Date(wh.lastDelivery).toLocaleDateString()}{" "}
          {new Date(wh.lastDelivery).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (wh) => wh.status,
      cell: (wh) => <StatusBadge tone={statusTones[wh.status]}>{wh.status}</StatusBadge>,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (wh) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-1.5 text-[10px]"
            onClick={() => openInspector(wh)}
            aria-label={`Inspect ${wh.name}`}
          >
            <SlidersHorizontal className="me-1 h-3 w-3" /> Inspect
          </Button>
          {!isReadOnly ? (
            <>
              <Button size="sm" variant="ghost" className="h-7 px-1.5 text-[10px]" onClick={() => handleTest(wh.id)}>
                <Play className="me-1 h-3 w-3" /> Test
              </Button>
              {wh.status === "active" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[10px]"
                  aria-label={`Pause ${wh.name}`}
                  onClick={() => handlePause(wh.id)}
                >
                  <Pause className="h-3 w-3" />
                </Button>
              )}
              {wh.status === "paused" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[10px]"
                  aria-label={`Resume ${wh.name}`}
                  onClick={() => handleResume(wh.id)}
                >
                  <RefreshCw className="h-3 w-3" />
                </Button>
              )}
              {wh.status === "failing" && (
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-7 px-2 text-[10px]"
                  onClick={() => handleRetry(wh.id)}
                >
                  <RefreshCw className="me-1 h-3 w-3" /> Retry
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-destructive hover:text-destructive"
                aria-label={`Delete ${wh.name}`}
                onClick={() => requestSensitiveAction({ kind: "delete", webhook: wh })}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  const deliveryColumns: Column<WebhookDelivery>[] = [
    {
      key: "event",
      header: "Event",
      sortValue: (d) => d.event,
      cell: (d) => (
        <Badge variant="outline" className={cn("text-[10px]", eventBadgeClass(d.event))}>
          {d.event}
        </Badge>
      ),
    },
    {
      key: "webhookId",
      header: "Endpoint",
      sortValue: (d) => webhooks.find((w) => w.id === d.webhookId)?.name ?? d.webhookId,
      cell: (d) => <span className="text-xs">{webhooks.find((w) => w.id === d.webhookId)?.name ?? d.webhookId}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (d) => d.status,
      cell: (d) => <StatusBadge tone={statusTones[d.status]}>{d.status}</StatusBadge>,
    },
    {
      key: "responseCode",
      header: "Response",
      numeric: true,
      sortValue: (d) => d.responseCode,
      cell: (d) => (
        <Badge
          variant="outline"
          className={cn(
            "font-mono text-[10px] tabular-nums",
            d.responseCode >= 200 && d.responseCode < 300
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
          )}
        >
          {d.responseCode}
        </Badge>
      ),
    },
    {
      key: "duration",
      header: "Duration",
      numeric: true,
      sortValue: (d) => d.duration,
      cell: (d) => <span className="font-mono text-xs tabular-nums">{d.duration}ms</span>,
    },
    {
      key: "attempt",
      header: "Attempt",
      numeric: true,
      sortValue: (d) => d.attempt,
      cell: (d) => <span className="font-mono text-xs tabular-nums">#{d.attempt}</span>,
    },
    {
      key: "timestamp",
      header: "Timestamp",
      sortValue: (d) => d.timestamp,
      cell: (d) => (
        <span className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
          {new Date(d.timestamp).toLocaleString()}
        </span>
      ),
    },
  ];

  const isHealthy = stats.failing === 0 && quarantinedCount === 0;

  return (
    <Page>
      <PageContent>
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  isHealthy
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isHealthy ? "bg-emerald-600 dark:bg-emerald-400" : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {isHealthy
                  ? `All ${stats.active} active endpoints healthy`
                  : `${stats.failing} failing · ${quarantinedCount} quarantined DLQ`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Webhooks &amp; DLQ Diagnostics
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Endpoint registry, HMAC-SHA256 signing secret governance, delivery telemetry, and chronological DLQ replay.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => setShowDeliveries((v) => !v)}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              {showDeliveries ? "Hide" : "Show"} Delivery Log
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("integrations")}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Integrations
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={() => setShowCreate(true)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Endpoint
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading webhooks…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Webhook metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Registered Endpoints</span>
                <Webhook className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.total}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.totalDeliveries.toLocaleString()} cumulative deliveries
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Endpoints</span>
                <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
                {stats.active}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.paused} paused
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Failing &amp; Quarantined</span>
                <AlertTriangle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p
                className={cn(
                  "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                  stats.failing > 0 || quarantinedCount > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              >
                {stats.failing + quarantinedCount}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.failing} failing · {quarantinedCount} DLQ · {hmacFailCount} HMAC mismatch
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Avg Success Rate</span>
                <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p
                className={cn(
                  "mt-2 text-2xl font-semibold tracking-tight tabular-nums",
                  parseFloat(stats.avgSuccess) > 95
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400",
                )}
              >
                {stats.avgSuccess}%
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Across all registered tenants
              </p>
            </div>
          </section>

          {/* Status filter pills */}
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "active", "paused", "failing"] as const).map((st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? "default" : "outline"}
                className="h-7 px-3 text-xs capitalize"
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </Button>
            ))}
          </div>

          {/* Endpoints DataTable */}
          <DataTable
            columns={endpointColumns}
            data={filtered}
            rowKey={(wh) => wh.id}
            onRowClick={(wh) => openInspector(wh)}
            pageSize={8}
            searchableText={(wh) => `${wh.name} ${wh.url} ${wh.tenant} ${wh.events.join(" ")}`}
            emptyTitle="No webhooks match your filter."
          />

          {/* Delivery log */}
          {showDeliveries && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Recent Deliveries</CardTitle>
                <CardDescription className="text-xs">
                  Sorted newest-first across all registered webhook endpoints.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={deliveryColumns}
                  data={deliveries}
                  rowKey={(d) => d.id}
                  pageSize={8}
                  searchableText={(d) => `${d.event} ${d.status} ${d.responseCode} ${d.webhookId}`}
                  emptyTitle="No deliveries recorded yet."
                />
              </CardContent>
            </Card>
          )}

          {/* External Provider Webhook Diagnostics & DLQ Replay */}
          <Card>
            <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <h2 className="text-base font-semibold">
                    External Provider Webhook Diagnostics &amp; DLQ Replay
                  </h2>
                  {quarantinedCount > 0 && (
                    <Badge variant="destructive" className="text-[10px] tabular-nums">
                      {quarantinedCount} Quarantined DLQ
                    </Badge>
                  )}
                  {hmacFailCount > 0 && (
                    <Badge
                      variant="outline"
                      className="border-rose-500/40 text-[10px] tabular-nums text-rose-700 dark:text-rose-300"
                    >
                      {hmacFailCount} HMAC Mismatch
                    </Badge>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Inspect inbound Sumsub, Riseworks, BridgerPay, Ethoca RDR, MT5 Bridge, and DocuSign webhook contracts, verify HMAC-SHA256 signatures against an expected header, and replay quarantined DLQ events chronologically.
                </p>
              </div>
              {!isReadOnly ? (
                <Button
                  size="sm"
                  variant={quarantinedCount > 0 ? "default" : "outline"}
                  disabled={quarantinedCount === 0}
                  onClick={handleReplayAllDlq}
                  className="shrink-0 gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Replay All Quarantined ({quarantinedCount})
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/50 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-2.5 text-start">Event ID &amp; Provider</th>
                      <th className="px-4 py-2.5 text-start">Failure Contract</th>
                      <th className="px-4 py-2.5 text-start">HMAC-SHA256</th>
                      <th className="px-4 py-2.5 text-start">HTTP / Latency</th>
                      <th className="px-4 py-2.5 text-start">DLQ State</th>
                      <th className="px-4 py-2.5 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {dlqEvents.map((ev) => (
                      <tr key={ev.id} className="transition-colors hover:bg-muted/20">
                        <td className="px-4 py-2.5">
                          <p className="font-mono font-semibold">{ev.id}</p>
                          <p className="text-[11px] text-muted-foreground">{ev.providerName}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-foreground">{ev.contractLabel}</p>
                          <p className="font-mono text-[10px] text-muted-foreground">{ev.eventType}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge tone={ev.hmacStatus === "pass" ? "success" : "danger"}>
                            {ev.hmacStatus === "pass" ? "HMAC PASS" : "HMAC FAIL"}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums">
                          <span className={ev.httpCode >= 400 ? "font-semibold text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}>
                            {ev.httpCode}
                          </span>{" "}
                          <span className="text-muted-foreground">· {ev.latencyMs}ms</span>
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge
                            tone={
                              ev.status === "quarantined_dlq"
                                ? "danger"
                                : ev.status === "replayed"
                                  ? "info"
                                  : "success"
                            }
                          >
                            {ev.status.replace(/_/g, " ")}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-2.5 text-end">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() => openDlqInspector(ev)}
                            >
                              Inspect Payload
                            </Button>
                            {!isReadOnly && ev.status === "quarantined_dlq" && (
                              <Button
                                size="sm"
                                className="h-7 gap-1 text-[11px]"
                                onClick={() => handleReplayDlqEvent(ev)}
                              >
                                <RotateCcw className="h-3 w-3" aria-hidden="true" /> Replay
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Create endpoint dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add webhook endpoint</DialogTitle>
            <DialogDescription>
              Register a new delivery endpoint. The HMAC signing secret is generated on create.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="wh-new-name" className="text-xs">Name</Label>
              <Input id="wh-new-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Alpha Capital — Order Events" className="mt-1" />
            </div>
            <div>
              <Label htmlFor="wh-new-url" className="text-xs">Endpoint URL</Label>
              <Input id="wh-new-url" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://api.example.com/webhooks/orders" className="mt-1 font-mono text-xs" />
            </div>
            <div>
              <Label htmlFor="wh-new-events" className="text-xs">Events (comma-separated)</Label>
              <Input id="wh-new-events" value={newEvents} onChange={(e) => setNewEvents(e.target.value)} placeholder="order.created, order.filled" className="mt-1 font-mono text-xs" />
            </div>
            <div>
              <Label htmlFor="wh-new-tenant" className="text-xs">Tenant</Label>
              <Input id="wh-new-tenant" value={newTenant} onChange={(e) => setNewTenant(e.target.value)} placeholder="Alpha Capital" className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button size="sm" onClick={handleCreate} disabled={!newName.trim() || !newUrl.trim()}>Create endpoint</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DLQ Payload & REAL HMAC-SHA256 Verifier Dialog */}
      <Dialog open={inspectedDlq !== null} onOpenChange={(open) => !open && setInspectedDlq(null)}>
        <DialogContent className="max-w-2xl">
          {inspectedDlq && (() => {
            const computedSig = computeWebhookHmacSeal(inspectedDlq.rawPayloadJson, testHmacSecret);
            const hasExpected = expectedHmacInput.trim().length > 0;
            const verifyRes = hasExpected
              ? verifyWebhookHmacSignature(inspectedDlq.rawPayloadJson, testHmacSecret, expectedHmacInput)
              : null;
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex flex-wrap items-center gap-2">
                    <span>{inspectedDlq.id}</span>
                    <Badge variant="outline">{inspectedDlq.providerName}</Badge>
                    <StatusBadge tone={inspectedDlq.hmacStatus === "pass" ? "success" : "danger"}>
                      {inspectedDlq.hmacStatus === "pass" ? "HMAC PASS" : "HMAC FAIL (401)"}
                    </StatusBadge>
                  </DialogTitle>
                  <DialogDescription>
                    {inspectedDlq.contractLabel} — {inspectedDlq.eventType}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-xs">
                  <div className="space-y-1 rounded-md border bg-muted/30 p-3">
                    <p className="font-semibold text-foreground">Cross-App UI Surface Impact</p>
                    <p className="text-muted-foreground">{inspectedDlq.uiSurfaceImpact}</p>
                    <p className="pt-1 font-semibold text-foreground">Recommended Recovery</p>
                    <p className="text-muted-foreground">{inspectedDlq.recommendedRecovery}</p>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Raw Inbound JSON Payload
                      </p>
                      <pre className="max-h-44 overflow-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[11px]">
                        {inspectedDlq.rawPayloadJson}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Normalized PFaaS State Diff
                      </p>
                      <pre className="max-h-44 overflow-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[11px]">
                        {inspectedDlq.normalizedDiffJson}
                      </pre>
                    </div>
                  </div>
                  <div className="space-y-2.5 rounded-md border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        <span>HMAC-SHA256 Signature Verifier</span>
                      </div>
                      {verifyRes ? (
                        <Badge
                          variant="outline"
                          className={cn(
                            "shrink-0 font-mono text-[10px]",
                            verifyRes.valid
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                          )}
                        >
                          {verifyRes.valid ? "MATCH — Signature Verified" : "MISMATCH — Invalid Signature"}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          Awaiting expected signature
                        </Badge>
                      )}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="dlq-hmac-secret" className="text-[11px] text-muted-foreground">
                          Signing Secret
                        </Label>
                        <Input
                          id="dlq-hmac-secret"
                          value={testHmacSecret}
                          onChange={(e) => setTestHmacSecret(e.target.value)}
                          placeholder="Paste signing secret..."
                          className="h-8 font-mono text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="dlq-hmac-expected" className="text-[11px] text-muted-foreground">
                          Expected Inbound Signature Header
                        </Label>
                        <Input
                          id="dlq-hmac-expected"
                          value={expectedHmacInput}
                          onChange={(e) => setExpectedHmacInput(e.target.value)}
                          placeholder="sha256=..."
                          className="h-8 font-mono text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-muted/40 px-2.5 py-1.5 font-mono text-[10px] text-muted-foreground">
                      <span className="truncate">Computed: {computedSig}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 shrink-0 px-2 text-[10px]"
                        onClick={() => setExpectedHmacInput(computedSig)}
                      >
                        Use computed digest
                      </Button>
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" size="sm" onClick={() => setInspectedDlq(null)}>
                    Close
                  </Button>
                  {!isReadOnly ? (
                    <Button
                      size="sm"
                      onClick={() => handleReplayDlqEvent(inspectedDlq)}
                      className="gap-1.5"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Replay Event Chronologically
                    </Button>
                  ) : null}
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Endpoint Inspector Sheet (no nested AlertDialog/Dialog inside) */}
      <Sheet open={!!selectedWebhook} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {selectedWebhook && (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle>{selectedWebhook.name}</SheetTitle>
                  <StatusBadge tone={statusTones[selectedWebhook.status]}>{selectedWebhook.status}</StatusBadge>
                </div>
                <SheetDescription>
                  Inspect signing secret, update subscribed events or endpoint URL, and review recent deliveries.
                </SheetDescription>
              </SheetHeader>

              <div className="space-y-4 px-4">
                <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-muted-foreground">Signing secret</span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-xs"
                        onClick={() => setRevealSecret((v) => !v)}
                      >
                        {revealSecret ? <EyeOff className="me-1 h-3 w-3" /> : <Eye className="me-1 h-3 w-3" />}
                        {revealSecret ? "Hide" : "Reveal"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-xs"
                        onClick={() => handleCopySecret(selectedWebhook.secret)}
                      >
                        <Copy className="me-1 h-3 w-3" /> Copy
                      </Button>
                      {!isReadOnly ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-xs"
                          onClick={() => requestSensitiveAction({ kind: "rotate_secret", webhook: selectedWebhook })}
                        >
                          <KeyRound className="me-1 h-3 w-3" /> Rotate
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <p className="break-all font-mono text-xs">
                    {revealSecret ? selectedWebhook.secret : "whsec_••••••••••••••••"}
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <Label htmlFor="wh-edit-name" className="text-xs">Endpoint Name</Label>
                    <Input id="wh-edit-name" value={editName} onChange={(e) => setEditName(e.target.value)} disabled={isReadOnly} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="wh-edit-url" className="text-xs">Endpoint URL</Label>
                    <Input id="wh-edit-url" value={editUrl} onChange={(e) => setEditUrl(e.target.value)} disabled={isReadOnly} className="mt-1 font-mono text-xs" />
                  </div>
                  <div>
                    <Label htmlFor="wh-edit-events" className="text-xs">Subscribed Events (comma-separated)</Label>
                    <Input id="wh-edit-events" value={editEvents} onChange={(e) => setEditEvents(e.target.value)} disabled={isReadOnly} className="mt-1 font-mono text-xs" />
                  </div>
                  <div>
                    <Label htmlFor="wh-edit-tenant" className="text-xs">Tenant</Label>
                    <Input id="wh-edit-tenant" value={editTenant} onChange={(e) => setEditTenant(e.target.value)} disabled={isReadOnly} className="mt-1" />
                  </div>
                </div>

                <div className="space-y-2 border-t pt-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Endpoint Deliveries ({selectedDeliveries.length})
                    </p>
                    {!isReadOnly ? (
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleTest(selectedWebhook.id)}>
                        <Play className="me-1 h-3 w-3" /> Send Test
                      </Button>
                    ) : null}
                  </div>
                  {selectedDeliveries.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No recent deliveries recorded for this endpoint yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedDeliveries.slice(0, 6).map((dlv) => (
                        <li key={dlv.id} className="flex items-center justify-between rounded-md border p-2 text-xs">
                          <div>
                            <span className="font-mono font-medium">{dlv.event}</span>
                            <p className="text-[10px] tabular-nums text-muted-foreground">
                              {new Date(dlv.timestamp).toLocaleString()} · {dlv.duration}ms · attempt #{dlv.attempt}
                            </p>
                          </div>
                          <StatusBadge tone={statusTones[dlv.status]}>{dlv.responseCode}</StatusBadge>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <SheetFooter className="mt-4 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                {!isReadOnly ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => requestSensitiveAction({ kind: "delete", webhook: selectedWebhook })}
                  >
                    <Trash2 className="me-1 h-3.5 w-3.5" /> Delete Endpoint
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setSelectedId(null)}>Close</Button>
                  {!isReadOnly ? (
                    <Button size="sm" onClick={handleSaveInspector} disabled={!editName.trim() || !editUrl.trim()}>
                      Save Changes
                    </Button>
                  ) : null}
                </div>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Two-operator Maker-Checker Dialog for secret rotation & delete */}
      {sensitiveAction ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setSensitiveAction(null);
          }}
          actionKey={
            sensitiveAction.kind === "rotate_secret"
              ? "webhook.rotate_secret"
              : "webhook.delete"
          }
          title={
            sensitiveAction.kind === "rotate_secret"
              ? `Rotate HMAC secret for "${sensitiveAction.webhook.name}"`
              : `Delete webhook "${sensitiveAction.webhook.name}"`
          }
          consequence={
            sensitiveAction.kind === "rotate_secret"
              ? "Issues a new HMAC-SHA256 signing secret immediately on approval; receivers using the old secret will fail verification."
              : "Permanently removes this endpoint and all associated delivery history once approved."
          }
          blastRadius={
            sensitiveAction.kind === "rotate_secret"
              ? [
                  `Current secret (${sensitiveAction.webhook.secret}) stops validating outbound payloads`,
                  `Tenant ${sensitiveAction.webhook.tenant} must deploy the new signing secret`,
                  "Two-operator approval required — request expires in 10 minutes",
                ]
              : [
                  `Event deliveries to ${sensitiveAction.webhook.url} stop permanently`,
                  `${sensitiveAction.webhook.deliveries.toLocaleString()} historical delivery count removed`,
                  "Two-operator approval required — request expires in 10 minutes",
                ]
          }
          detail={`Webhook ${sensitiveAction.kind === "rotate_secret" ? "secret rotation" : "deletion"} · ${sensitiveAction.webhook.id}`}
          twoOperator
          requireReason
          beforeState={{
            id: sensitiveAction.webhook.id,
            status: sensitiveAction.webhook.status,
            secret: sensitiveAction.webhook.secret,
            url: sensitiveAction.webhook.url,
          }}
          afterState={
            sensitiveAction.kind === "rotate_secret"
              ? {
                  id: sensitiveAction.webhook.id,
                  status: sensitiveAction.webhook.status,
                  secret: "whsec_*** (rotated on approval)",
                  url: sensitiveAction.webhook.url,
                }
              : {
                  id: sensitiveAction.webhook.id,
                  status: "deleted",
                  url: null,
                }
          }
          approvalPayload={{ webhookId: sensitiveAction.webhook.id }}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title:
                sensitiveAction.kind === "rotate_secret"
                  ? "Secret rotation pending approval"
                  : "Webhook deletion pending approval",
              description: "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}
    </Page>
  );
}
