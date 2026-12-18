"use client";

import * as React from "react";
import {
  Bell,
  Clock,
  CloudUpload,
  Database,
  Layers,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { MetricCard, Page, PageContent, PageHeader } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  deleteCohortSync,
  enqueueDataJob,
  upsertCohortSync,
  useDataJobsStore,
  type CohortSyncSchedule,
  type WarehouseDestinationType,
} from "@/lib/platform/data-jobs-store";
import {
  getTenantAccounts,
  getTenantKyc,
  getTenantTraders,
  getTraderPayouts,
} from "@/lib/platform/mock-data";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  applyPiiMasking,
  buildJsonlString,
  buildSafeCsvString,
  computeSha256Hex,
  enrichTraderToCanonical28,
  resolveExportColumns,
} from "@/lib/platform/trader-portability";
import { effectiveTraderStatus } from "@/modules/trading/trader-store";

const DESTINATION_LABELS: Record<WarehouseDestinationType, string> = {
  aws_s3: "AWS S3 (AES-256)",
  gcs: "Google Cloud Storage",
  sftp: "Encrypted SFTP Drop",
  bigquery: "Google BigQuery",
  snowflake: "Snowflake Stage",
};

const SEGMENT_LABELS: Record<CohortSyncSchedule["segmentKey"], string> = {
  all_traders: "All Active Tenant Traders",
  funded_active: "Funded & Scaling Traders",
  phase_2_candidates: "Phase 2 Evaluation Cohort",
  vip_platinum: "VIP Platinum & High-Payout Cohort",
  kyc_pending: "Pending KYC Verification Cohort",
  high_risk_drawdown: "High-Risk Drawdown Watchlist",
};

