"use client";
/**
 * R4-01 — Send Queue & Gateway Health.
 *
 * UI layout:
 *   - Top strip: queue depth, dispatch rate last hour, oldest queued message age,
 *     dead-letter count, and kill-switch state (protected by CONFIRM dialog)
 *   - Queue table: filterable by state and campaign with live Retry + Trace drawer
 *   - Dead-letter tab: failed messages with provider error, single & bulk replay
 *   - Adapter grid: provider health cards backed by `channel-infra-store` showing
 *     health, circuit breaker, deterministic latency, daily cap utilization, and
 *     per-provider queue/dead-letter counts
 */

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { hashStr } from "@/lib/platform/mock-data";
import { recordAudit } from "@/lib/audit";
import { listProviders, testProvider } from "../channel-infra-store";
import { relativeTime } from "@/modules/integrations/format";
import {
  listQueue,
  getMessage,
  queueDepthByChannel,
  oldestQueuedAgeMs,
  dispatchRateLastHour,
  deadLetterCount,
  isKillSwitchOn,
  retry$,
  deadLetterReplay$,
  setKillSwitch$,
  useQueueVersion,
} from "../send-queue-store";
import { Activity, AlertTriangle, Power, RefreshCw, ShieldAlert } from "lucide-react";

const PROVIDER_HEALTH_TONE = (
  health: "ok" | "degraded" | "down",
): "success" | "warning" | "danger" =>
  health === "ok" ? "success" : health === "degraded" ? "warning" : "danger";

