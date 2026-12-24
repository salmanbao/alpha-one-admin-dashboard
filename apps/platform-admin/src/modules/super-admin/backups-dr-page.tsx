"use client";

/**
 * Backup & Disaster Recovery — research item #24.
 *
 * Shows last WAL backup, last full backup, backup status, backup age,
 * RPO, restore test status, last restore drill, next scheduled drill,
 * and backup integrity.
 *
 * Actions: verify backup, start restore drill, view restore history.
 *
 * P0-4: backup status / drill actions persist under pfaas:platform-admin:backups-dr.
 * Acceptance test: action → reload → state + audit row + toast agree.
 */

import { useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@pfaas/ui";
import { Database, CheckCircle2, Clock, RefreshCw, ShieldCheck, AlertTriangle, HardDrive } from "lucide-react";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { useBackupsDr, verifyBackup, startDrill, restorePITR } from "@/lib/platform/backups-dr-store";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
import { PLATFORM_FACTS } from "@/lib/platform/operations-signals";

interface BackupArtifact {
  id: string;
  type: "WAL" | "Full";
  size: string;
  checksum: string;
  retention: string;
  location: string;
}

const BACKUP_ARTIFACTS: BackupArtifact[] = [
  { id: "WAL-2026-10-26-18h", type: "WAL", size: "2.1 GB", checksum: "sha256:a8f2…91c4", retention: "7d", location: "s3://pfaas-backups/wal/" },
  { id: "FULL-2026-10-24-36h", type: "Full", size: "14.7 GB", checksum: "sha256:3e7b…d20a", retention: "30d", location: "s3://pfaas-backups/full/" },
];

function formatISO(iso?: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
}

function formatFullISO(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

export function BackupsDrPage() {
  const { user } = usePlatform();
  const backup = useBackupsDr();
  const [drillProgress, setDrillProgress] = useState<number>(0);

  // Restore PITR dialog state
  const [pitrArtifact, setPitrArtifact] = useState<BackupArtifact | null>(null);
  const [pitrTimestamp, setPitrTimestamp] = useState<string>(() => new Date().toISOString().slice(0, 16) + "Z");
  const [pitrEnvironment, setPitrEnvironment] = useState<"isolated-staging" | "production-cutover">("isolated-staging");
  const [pitrReason, setPitrReason] = useState<string>("");
  const [prodPitrPending, setProdPitrPending] = useState<{
    artifact: BackupArtifact;
    timestamp: string;
    reason: string;
  } | null>(null);

  // Start restore drill dialog state
  const [drillDialogOpen, setDrillDialogOpen] = useState<boolean>(false);
  const [drillSnapshotId, setDrillSnapshotId] = useState<string>(BACKUP_ARTIFACTS[0].id);
  const [drillRegion, setDrillRegion] = useState<string>("ld4-london");
  const [drillCheckSchema, setDrillCheckSchema] = useState<boolean>(true);
  const [drillCheckServices, setDrillCheckServices] = useState<boolean>(true);

  const actor = user?.name ?? "Console operator";

  const handleVerify = () => {
    const result = verifyBackup(actor);
    toast({ title: result.title, description: result.description });
  };

  const openPitrDialog = (artifact: BackupArtifact) => {
    setPitrArtifact(artifact);
    setPitrTimestamp(new Date().toISOString().slice(0, 16) + "Z");
    setPitrEnvironment("isolated-staging");
    setPitrReason("");
  };

  const handleConfirmPitr = () => {
    if (!pitrArtifact) return;
    if (pitrReason.trim().length < 5) {
      toast({
        title: "Audit reason required",
        description: "Enter at least 5 characters explaining why this PITR restore is being initiated.",
        variant: "destructive",
      });
      return;
    }
    if (pitrEnvironment === "production-cutover") {
      setProdPitrPending({
        artifact: pitrArtifact,
        timestamp: pitrTimestamp,
        reason: pitrReason.trim(),
      });
      setPitrArtifact(null);
      return;
    }
    const result = restorePITR(pitrArtifact.id, actor);
    recordAudit({
      actor,
      action: "backups.restore_pitr_configured",
      target: pitrArtifact.id,
      severity: "warning",
      detail: `Target env: ${pitrEnvironment} · timestamp: ${pitrTimestamp} · reason: ${pitrReason.trim()}`,
    });
    toast({
      title: result.title,
      description: `${pitrArtifact.id} queued to Isolated Staging at ${pitrTimestamp}.`,
    });
    setPitrArtifact(null);
  };

  const handleConfirmDrill = () => {
    const result = startDrill(actor);
    recordAudit({
      actor,
      action: "backups.drill_configured",
      target: drillSnapshotId,
      severity: "info",
      detail: `Failover region: ${drillRegion} · checks: ${[drillCheckSchema && "schema-checksum", drillCheckServices && "service-health"].filter(Boolean).join(", ") || "basic"}`,
    });
    toast({
      title: result.title,
      description: `Running isolated DR drill from ${drillSnapshotId} in ${drillRegion}.`,
    });
    setDrillDialogOpen(false);
    setDrillProgress(0);
    const interval = setInterval(() => {
      setDrillProgress((p) => {
        if (p >= 100) {
          clearInterval(interval);
          return 100;
        }
        return p + 25;
      });
    }, 800);
  };

  const events = backup.events ?? [];

  const lastWAL = formatISO(backup.lastVerify);
  const lastFull = formatISO(backup.lastDrill);
  const lastDrill = formatISO(backup.lastDrill);

  return (
    <Page>
      <PageHeader
        title="Backups & Disaster Recovery"
        description="Backup status, RPO compliance, restore drill history, and backup integrity."
        icon={Database}
      />
      <PageContent>
        {/* KPI strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Last WAL Backup" value={lastWAL} icon={HardDrive} tone="positive" />
          <MetricCard label="Last Full Backup" value={lastFull} icon={Database} tone="positive" />
          <MetricCard label="RPO Target" value="24h" icon={Clock} tone="positive" />
          <MetricCard label="Last Restore Drill" value={lastDrill} icon={ShieldCheck} tone={backup.drillStatus === "passed" ? "positive" : "warning"} />
        </div>

        {/* Backup status card */}
        <Card>
          <CardHeader className="pb-2"><span className="text-sm font-medium">Backup status</span></CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-center gap-3 rounded-md border p-2">
              <div className="flex-1">
                <p className="text-sm font-medium">WAL backup</p>
                <p className="text-xs text-muted-foreground">Last verified {formatFullISO(backup.lastVerify)} · next check in 6h</p>
              </div>
              <StatusBadge tone={backup.lastVerify ? "success" : "warning"}>
                {backup.lastVerify ? "Verified" : "Not verified"}
              </StatusBadge>
            </div>
            <div className="flex items-center gap-3 rounded-md border p-2">
              <div className="flex-1">
                <p className="text-sm font-medium">Full backup</p>
                <p className="text-xs text-muted-foreground">Last drill {formatFullISO(backup.lastDrill)} · recommended every 7d</p>
              </div>
              <StatusBadge tone={backup.drillStatus === "passed" ? "success" : "warning"}>
                {backup.drillStatus || "Not run"}
              </StatusBadge>
            </div>
            <div className="flex items-center gap-3 rounded-md border p-2">
              <div className="flex-1">
                <p className="text-sm font-medium">Backup integrity</p>
                <p className="text-xs text-muted-foreground">Checksum verified · last check {formatFullISO(backup.lastVerify)}</p>
              </div>
              <StatusBadge tone="success">Verified</StatusBadge>
            </div>
            <div className="flex items-center gap-3 rounded-md border p-2">
              <div className="flex-1">
                <p className="text-sm font-medium">RPO compliance</p>
                <p className="text-xs text-muted-foreground">Max data loss window: {Math.floor((Date.now() - Date.parse(PLATFORM_FACTS.lastBackupAt)) / 3_600_000)}h (target: {PLATFORM_FACTS.rpoWindowHours}h)</p>
              </div>
              <StatusBadge tone={Math.floor((Date.now() - Date.parse(PLATFORM_FACTS.lastBackupAt)) / 3_600_000) <= PLATFORM_FACTS.rpoWindowHours ? "success" : "warning"}>Within target</StatusBadge>
            </div>
            <div className="flex items-center gap-3 rounded-md border p-2">
              <div className="flex-1">
                <p className="text-sm font-medium">Restore drill</p>
                <p className="text-xs text-muted-foreground">Last drill {formatFullISO(backup.lastDrill)} · recommended every 7d</p>
              </div>
              <StatusBadge tone={backup.drillStatus === "passed" ? "success" : "warning"}>
                {backup.drillStatus || "Overdue"}
              </StatusBadge>
            </div>
          </CardContent>
        </Card>

        {/* Restore history */}
        <Card>
          <CardHeader className="pb-2"><span className="text-sm font-medium">Restore drill history</span></CardHeader>
          <CardContent className="space-y-2">
            {events.length > 0 ? (
              events
                .filter((e) => e.type === "drill" || e.type === "verify" || e.type === "restore")
                .slice(0, 5)
                .map((e) => (
                  <div key={e.id} className="flex items-center gap-3 rounded-md border p-2 text-xs">
                    <CheckCircle2 className={`h-4 w-4 ${e.status === "completed" ? "text-emerald-500" : "text-rose-500"}`} />
                    <span className="font-medium tabular-nums">{formatFullISO(e.startedAt)}</span>
                    <Badge variant="outline" className="text-[10px] capitalize">{e.type}</Badge>
                    <span className="text-muted-foreground">{e.detail || "—"}</span>
                    <StatusBadge tone={e.status === "completed" ? "success" : "danger"}>{e.status}</StatusBadge>
                  </div>
                ))
            ) : (
              <div className="text-xs text-muted-foreground">No drill history yet.</div>
            )}
          </CardContent>
        </Card>

        {/* Backup artifacts */}
        <Card>
          <CardHeader className="pb-2"><span className="text-sm font-medium">Backup artifacts</span></CardHeader>
          <CardContent className="space-y-2">
            {BACKUP_ARTIFACTS.map((a) => (
              <div key={a.id} className="flex items-center gap-3 rounded-md border p-2 text-xs">
                <HardDrive className="h-4 w-4 text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{a.id}</p>
                  <p className="text-muted-foreground truncate">{a.type} · {a.size} · {a.checksum}</p>
                </div>
                <Badge variant="outline" className="text-[10px]">{a.retention}</Badge>
                <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => openPitrDialog(a)}>
                  Restore PITR
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Drill stepper (progress view when active) */}
        <Card>
          <CardHeader className="pb-2"><span className="text-sm font-medium">Restore drill progress</span></CardHeader>
          <CardContent className="space-y-2">
            {[
              { step: "Provision isolated env", status: drillProgress >= 25 ? "done" : "pending" as const },
              { step: "Restore latest WAL", status: drillProgress >= 50 ? "done" : "pending" as const },
              { step: "Verify service health", status: drillProgress >= 75 ? "done" : "pending" as const },
              { step: "Confirm data consistency", status: drillProgress >= 100 ? "done" : "pending" as const },
            ].map((s) => (
              <div key={s.step} className="flex items-center gap-3 rounded-md border p-2 text-xs">
                <div className={`h-2 w-2 rounded-full ${s.status === "done" ? "bg-emerald-500" : "bg-amber-400"}`} />
                <span className="font-medium">{s.step}</span>
                <Badge variant="outline" className={`text-[9px] ${s.status === "done" ? "text-emerald-600" : "text-amber-600"}`}>
                  {s.status === "done" ? "Completed" : "In progress"}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          <Button variant="default" onClick={handleVerify}>
            <RefreshCw className="me-1 h-4 w-4" /> Verify backup now
          </Button>
          <Button variant="outline" onClick={() => setDrillDialogOpen(true)}>
            <ShieldCheck className="me-1 h-4 w-4" /> Start restore drill
          </Button>
        </div>

        {/* RPO notice */}
        <div className="rounded-lg border border-amber-500/20 bg-amber-50/30 p-3 dark:bg-amber-950/10">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" />
            Restore drill overdue
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            The last restore drill was 14 days ago. The recommended cadence is every 7 days. Running a drill verifies that backups can be restored and that all services recover correctly. The drill runs in an isolated environment and does not affect production data.
          </p>
        </div>

        {/* Point-in-Time Recovery (PITR) Dialog */}
        <Dialog open={pitrArtifact !== null} onOpenChange={(open) => { if (!open) setPitrArtifact(null); }}>
          <DialogContent className="max-w-lg">
            {pitrArtifact && (
              <>
                <DialogHeader>
                  <DialogTitle>Point-in-Time Recovery (PITR)</DialogTitle>
                  <DialogDescription>
                    Configure recovery timestamp, target cluster, and mandatory audit justification before initiating restore.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="rounded-md border bg-muted/40 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">{pitrArtifact.id}</span>
                      <Badge variant="outline" className="text-[10px]">{pitrArtifact.type} · {pitrArtifact.size}</Badge>
                    </div>
                    <p className="font-mono text-muted-foreground">{pitrArtifact.checksum}</p>
                    <p className="text-muted-foreground">Source: {pitrArtifact.location}</p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="pitr-timestamp" className="text-xs">Target UTC recovery timestamp</Label>
                    <Input
                      id="pitr-timestamp"
                      value={pitrTimestamp}
                      onChange={(e) => setPitrTimestamp(e.target.value)}
                      placeholder="2026-10-26T18:00Z"
                      className="font-mono text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Target environment</Label>
                    <Select
                      value={pitrEnvironment}
                      onValueChange={(v) => setPitrEnvironment(v as "isolated-staging" | "production-cutover")}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="isolated-staging">Isolated Staging Sandbox (Recommended — zero prod impact)</SelectItem>
                        <SelectItem value="production-cutover">Production Cutover Cluster (Requires incident ticket)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {pitrEnvironment === "production-cutover" && (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                      Production cutover pauses live order-routing writers while WAL replay completes. Ensure incident approval is logged.
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="pitr-reason" className="text-xs">Audit justification (required)</Label>
                    <Textarea
                      id="pitr-reason"
                      rows={3}
                      value={pitrReason}
                      onChange={(e) => setPitrReason(e.target.value)}
                      placeholder="Incident ID or verification reason (min 5 characters)…"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setPitrArtifact(null)}>Cancel</Button>
                  <Button
                    variant={pitrEnvironment === "production-cutover" ? "destructive" : "default"}
                    onClick={handleConfirmPitr}
                    disabled={pitrReason.trim().length < 5}
                  >
                    Initiate PITR Restore
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* Configure Disaster Recovery Drill Dialog */}
        <Dialog open={drillDialogOpen} onOpenChange={setDrillDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Configure Disaster Recovery Drill</DialogTitle>
              <DialogDescription>
                Runs in an isolated verification enclave with zero impact on live tenants or broker bridges.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Source snapshot artifact</Label>
                <Select value={drillSnapshotId} onValueChange={setDrillSnapshotId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BACKUP_ARTIFACTS.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.id} ({a.type} · {a.size})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Isolated failover region</Label>
                <Select value={drillRegion} onValueChange={setDrillRegion}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ld4-london">LD4 London (Primary EU Failover)</SelectItem>
                    <SelectItem value="ny4-new-york">NY4 New York (US East Failover)</SelectItem>
                    <SelectItem value="eu-central-1">Frankfurt eu-central-1 (Cold Standby)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2 rounded-md border p-3 text-xs">
                <p className="font-medium text-foreground">Verification checks</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={drillCheckSchema}
                    onCheckedChange={(v) => setDrillCheckSchema(v === true)}
                  />
                  <span>Validate ledger &amp; schema SHA-256 checksums post-replay</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={drillCheckServices}
                    onCheckedChange={(v) => setDrillCheckServices(v === true)}
                  />
                  <span>Probe rule engine, billing worker, and tenant auth health</span>
                </label>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDrillDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleConfirmDrill}>
                <ShieldCheck className="me-1.5 h-4 w-4" /> Launch Isolated Drill
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <SensitiveActionDialog
          open={prodPitrPending !== null}
          onOpenChange={(open) => { if (!open) setProdPitrPending(null); }}
          actionKey="platform.pitr_restore"
          title={`Production PITR Cutover — ${prodPitrPending?.artifact.id ?? ""}`}
          consequence="Restoring a snapshot to the live production cluster pauses order-routing writers and replays WAL state across all tenants."
          blastRadius={[
            `Replays snapshot ${prodPitrPending?.artifact.id ?? ""} to ${prodPitrPending?.timestamp ?? ""}`,
            "Order-routing writers pause during cutover",
            "Requires 2FA step-up and second-operator approval (10-minute window)",
          ]}
          beforeState={{ environment: "production", activeState: "live" }}
          afterState={{
            environment: "production-cutover",
            artifactId: prodPitrPending?.artifact.id,
            targetTimestamp: prodPitrPending?.timestamp,
          }}
          approvalPayload={
            prodPitrPending
              ? {
                  artifactId: prodPitrPending.artifact.id,
                  timestamp: prodPitrPending.timestamp,
                  environment: "production-cutover",
                  reason: prodPitrPending.reason,
                }
              : undefined
          }
          confirmPhrase="RESTORE"
          twoOperator
          requireReason
          detail={`Production PITR cutover · reason: ${prodPitrPending?.reason ?? ""}`}
          onExecute={() => setProdPitrPending(null)}
          onApprovalInitiated={(request) => {
            setProdPitrPending(null);
            toast({
              title: "Production PITR approval requested",
              description: `${request.actionLabel} — awaiting second operator sign-off within 10 minutes.`,
            });
          }}
        />
      </PageContent>
    </Page>
  );
}