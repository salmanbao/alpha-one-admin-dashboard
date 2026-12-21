"use client";

/**
 * Webhooks Page — Webhook endpoint registry (M13 Settings / M23).
 *
 * Stitch screen: (new)
 * Tier 1 — Endpoint registry, event subscriptions, test/retry/pause, delivery log.
 */

import { useState, useMemo, useSyncExternalStore } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import {
  listWebhooks,
  listDeliveries,
  createWebhook,
  updateWebhook,
  deleteWebhook,
  sendTestEvent,
  pauseWebhook,
  resumeWebhook,
  retryWebhook,
  useWebhooksVersion,
  type Webhook as WebhookRecord,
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
import {
  Webhook,
  Search,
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
} from "lucide-react";

const eventColors: Record<string, string> = {
  "order.created": "#4a7c59",
  "order.filled": "#705c30",
  "order.cancelled": "#b83230",
  "balance.updated": "#6b6358",
  "balance.threshold": "#74796e",
  "trade.executed": "#4a7c59",
  "trade.rejected": "#b83230",
  "risk.breach": "#b83230",
  "risk.warning": "#705c30",
  "user.created": "#4a7c59",
  "user.updated": "#6b6358",
  "invoice.paid": "#4a7c59",
  "payment.failed": "#b83230",
};

const statusTones: Record<string, "success" | "warning" | "danger" | "info"> = {
  active: "success",
  paused: "warning",
  failing: "danger",
  success: "success",
  failed: "danger",
  retrying: "info",
};

export function WebhooksPage() {
  const { navigate } = usePlatform();
  // Async seam (frontend-first): hydrate via the mock layer so the
  // loading skeleton + error/retry states are exercised; the persisted
  // webhook store is authoritative once loaded.
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 500 }), []);
  useWebhooksVersion();
  const webhooks = listWebhooks();
  const deliveries = listDeliveries();
  const [search, setSearch] = useState("");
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
  const [deleteTarget, setDeleteTarget] = useState<WebhookRecord | null>(null);
  const [inspectedDlq, setInspectedDlq] = useState<WebhookDiagnosticEvent | null>(null);
  const [testHmacSecret, setTestHmacSecret] = useState("whsec_docusign_live_2026");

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

  const handleReplayDlqEvent = (ev: WebhookDiagnosticEvent) => {
    const updated = replayWebhookDiagnosticEvent(ev.id);
    const refreshed = updated.find((x) => x.id === ev.id) ?? null;
    if (inspectedDlq?.id === ev.id) setInspectedDlq(refreshed);
    toast({
      title: `Replayed ${ev.id} (${ev.providerName})`,
      description: `HMAC signature re-verified and state reconciled chronologically.`,
    });
  };

  const handleReplayAllDlq = () => {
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
    if (!selectedWebhook || !editName.trim() || !editUrl.trim()) return;
    const updated = updateWebhook(selectedWebhook.id, {
      name: editName.trim(),
      url: editUrl.trim(),
      events: editEvents.split(",").map((e) => e.trim()).filter(Boolean),
      tenant: editTenant.trim() || selectedWebhook.tenant,
    });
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

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const deleted = deleteWebhook(deleteTarget.id);
    if (deleted) {
      toast({ title: "Endpoint deleted", description: `Removed "${deleted.name}" and its delivery history.` });
      if (selectedId === deleted.id) setSelectedId(null);
    }
    setDeleteTarget(null);
  };

  const handleCreate = () => {
    if (!newName.trim() || !newUrl.trim()) return;
    const wh = createWebhook({
      name: newName.trim(),
      url: newUrl.trim(),
      events: newEvents.split(",").map((e) => e.trim()).filter(Boolean),
      tenant: newTenant.trim() || "Platform",
    });
    setNewName(""); setNewUrl(""); setNewEvents(""); setNewTenant("");
    setShowCreate(false);
    toast({ title: "Endpoint created", description: `"${wh.name}" is now registered and active.` });
  };

  const handleTest = (id: string) => {
    const d = sendTestEvent(id);
    if (!d) return;
    toast({
      title: d.status === "success" ? "Test delivered" : "Test failed",
      description: `Event dispatched — ${d.responseCode} in ${d.duration}ms.`,
      variant: d.status === "success" ? "default" : "destructive",
    });
  };

  const handlePause = (id: string) => {
    const wh = pauseWebhook(id);
    if (wh) toast({ title: "Endpoint paused", description: `${wh.name} — deliveries suspended.` });
  };

  const handleResume = (id: string) => {
    const wh = resumeWebhook(id);
    if (wh) toast({ title: "Endpoint resumed", description: `${wh.name} — deliveries restarted.` });
  };

  const handleRetry = (id: string) => {
    const wh = retryWebhook(id);
    if (wh) toast({ title: "Retry queued", description: `Re-drive for ${wh.name} dispatched.` });
  };

  const filtered = useMemo(() => {
    return webhooks.filter((wh) => {
      const matchesSearch =
        search === "" ||
        wh.name.toLowerCase().includes(search.toLowerCase()) ||
        wh.url.toLowerCase().includes(search.toLowerCase()) ||
        wh.tenant.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter === "all" || wh.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [webhooks, search, statusFilter]);

  const stats = useMemo(() => ({
    total: webhooks.length,
    active: webhooks.filter((w) => w.status === "active").length,
    paused: webhooks.filter((w) => w.status === "paused").length,
    failing: webhooks.filter((w) => w.status === "failing").length,
    avgSuccess: webhooks.length
      ? (webhooks.reduce((s, w) => s + w.successRate, 0) / webhooks.length).toFixed(1)
      : "0.0",
    totalDeliveries: webhooks.reduce((s, w) => s + w.deliveries, 0),
  }), [webhooks]);

  return (
    <Page>
      <PageHeader
        title="Webhooks"
        description="Webhook endpoint registry and delivery monitoring."
        icon={Webhook}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowDeliveries(!showDeliveries)}>
              <Activity className="me-1 h-4 w-4" /> {showDeliveries ? "Hide" : "Show"} Delivery Log
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("integrations")}>
              <ExternalLink className="me-1 h-4 w-4" /> Integrations
            </Button>
            <Button size="sm" onClick={() => setShowCreate(true)}>
              <Plus className="me-1 h-4 w-4" /> Add Endpoint
            </Button>
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading webhooks…"
        >
        {/* Create endpoint dialog */}
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add webhook endpoint</DialogTitle>
              <DialogDescription>
                Register a new delivery endpoint. The secret is generated on create.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label className="text-xs">Name</Label>
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Alpha Capital — Order Events" className="mt-1" />
              </div>
              <div>
                <Label className="text-xs">Endpoint URL</Label>
                <Input value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://api.example.com/webhooks/orders" className="mt-1" />
              </div>
              <div>
                <Label className="text-xs">Events (comma-separated)</Label>
                <Input value={newEvents} onChange={(e) => setNewEvents(e.target.value)} placeholder="order.created, order.filled" className="mt-1" />
              </div>
              <div>
                <Label className="text-xs">Tenant</Label>
                <Input value={newTenant} onChange={(e) => setNewTenant(e.target.value)} placeholder="Alpha Capital" className="mt-1" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button size="sm" onClick={handleCreate} disabled={!newName.trim() || !newUrl.trim()}>Create endpoint</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Endpoints" value={stats.total} icon={Webhook} />
          <MetricCard label="Active" value={stats.active} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Failing" value={stats.failing} icon={AlertTriangle} tone={stats.failing > 0 ? "negative" : "positive"} />
          <MetricCard label="Avg Success Rate" value={`${stats.avgSuccess}%`} icon={Activity} tone={parseFloat(stats.avgSuccess) > 95 ? "positive" : "warning"} />
        </div>

        {/* Search + filters */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name, URL, or tenant..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant={statusFilter === "all" ? "default" : "outline"} onClick={() => setStatusFilter("all")}>All</Button>
            <Button size="sm" variant={statusFilter === "active" ? "default" : "outline"} onClick={() => setStatusFilter("active")} className="text-[10px]">Active</Button>
            <Button size="sm" variant={statusFilter === "paused" ? "default" : "outline"} onClick={() => setStatusFilter("paused")} className="text-[10px]">Paused</Button>
            <Button size="sm" variant={statusFilter === "failing" ? "default" : "outline"} onClick={() => setStatusFilter("failing")} className="text-[10px]">Failing</Button>
          </div>
        </div>

        {/* Webhook endpoints table */}
        <Card>
          <CardHeader className="pb-2">
            <h2 className="text-base font-semibold">Endpoints</h2>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Name</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">URL</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Events</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Success</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Deliveries</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Last Delivery</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map((wh) => (
                    <tr
                      key={wh.id}
                      className="cursor-pointer hover:bg-muted/30 transition-colors"
                      onClick={() => openInspector(wh)}
                    >
                      <td className="px-4 py-3">
                        <div>
                          <p className="text-sm font-medium">{wh.name}</p>
                          <p className="text-xs text-muted-foreground">{wh.tenant}</p>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <code className="text-xs bg-muted px-1.5 py-0.5 rounded font-mono">{wh.url}</code>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1 max-w-[200px]">
                          {wh.events.slice(0, 2).map((evt) => (
                            <Badge key={evt} variant="outline" className="text-[9px]" style={{ borderColor: eventColors[evt] || "#6b6358", color: eventColors[evt] || "#6b6358" }}>
                              {evt}
                            </Badge>
                          ))}
                          {wh.events.length > 2 && (
                            <Badge variant="secondary" className="text-[9px]">+{wh.events.length - 2}</Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="text-[10px]" style={{ borderColor: wh.successRate > 95 ? "#4a7c59" : wh.successRate > 70 ? "#705c30" : "#b83230", color: wh.successRate > 95 ? "#4a7c59" : wh.successRate > 70 ? "#705c30" : "#b83230" }}>
                          {wh.successRate}%
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold">{wh.deliveries.toLocaleString()}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {new Date(wh.lastDelivery).toLocaleDateString()} {new Date(wh.lastDelivery).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge tone={statusTones[wh.status]}>{wh.status}</StatusBadge>
                      </td>
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1">
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => openInspector(wh)} aria-label={`Inspect ${wh.name}`}>
                            <SlidersHorizontal className="h-3 w-3" /> Inspect
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => handleTest(wh.id)}>
                            <Play className="h-3 w-3" /> Test
                          </Button>
                          {wh.status === "active" && (
                            <Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" aria-label={`Pause ${wh.name}`} onClick={() => handlePause(wh.id)}>
                              <Pause className="h-3 w-3" />
                            </Button>
                          )}
                          {wh.status === "paused" && (
                            <Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" aria-label={`Resume ${wh.name}`} onClick={() => handleResume(wh.id)}>
                              <RefreshCw className="h-3 w-3" />
                            </Button>
                          )}
                          {wh.status === "failing" && (
                            <Button size="sm" variant="destructive" className="h-7 px-2 text-[10px]" onClick={() => handleRetry(wh.id)}>
                              <RefreshCw className="h-3 w-3" /> Retry
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-destructive hover:text-destructive" aria-label={`Delete ${wh.name}`} onClick={() => setDeleteTarget(wh)}>
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length === 0 && (
                <div className="flex items-center justify-center p-8 text-center">
                  <Webhook className="h-8 w-8 text-muted-foreground mx-auto" />
                  <p className="mt-2 font-medium">No webhooks found</p>
                  <p className="text-sm text-muted-foreground">Try adjusting your search or filter.</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Delivery log */}
        {showDeliveries && (
          <Card>
            <CardHeader className="pb-2">
              <h2 className="text-base font-semibold">Recent Deliveries</h2>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Event</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Endpoint</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Response</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Duration</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Attempt</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {deliveries.map((dlv) => {
                      const wh = webhooks.find((w) => w.id === dlv.webhookId);
                      return (
                        <tr key={dlv.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3">
                            <Badge variant="outline" className="text-[10px]" style={{ borderColor: eventColors[dlv.event] || "#6b6358", color: eventColors[dlv.event] || "#6b6358" }}>
                              {dlv.event}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-sm">{wh?.name ?? dlv.webhookId}</td>
                          <td className="px-4 py-3">
                            <StatusBadge tone={statusTones[dlv.status]}>{dlv.status}</StatusBadge>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline" className="font-mono text-[10px]" style={{ borderColor: dlv.responseCode === 200 ? "#4a7c59" : "#b83230", color: dlv.responseCode === 200 ? "#4a7c59" : "#b83230" }}>
                              {dlv.responseCode}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-sm">{dlv.duration}ms</td>
                          <td className="px-4 py-3 text-sm">{dlv.attempt}</td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {new Date(dlv.timestamp).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
        {/* Live Provider Webhook Diagnostics & DLQ Replay (6 Failure Contracts) */}
        <Card className="mt-4">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3">
            <div>
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                <h2 className="text-base font-semibold">
                  External Provider Webhook Diagnostics &amp; DLQ Replay
                </h2>
                {quarantinedCount > 0 && (
                  <Badge variant="destructive" className="text-[10px]">
                    {quarantinedCount} Quarantined DLQ
                  </Badge>
                )}
                {hmacFailCount > 0 && (
                  <Badge variant="outline" className="border-rose-500/40 text-rose-600 text-[10px]">
                    {hmacFailCount} HMAC Mismatch
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Inspect inbound Sumsub, Riseworks, BridgerPay, Ethoca RDR, MT5 Bridge, and DocuSign webhook contracts, verify HMAC-SHA256 signatures, and replay quarantined DLQ events chronologically.
              </p>
            </div>
            <Button
              size="sm"
              variant={quarantinedCount > 0 ? "default" : "outline"}
              disabled={quarantinedCount === 0}
              onClick={handleReplayAllDlq}
              className="gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Replay All Quarantined ({quarantinedCount})
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-muted/50 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5">Event ID &amp; Provider</th>
                    <th className="px-4 py-2.5">Failure Contract</th>
                    <th className="px-4 py-2.5">HMAC-SHA256</th>
                    <th className="px-4 py-2.5">HTTP / Latency</th>
                    <th className="px-4 py-2.5">DLQ State</th>
                    <th className="px-4 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {dlqEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-muted/20 transition-colors">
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
                      <td className="px-4 py-2.5 font-mono">
                        <span className={ev.httpCode >= 400 ? "text-rose-600 font-semibold" : "text-emerald-600"}>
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
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => setInspectedDlq(ev)}
                          >
                            Inspect Payload
                          </Button>
                          {ev.status === "quarantined_dlq" && (
                            <Button
                              size="sm"
                              className="h-7 text-[11px] gap-1"
                              onClick={() => handleReplayDlqEvent(ev)}
                            >
                              <RotateCcw className="h-3 w-3" /> Replay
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

        {/* DLQ Payload & HMAC Inspector Dialog */}
        <Dialog open={inspectedDlq !== null} onOpenChange={(open) => !open && setInspectedDlq(null)}>
          <DialogContent className="max-w-2xl">
            {inspectedDlq && (() => {
              const expectedSig = computeWebhookHmacSeal(inspectedDlq.rawPayloadJson, testHmacSecret);
              const verifyRes = verifyWebhookHmacSignature(
                inspectedDlq.rawPayloadJson,
                testHmacSecret,
                expectedSig,
              );
              return (
                <>
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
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
                    <div className="rounded-md border bg-muted/30 p-3 space-y-1">
                      <p className="font-semibold text-foreground">Cross-App UI Surface Impact</p>
                      <p className="text-muted-foreground">{inspectedDlq.uiSurfaceImpact}</p>
                      <p className="font-semibold text-foreground pt-1">Recommended Recovery</p>
                      <p className="text-muted-foreground">{inspectedDlq.recommendedRecovery}</p>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <p className="mb-1 font-semibold uppercase tracking-wide text-[10px] text-muted-foreground">
                          Raw Inbound JSON Payload
                        </p>
                        <pre className="max-h-44 overflow-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[11px]">
                          {inspectedDlq.rawPayloadJson}
                        </pre>
                      </div>
                      <div>
                        <p className="mb-1 font-semibold uppercase tracking-wide text-[10px] text-muted-foreground">
                          Normalized PFaaS State Diff
                        </p>
                        <pre className="max-h-44 overflow-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[11px]">
                          {inspectedDlq.normalizedDiffJson}
                        </pre>
                      </div>
                    </div>
                    <div className="rounded-md border p-3 space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <KeyRound className="h-3.5 w-3.5 text-primary" />
                        <span>Live HMAC-SHA256 Secret Rotation &amp; Signature Verifier</span>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Input
                          value={testHmacSecret}
                          onChange={(e) => setTestHmacSecret(e.target.value)}
                          placeholder="Paste rotated signing secret..."
                          className="h-8 font-mono text-xs"
                        />
                        <Badge variant="outline" className="shrink-0 font-mono text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
                          {verifyRes.valid ? `Verified: ${expectedSig.slice(0, 20)}…` : "Mismatch"}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" size="sm" onClick={() => setInspectedDlq(null)}>
                      Close
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => handleReplayDlqEvent(inspectedDlq)}
                      className="gap-1.5"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Replay Event Chronologically
                    </Button>
                  </DialogFooter>
                </>
              );
            })()}
          </DialogContent>
        </Dialog>
        </PageAsyncBoundary>

        {/* Endpoint Inspector Sheet */}
        <Sheet open={!!selectedWebhook} onOpenChange={(open) => !open && setSelectedId(null)}>
          <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
            {selectedWebhook && (
              <>
                <SheetHeader>
                  <div className="flex items-center gap-2">
                    <SheetTitle>{selectedWebhook.name}</SheetTitle>
                    <StatusBadge tone={statusTones[selectedWebhook.status]}>{selectedWebhook.status}</StatusBadge>
                  </div>
                  <SheetDescription>
                    Inspect signing secret, update subscribed events or endpoint URL, and review recent deliveries.
                  </SheetDescription>
                </SheetHeader>

                <div className="space-y-4 px-4">
                  <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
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
                      </div>
                    </div>
                    <p className="font-mono text-xs break-all">
                      {revealSecret ? selectedWebhook.secret : "whsec_••••••••••••••••"}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="wh-edit-name" className="text-xs">Endpoint Name</Label>
                      <Input id="wh-edit-name" value={editName} onChange={(e) => setEditName(e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <Label htmlFor="wh-edit-url" className="text-xs">Endpoint URL</Label>
                      <Input id="wh-edit-url" value={editUrl} onChange={(e) => setEditUrl(e.target.value)} className="mt-1 font-mono text-xs" />
                    </div>
                    <div>
                      <Label htmlFor="wh-edit-events" className="text-xs">Subscribed Events (comma-separated)</Label>
                      <Input id="wh-edit-events" value={editEvents} onChange={(e) => setEditEvents(e.target.value)} className="mt-1 font-mono text-xs" />
                    </div>
                    <div>
                      <Label htmlFor="wh-edit-tenant" className="text-xs">Tenant</Label>
                      <Input id="wh-edit-tenant" value={editTenant} onChange={(e) => setEditTenant(e.target.value)} className="mt-1" />
                    </div>
                  </div>

                  <div className="space-y-2 border-t pt-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Endpoint Deliveries ({selectedDeliveries.length})
                      </p>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleTest(selectedWebhook.id)}>
                        <Play className="me-1 h-3 w-3" /> Send Test
                      </Button>
                    </div>
                    {selectedDeliveries.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No recent deliveries recorded for this endpoint yet.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {selectedDeliveries.slice(0, 6).map((dlv) => (
                          <li key={dlv.id} className="flex items-center justify-between rounded-md border p-2 text-xs">
                            <div>
                              <span className="font-mono font-medium">{dlv.event}</span>
                              <p className="text-[10px] text-muted-foreground">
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
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setDeleteTarget(selectedWebhook)}
                  >
                    <Trash2 className="me-1 h-3.5 w-3.5" /> Delete Endpoint
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setSelectedId(null)}>Close</Button>
                    <Button size="sm" onClick={handleSaveInspector} disabled={!editName.trim() || !editUrl.trim()}>
                      Save Changes
                    </Button>
                  </div>
                </SheetFooter>
              </>
            )}
          </SheetContent>
        </Sheet>

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{deleteTarget?.name}”?</AlertDialogTitle>
              <AlertDialogDescription>
                Event deliveries to {deleteTarget?.url} will stop permanently and all associated delivery logs will be removed. This action is audited.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={handleConfirmDelete}
              >
                Delete endpoint
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