export function SendQueuePage() {
  const { user } = usePlatform();
  const actor = user?.name ?? "operator";
  const canOperate = hasPermission(user, "marketing.gateway.operate");
  const queueVersion = useQueueVersion();

  const [providerTick, setProviderTick] = useState(0);
  const [filterState, setFilterState] = useState<{ state: string; campaign: string }>({
    state: "",
    campaign: "",
  });
  const [trace, setTrace] = useState<{ messageId: string; open: boolean }>({
    messageId: "",
    open: false,
  });
  const [killDialogOpen, setKillDialogOpen] = useState(false);
  const [killConfirmText, setKillConfirmText] = useState("");
  const [deadSelectedIds, setDeadSelectedIds] = useState<string[]>([]);

  const rows = useMemo(() => {
    void queueVersion;
    return listQueue();
  }, [queueVersion]);

  const depth = useMemo(() => {
    void queueVersion;
    return queueDepthByChannel();
  }, [queueVersion]);

  const deadCount = deadLetterCount();
  const killOn = isKillSwitchOn();

  const metricRows = useMemo(
    () => [
      {
        label: "Queue depth",
        value: Object.values(depth).reduce((s, v) => s + v, 0),
        isDead: false,
      },
      {
        label: "Dispatch rate (last hour)",
        value: dispatchRateLastHour(),
        isDead: false,
      },
      {
        label: "Oldest queued age",
        value: `${Math.round(oldestQueuedAgeMs() / 1000)}s`,
        isDead: false,
      },
      {
        label: "Dead-letter count",
        value: deadCount,
        isDead: true,
      },
    ],
    [depth, deadCount],
  );

  const filtered = useMemo(() => {
    return rows.filter((m) => {
      const stateMatch = filterState.state ? m.state === filterState.state : true;
      const campaignMatch = filterState.campaign
        ? m.campaign.toLowerCase().includes(filterState.campaign.toLowerCase())
        : true;
      return stateMatch && campaignMatch;
    });
  }, [rows, filterState]);

  const cols: Column<(typeof rows)[0]>[] = [
    {
      key: "id",
      header: "Message ID",
      cell: (r) => <span className="font-mono text-xs">{r.id}</span>,
    },
    {
      key: "campaign",
      header: "Campaign",
      cell: (r) => <span className="text-xs font-medium">{r.campaign}</span>,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => <span className="text-xs text-muted-foreground">{r.tenant}</span>,
    },
    {
      key: "channel",
      header: "Channel",
      cell: (r) => (
        <Badge variant="outline" className="text-[10px]">
          {r.channel}
        </Badge>
      ),
    },
    {
      key: "state",
      header: "State",
      cell: (r) => (
        <div className="flex items-center gap-1">
          <StatusBadge
            tone={
              r.state === "queued" || r.state === "sending"
                ? "info"
                : r.state === "retry"
                  ? "warning"
                  : r.state === "dead"
                    ? "danger"
                    : "success"
            }
          >
            {r.state}
          </StatusBadge>
          {r.halted && (
            <Badge variant="destructive" className="text-[9px]">
              halted
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "attempts",
      header: "Attempts",
      cell: (r) => (
        <span className="text-xs tabular-nums">
          {r.attempts}/{r.maxAttempts}
        </span>
      ),
    },
    {
      key: "nextAttempt",
      header: "Next attempt",
      cell: (r) =>
        r.nextAttempt ? (
          <span className="font-mono text-xs">
            at {new Date(r.nextAttempt).toLocaleTimeString()}
          </span>
        ) : (
          <span className="text-[10px] text-muted-foreground">—</span>
        ),
    },
    {
      key: "provider",
      header: "Provider",
      cell: (r) => <span className="font-mono text-xs">{r.providerId ?? "—"}</span>,
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <div className="flex justify-end gap-1">
          {r.state !== "dead" && r.state !== "delivered" && (
            <Button
              size="sm"
              variant="outline"
              className="h-6 text-[10px]"
              disabled={!canOperate}
              onClick={() => {
                if (!canOperate) {
                  toast({
                    title: "Permission required",
                    description: "Requires Message Delivery Operations access",
                    variant: "destructive",
                  });
                  return;
                }
                retry$(r.id);
                recordAudit({
                  action: "retry",
                  entity: "send-message",
                  entityId: r.id,
                  summary: `Message ${r.id} (${r.campaign}) retried by ${actor}`,
                  module: "marketing",
                  severity: "info",
                  actor,
                });
                toast({ title: "Retried", description: `Message ${r.id} re-enqueued.` });
              }}
            >
              Retry
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="h-6 text-[10px]"
            onClick={() => setTrace({ messageId: r.id, open: true })}
          >
            Trace
          </Button>
        </div>
      ),
    },
  ];

  const deadRows = useMemo(() => rows.filter((m) => m.state === "dead"), [rows]);

  const deadCols: Column<(typeof deadRows)[0]>[] = [
    {
      key: "id",
      header: "Message ID",
      cell: (r) => <span className="font-mono text-xs">{r.id}</span>,
    },
    {
      key: "campaign",
      header: "Campaign",
      cell: (r) => <span className="text-xs font-medium">{r.campaign}</span>,
    },
    {
      key: "provider",
      header: "Provider",
      cell: (r) => <span className="font-mono text-xs">{r.providerId ?? "—"}</span>,
    },
    {
      key: "error",
      header: "Error",
      cell: (r) => <span className="text-xs text-muted-foreground">{r.providerResponse}</span>,
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <div className="flex justify-end gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-6 text-[10px]"
            disabled={!canOperate}
            onClick={() => {
              if (!canOperate) {
                toast({
                  title: "Permission required",
                  description: "Requires Message Delivery Operations access",
                  variant: "destructive",
                });
                return;
              }
              deadLetterReplay$([r.id], actor);
              toast({
                title: "Replayed",
                description: `Dead-letter message ${r.id} re-enqueued.`,
              });
            }}
          >
            Replay
          </Button>
        </div>
      ),
    },
  ];

  // Real provider health cards backed by channel-infra-store
  const providerCards = useMemo(() => {
    void providerTick;
    return listProviders().map((p) => {
      const provMsgs = rows.filter((m) => m.providerId === p.id);
      const activeCount = provMsgs.filter(
        (m) => m.state === "queued" || m.state === "sending" || m.state === "retry",
      ).length;
      const deadForProv = provMsgs.filter((m) => m.state === "dead").length;
      const dailyCap = p.dailyCap ?? 0;
      const usedToday = p.usedToday ?? 0;
      const usagePct = dailyCap > 0 ? Math.min(100, Math.round((usedToday / dailyCap) * 100)) : 0;
      const latencyMs =
        p.health === "down"
          ? 0
          : p.health === "degraded"
            ? 320 + (hashStr(p.id) % 240)
            : 65 + (hashStr(p.id) % 140);
      const circuitBreaker: "open" | "half-open" | "closed" =
        p.health === "down" || p.status === "disconnected"
          ? "open"
          : p.health === "degraded"
            ? "half-open"
            : "closed";

      return {
        ...p,
        activeCount,
        deadForProv,
        dailyCap,
        usedToday,
        usagePct,
        latencyMs,
        circuitBreaker,
      };
    });
  }, [rows, providerTick]);

  const handleKillSwitchToggle = (checked: boolean) => {
    if (checked) {
      setKillConfirmText("");
      setKillDialogOpen(true);
    } else {
      setKillSwitch$(false, actor);
      toast({
        title: "Kill-switch released",
        description: "Gateway dispatch resumed across all channels.",
      });
    }
  };

  const confirmEngageKillSwitch = () => {
    if (killConfirmText.trim() !== "CONFIRM") return;
    setKillSwitch$(true, actor);
    setKillDialogOpen(false);
    setKillConfirmText("");
    toast({
      title: "Kill-switch engaged",
      description: "All pending dispatches halted store-wide.",
      variant: "destructive",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Send Queue & Gateway Health"
        description="Real-time queue state, provider health & circuit breakers, and dead-letter management with audit trail."
        icon={Activity}
        actions={
          <div className="flex items-center gap-2">
            {canOperate && (
              <div className="flex items-center gap-1.5 rounded border px-3 py-1.5">
                <Power className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs font-medium">Kill Switch</span>
                <Switch
                  checked={killOn}
                  aria-label="Toggle send gateway kill switch"
                  onCheckedChange={handleKillSwitchToggle}
                />
                <Badge
                  variant={killOn ? "destructive" : "secondary"}
                  className="text-[10px]"
                >
                  {killOn ? "ENGAGED" : "ACTIVE"}
                </Badge>
              </div>
            )}
          </div>
        }
      />
      <PageContent>
        {killOn && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <span className="flex items-center gap-2 font-medium">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Global send kill-switch is ENGAGED — all pending dispatches are halted.
            </span>
            {canOperate && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => handleKillSwitchToggle(false)}
              >
                Release Kill Switch
              </Button>
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {metricRows.map((m) => (
            <MetricCard
              key={m.label}
              label={m.label}
              value={m.value}
              tone={
                m.label.toLowerCase().includes("dead")
                  ? Number(m.value) > 0
                    ? "negative"
                    : "positive"
                  : "positive"
              }
            />
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-b pb-2 text-xs font-medium text-muted-foreground">
          {(
            [
              { id: "", label: `All (${rows.length})` },
              { id: "queued", label: `Queued (${rows.filter((m) => m.state === "queued").length})` },
              { id: "sending", label: `Sending (${rows.filter((m) => m.state === "sending").length})` },
              { id: "retry", label: `Retry (${rows.filter((m) => m.state === "retry").length})` },
              { id: "dead", label: `Dead (${deadRows.length})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id || "all"}
              type="button"
              onClick={() => setFilterState((fs) => ({ ...fs, state: f.id }))}
              className={`rounded px-2 py-0.5 transition-colors ${
                filterState.state === f.id
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b pb-2">
          <Input
            placeholder="Filter by campaign..."
            value={filterState.campaign}
            onChange={(e) => setFilterState((fs) => ({ ...fs, campaign: e.target.value }))}
            className="h-8 max-w-[240px] text-xs"
          />
          <div className="text-[10px] text-muted-foreground">
            Queue depth by channel:{" "}
            {Object.entries(depth)
              .map(([ch, n]) => `${ch}:${n}`)
              .join(", ") || "idle"}
          </div>
        </div>

        <Tabs defaultValue="queue" className="mt-4">
          <TabsList>
            <TabsTrigger value="queue">Queue</TabsTrigger>
            <TabsTrigger value="dead">Dead Letter ({deadRows.length})</TabsTrigger>
            <TabsTrigger value="adapters">Adapter Grid ({providerCards.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="queue" className="mt-3">
            <DataTable
              columns={cols}
              data={filtered}
              rowKey={(r) => r.id}
              pageSize={12}
              searchableText={(r) => `${r.id} ${r.campaign} ${r.tenant} ${r.providerId ?? ""}`}
            />
          </TabsContent>

          <TabsContent value="dead" className="mt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                {deadRows.length} dead-lettered messages
              </span>
            </div>
            <DataTable
              columns={deadCols}
              data={deadRows}
              rowKey={(r) => r.id}
              pageSize={8}
              searchableText={(r) => `${r.id} ${r.campaign} ${r.providerResponse ?? ""}`}
              selectable
              selectedIds={deadSelectedIds}
              onSelectionChange={setDeadSelectedIds}
              bulkToolbar={
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[10px]"
                  disabled={!canOperate || deadSelectedIds.length === 0}
                  onClick={() => {
                    if (!canOperate) {
                      toast({
                        title: "Permission required",
                        description: "Requires Message Delivery Operations access",
                        variant: "destructive",
                      });
                      return;
                    }
                    deadLetterReplay$(deadSelectedIds, actor);
                    toast({
                      title: "Bulk replayed",
                      description: `${deadSelectedIds.length} dead-lettered messages re-enqueued.`,
                    });
                    setDeadSelectedIds([]);
                  }}
                >
                  Bulk Replay
                </Button>
              }
            />
          </TabsContent>

          <TabsContent value="adapters" className="mt-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {providerCards.map((p) => (
                <Card key={p.id} className="border-muted">
                  <CardContent className="space-y-3 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {p.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          <span className="uppercase">{p.channel}</span> · {p.apiVersion ?? "v1"}{" "}
                          · checked {relativeTime(p.lastCheck)}
                        </p>
                      </div>
                      <StatusBadge tone={PROVIDER_HEALTH_TONE(p.health)}>
                        {p.health}
                      </StatusBadge>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-md border bg-muted/20 p-2">
                        <p className="text-[10px] text-muted-foreground">Latency</p>
                        <p className="font-mono font-semibold text-foreground">
                          {p.latencyMs > 0 ? `${p.latencyMs}ms` : "—"}
                        </p>
                      </div>
                      <div className="rounded-md border bg-muted/20 p-2">
                        <p className="text-[10px] text-muted-foreground">Breaker</p>
                        <p
                          className={`font-mono font-semibold capitalize ${
                            p.circuitBreaker === "open"
                              ? "text-destructive"
                              : p.circuitBreaker === "half-open"
                                ? "text-amber-600"
                                : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          {p.circuitBreaker}
                        </p>
                      </div>
                      <div className="rounded-md border bg-muted/20 p-2">
                        <p className="text-[10px] text-muted-foreground">Queue / Dead</p>
                        <p className="font-mono font-semibold text-foreground">
                          {p.activeCount} /{" "}
                          <span className={p.deadForProv > 0 ? "text-destructive" : ""}>
                            {p.deadForProv}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground">Daily cap usage</span>
                        <span className="font-mono tabular-nums">
                          {p.usedToday.toLocaleString()} / {p.dailyCap.toLocaleString()} (
                          {p.usagePct}%)
                        </span>
                      </div>
                      <Progress value={p.usagePct} className="h-1.5" />
                    </div>

                    <div className="flex items-center justify-between border-t pt-2">
                      <span className="truncate font-mono text-[10px] text-muted-foreground">
                        {p.defaultSender ?? p.status}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-[10px]"
                        onClick={() => {
                          const r = testProvider(p.id);
                          toast({
                            title: r.ok ? "Adapter health check passed" : "Health check failed",
                            description: `${p.name}: ${r.msg}`,
                          });
                          setProviderTick((n) => n + 1);
                        }}
                      >
                        <RefreshCw className="me-1 h-3 w-3" /> Ping
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>
        </Tabs>

        {/* Trace drawer */}
        <Sheet
          open={trace.open}
          onOpenChange={(o) => !o && setTrace((t) => ({ ...t, open: false }))}
        >
          <SheetContent className="overflow-y-auto sm:max-w-md">
            <SheetHeader>
              <SheetTitle>Trace: {trace.messageId}</SheetTitle>
              <SheetDescription>
                Message lifecycle from enqueue to provider acknowledgment
              </SheetDescription>
            </SheetHeader>
            <div className="mt-3 space-y-2 text-xs">
              {getMessage(trace.messageId)?.trace.map((e, i) => (
                <div key={i} className="flex flex-col gap-0.5 rounded border bg-muted/20 p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">{e.event}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {new Date(e.at).toLocaleString()}
                    </span>
                  </div>
                  {e.detail && <span className="text-muted-foreground">{e.detail}</span>}
                </div>
              ))}
            </div>
          </SheetContent>
        </Sheet>

        {/* Kill-switch CONFIRM dialog */}
        <Dialog
          open={killDialogOpen}
          onOpenChange={(open) => {
            setKillDialogOpen(open);
            if (!open) setKillConfirmText("");
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4" /> Engage Global Send Kill-Switch
              </DialogTitle>
              <DialogDescription>
                This immediately halts all queued, retrying, and active dispatches across every
                channel (Email, SMS, WhatsApp, Push) store-wide and logs a warning audit entry.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <Label htmlFor="kill-switch-confirm" className="text-xs font-medium">
                Type <code className="rounded bg-muted px-1 py-0.5 font-mono">CONFIRM</code> to
                halt all dispatches
              </Label>
              <Input
                id="kill-switch-confirm"
                value={killConfirmText}
                onChange={(e) => setKillConfirmText(e.target.value)}
                placeholder="CONFIRM"
                className="font-mono text-xs"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setKillDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={killConfirmText.trim() !== "CONFIRM"}
                onClick={confirmEngageKillSwitch}
              >
                Engage Kill Switch
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