export function ScheduledExportsStitchPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const actor = user?.name ?? "Sarah Chen";
  const { cohortSyncs } = useDataJobsStore();
  const traders = React.useMemo(() => getTenantTraders(tid), [tid]);
  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);
  const kycs = React.useMemo(() => getTenantKyc(tid), [tid]);

  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draftName, setDraftName] = React.useState("");
  const [draftSegment, setDraftSegment] =
    React.useState<CohortSyncSchedule["segmentKey"]>("funded_active");
  const [draftDestType, setDraftDestType] =
    React.useState<WarehouseDestinationType>("aws_s3");
  const [draftUri, setDraftUri] = React.useState(
    "s3://alpha-capital-bi-vault/traders/canonical-28/",
  );
  const [draftFormat, setDraftFormat] =
    React.useState<CohortSyncSchedule["format"]>("JSONL");
  const [draftCadence, setDraftCadence] =
    React.useState<CohortSyncSchedule["cadence"]>("Daily (02:00 UTC)");
  const [draftPii, setDraftPii] =
    React.useState<CohortSyncSchedule["piiPolicy"]>("masked");
  const [draftSha256, setDraftSha256] = React.useState(true);
  const [draftRetention, setDraftRetention] = React.useState(90);
  const [draftWebhook, setDraftWebhook] = React.useState(
    "https://hooks.alphacapital.io/ops/export-alerts",
  );
  const [runningId, setRunningId] = React.useState<string | null>(null);

  const selectTradersForSegment = React.useCallback(
    (segmentKey: CohortSyncSchedule["segmentKey"]) => {
      if (segmentKey === "funded_active") {
        return traders.filter((t) => t.challengePhase === "funded");
      }
      if (segmentKey === "phase_2_candidates") {
        return traders.filter((t) => t.challengePhase === "phase-2");
      }
      if (segmentKey === "vip_platinum") {
        return traders.filter((t) => t.equity >= 150_000 || t.totalPnl >= 10_000);
      }
      if (segmentKey === "kyc_pending") {
        const pendingIds = new Set(
          kycs.filter((k) => k.status !== "approved").map((k) => k.traderId),
        );
        return traders.filter((t) => pendingIds.has(t.id));
      }
      if (segmentKey === "high_risk_drawdown") {
        return traders.filter((t) => t.totalPnl < 0 || effectiveTraderStatus(t) === "breached");
      }
      return traders;
    },
    [traders, kycs],
  );

  const openNewDrawer = () => {
    setEditingId(null);
    setDraftName("Nightly Funded Cohort to BigQuery");
    setDraftSegment("funded_active");
    setDraftDestType("bigquery");
    setDraftUri("bq://alpha-analytics-gcp.prop_ops.funded_traders_v1");
    setDraftFormat("JSONL");
    setDraftCadence("Daily (02:00 UTC)");
    setDraftPii("masked");
    setDraftSha256(true);
    setDraftRetention(90);
    setDraftWebhook("https://hooks.alphacapital.io/ops/export-alerts");
    setDrawerOpen(true);
  };

  const openEditDrawer = (sched: CohortSyncSchedule) => {
    setEditingId(sched.id);
    setDraftName(sched.name);
    setDraftSegment(sched.segmentKey);
    setDraftDestType(sched.destinationType);
    setDraftUri(sched.destinationUri);
    setDraftFormat(sched.format);
    setDraftCadence(sched.cadence);
    setDraftPii(sched.piiPolicy);
    setDraftSha256(sched.sha256Manifest);
    setDraftRetention(sched.retentionDays);
    setDraftWebhook(sched.failureWebhookUrl);
    setDrawerOpen(true);
  };

  const handleSaveSchedule = () => {
    const cleanName = draftName.trim() || "Scheduled Trader Cohort Sync";
    const existing = cohortSyncs.find((s) => s.id === editingId);
    const liveCount = selectTradersForSegment(draftSegment).length;
    const next: CohortSyncSchedule = {
      id: editingId ?? `sync-${Date.now().toString(36)}`,
      tenantId: tid,
      name: cleanName,
      segmentKey: draftSegment,
      segmentLabel: SEGMENT_LABELS[draftSegment],
      destinationType: draftDestType,
      destinationUri: draftUri.trim() || "s3://alpha-vault/exports/",
      format: draftFormat,
      cadence: draftCadence,
      piiPolicy: draftPii,
      sha256Manifest: draftSha256,
      retentionDays: Math.max(7, draftRetention),
      failureWebhookUrl: draftWebhook.trim(),
      enabled: existing?.enabled ?? true,
      lastRunAt: existing?.lastRunAt ?? "Scheduled — awaiting run",
      lastRunStatus: existing?.lastRunStatus ?? "Pending",
      lastRowCount: liveCount,
      lastSha256: existing?.lastSha256 ?? "pending",
      retryCount: existing?.retryCount ?? 0,
    };
    upsertCohortSync(next);
    recordAudit({
      action: editingId ? "Updated scheduled trader cohort sync" : "Created scheduled trader cohort sync",
      entity: "cohort-sync",
      entityId: next.id,
      module: "analytics",
      severity: draftPii === "unmasked_encrypted" ? "warning" : "info",
      summary: `${cleanName} (${next.segmentLabel} → ${DESTINATION_LABELS[next.destinationType]} · ${next.format} · PII=${next.piiPolicy})`,
    });
    toast({
      title: editingId ? "Cohort sync updated" : "Cohort sync scheduled",
      description: `${cleanName} targeting ${DESTINATION_LABELS[next.destinationType]}.`,
    });
    setDrawerOpen(false);
  };

  const handleRunNow = async (sched: CohortSyncSchedule) => {
    setRunningId(sched.id);
    try {
      const cohort = selectTradersForSegment(sched.segmentKey);
      const canonical = cohort.map((trader) => {
        const raw = enrichTraderToCanonical28({
          trader,
          effectiveStatus: effectiveTraderStatus(trader),
          accounts: accounts.filter((a) => a.traderId === trader.id),
          kyc: kycs.find((k) => k.traderId === trader.id),
          payouts: getTraderPayouts(trader.id),
        });
        return applyPiiMasking(raw, sched.piiPolicy === "masked");
      });
      const cols = resolveExportColumns("full_28");
      const nowIso = new Date().toISOString();
      const watermark = {
        exportedBy: `Scheduler (${actor})`,
        tenantId: tid,
        exportedAtIso: nowIso,
        piiMode: (sched.piiPolicy === "masked" ? "masked" : "unmasked") as "masked" | "unmasked",
        justification: `Scheduled cohort sync ${sched.id} -> ${sched.destinationUri}`,
      };
      const payload =
        sched.format === "JSONL"
          ? buildJsonlString(canonical, cols, watermark)
          : buildSafeCsvString(canonical, cols, watermark);
      const sha256 = await computeSha256Hex(payload);
      const utcNow = `${nowIso.slice(11, 19)} UTC`;

      upsertCohortSync({
        ...sched,
        lastRunAt: `Today ${utcNow}`,
        lastRunStatus: "Delivered 200 OK",
        lastRowCount: canonical.length,
        lastSha256: sha256,
        retryCount: 0,
      });

      enqueueDataJob({
        tenantId: tid,
        direction: "cohort_sync",
        title: `${sched.name} → ${DESTINATION_LABELS[sched.destinationType]}`,
        format: sched.format,
        totalRows: canonical.length,
        actor: `Scheduler (${actor})`,
        piiMode: sched.piiPolicy === "masked" ? "masked" : "unmasked",
        justification: `Scheduled delivery to ${sched.destinationUri} (retention ${sched.retentionDays}d)`,
        watermarkTag: `${actor} · ${nowIso}`,
        sha256,
        fileName: `${sched.id}-${nowIso.slice(0, 10)}.${sched.format.toLowerCase()}`,
        inlinePayload: payload,
        inlineMime: sched.format === "JSONL" ? "application/x-ndjson" : "text/csv;charset=utf-8;",
        destinationTarget: sched.destinationUri,
        immediateReady: true,
      });

      recordAudit({
        action: "Executed scheduled trader cohort sync",
        entity: "cohort-sync",
        entityId: sched.id,
        module: "analytics",
        severity: sched.piiPolicy === "unmasked_encrypted" ? "warning" : "info",
        summary: `Synced ${canonical.length} live trader(s) from "${sched.segmentLabel}" to ${sched.destinationUri} (SHA-256 ${sha256.slice(0, 12)}…)`,
      });

      toast({
        title: "Cohort sync delivered & queued",
        description: `${canonical.length} live trader(s) pushed to ${DESTINATION_LABELS[sched.destinationType]} (SHA-256 ${sha256.slice(0, 10)}…).`,
      });
    } finally {
      setRunningId(null);
    }
  };

  const activeCount = cohortSyncs.filter((s) => s.enabled).length;
  const retryingCount = cohortSyncs.filter((s) => s.retryCount > 0).length;
  const totalLiveRows = cohortSyncs.reduce(
    (sum, s) => sum + selectTradersForSegment(s.segmentKey).length,
    0,
  );

  return (
    <Page>
      <PageHeader
        title="Scheduled Trader Cohort Syncs & Automated Exports"
        description="Recurring encrypted deliveries of live Trader Directory cohorts (Canonical 28-field schema) to AWS S3, GCS, SFTP, BigQuery, and Snowflake with SHA-256 verification and webhook alerts."
        icon={CloudUpload}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("data-jobs")}>
              <Layers className="mr-1.5 h-4 w-4" /> Data Jobs Queue
            </Button>
            <Button size="sm" onClick={openNewDrawer}>
              <Plus className="mr-1.5 h-4 w-4" /> New Cohort Sync
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Active Sync Pipelines" value={String(activeCount)} tone="positive" />
          <MetricCard label="Live Matched Traders" value={totalLiveRows.toLocaleString()} />
          <MetricCard label="Warehouse Connectors" value="5 Active" />
          <MetricCard
            label="Retrying / Alerting"
            value={String(retryingCount)}
            tone={retryingCount > 0 ? "warning" : "default"}
          />
        </div>

        <div className="space-y-3">
          {cohortSyncs.map((sched) => {
            const liveCohortCount = selectTradersForSegment(sched.segmentKey).length;
            return (
              <Card key={sched.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="text-[10px]">
                          {DESTINATION_LABELS[sched.destinationType]}
                        </Badge>
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          {sched.format} · 28 Fields
                        </Badge>
                        <StatusBadge
                          tone={
                            !sched.enabled
                              ? "muted"
                              : sched.lastRunStatus.startsWith("Delivered")
                              ? "success"
                              : sched.lastRunStatus.startsWith("Retrying")
                              ? "warning"
                              : "info"
                          }
                        >
                          {sched.enabled ? sched.lastRunStatus : "Paused"}
                        </StatusBadge>
                        <Badge
                          variant={sched.piiPolicy === "masked" ? "secondary" : "destructive"}
                          className="text-[10px]"
                        >
                          {sched.piiPolicy === "masked" ? "Masked PII" : "Unmasked (PGP/AES-256)"}
                        </Badge>
                      </div>
                      <CardTitle className="text-base">{sched.name}</CardTitle>
                      <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span>
                          Cohort: <strong className="text-foreground">{sched.segmentLabel}</strong> ({liveCohortCount} live)
                        </span>
                        <span className="font-mono">{sched.destinationUri}</span>
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Switch
                        aria-label={`Toggle ${sched.name}`}
                        checked={sched.enabled}
                        onCheckedChange={(checked) => {
                          upsertCohortSync({ ...sched, enabled: checked });
                          recordAudit({
                            action: checked ? "Enabled cohort sync" : "Paused cohort sync",
                            entity: "cohort-sync",
                            entityId: sched.id,
                            module: "analytics",
                            severity: "info",
                            summary: `${checked ? "Enabled" : "Paused"} ${sched.name}`,
                          });
                        }}
                      />
                      <Button
                        size="sm"
                        variant="default"
                        disabled={runningId === sched.id}
                        onClick={() => void handleRunNow(sched)}
                      >
                        {runningId === sched.id ? (
                          <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Run Now
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openEditDrawer(sched)}>
                        Configure
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          deleteCohortSync(sched.id);
                          toast({ title: "Cohort sync removed", description: sched.name });
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {sched.cadence}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                        Last SHA-256: <code className="font-mono">{sched.lastSha256.slice(0, 14)}…</code>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Lock className="h-3.5 w-3.5" /> Auto-purge: {sched.retentionDays}d
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Bell className="h-3.5 w-3.5" /> Alert webhook: {sched.failureWebhookUrl || "None"}
                      </span>
                    </div>
                    <span>
                      Last run: <strong>{sched.lastRunAt}</strong> ({sched.lastRowCount.toLocaleString()} rows · retries: {sched.retryCount})
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </PageContent>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Database className="h-5 w-5 text-emerald-700" />
              {editingId ? "Configure Cohort Sync" : "New Scheduled Cohort Sync"}
            </SheetTitle>
            <SheetDescription>
              Stream live Trader Directory cohorts (28-field canonical schema) to your warehouse or encrypted file drop.
            </SheetDescription>
          </SheetHeader>

          <div className="my-5 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Sync Pipeline Name</Label>
              <Input value={draftName} onChange={(e) => setDraftName(e.target.value)} className="h-9 text-xs" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Live Trader Cohort</Label>
                <Select
                  value={draftSegment}
                  onValueChange={(v) => setDraftSegment(v as CohortSyncSchedule["segmentKey"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(SEGMENT_LABELS) as CohortSyncSchedule["segmentKey"][]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {SEGMENT_LABELS[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Destination Connector</Label>
                <Select
                  value={draftDestType}
                  onValueChange={(v) => setDraftDestType(v as WarehouseDestinationType)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(DESTINATION_LABELS) as WarehouseDestinationType[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {DESTINATION_LABELS[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Destination URI / Table Target</Label>
              <Input
                value={draftUri}
                onChange={(e) => setDraftUri(e.target.value)}
                className="h-9 font-mono text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">File Format</Label>
                <Select
                  value={draftFormat}
                  onValueChange={(v) => setDraftFormat(v as CohortSyncSchedule["format"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="JSONL">JSONL (Warehouse Streaming)</SelectItem>
                    <SelectItem value="CSV">RFC 4180 CSV (Formula-Safe)</SelectItem>
                    <SelectItem value="XLSX">Multi-Sheet XLSX</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Delivery Cadence</Label>
                <Select
                  value={draftCadence}
                  onValueChange={(v) => setDraftCadence(v as CohortSyncSchedule["cadence"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Hourly">Hourly</SelectItem>
                    <SelectItem value="Daily (02:00 UTC)">Daily (02:00 UTC)</SelectItem>
                    <SelectItem value="Weekly (Mon 06:00 UTC)">Weekly (Mon 06:00 UTC)</SelectItem>
                    <SelectItem value="Monthly">Monthly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">PII Masking Policy</Label>
                <Select
                  value={draftPii}
                  onValueChange={(v) => setDraftPii(v as CohortSyncSchedule["piiPolicy"])}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="masked">Masked PII (Recommended)</SelectItem>
                    <SelectItem value="unmasked_encrypted">Unmasked (AES-256 / PGP)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Retention Auto-Purge (Days)</Label>
                <Input
                  type="number"
                  min={7}
                  max={365}
                  value={draftRetention}
                  onChange={(e) => setDraftRetention(Number(e.target.value) || 30)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Failure Alert Webhook URL</Label>
              <Input
                value={draftWebhook}
                onChange={(e) => setDraftWebhook(e.target.value)}
                className="h-9 font-mono text-xs"
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-xs font-medium">Attach Detached SHA-256 Verification Manifest</p>
                <p className="text-[11px] text-muted-foreground">
                  Writes a sidecar .sha256 digest for downstream ingestion verification
                </p>
              </div>
              <Switch checked={draftSha256} onCheckedChange={setDraftSha256} />
            </div>
          </div>

          <SheetFooter className="border-t pt-4">
            <Button variant="outline" size="sm" onClick={() => setDrawerOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveSchedule}>
              {editingId ? "Save Sync Configuration" : "Activate Cohort Sync"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </Page>
  );
}
