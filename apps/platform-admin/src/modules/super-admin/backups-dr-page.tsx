"use client";

/**
 * Backup & Disaster Recovery — Terra Operations Control Plane.
 * Wired to `backups-dr-store.ts` + `backup-policies-store.ts`.
 * Live bindings for `lastWalAt`, `lastFullAt`, `lastVerify`, RPO & RTO compliance.
 * Includes On-Demand Snapshot modal, cleaned-up drill interval with overlap guard,
 * ISO PITR timestamp validation, single-audit store mutations, two-operator
 * production PITR SensitiveActionDialog (`confirmPhrase="RESTORE"`),
 * cross-region policy readiness card, DataTable for artifacts & history, and CSV export.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Globe,
  HardDrive,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  useBackupsDr,
  createBackupSnapshot,
  verifyBackup,
  startDrill,
  restorePITR,
  type BackupArtifact,
  type BackupEvent,
} from "@/lib/platform/backups-dr-store";
import { useBackupPolicies } from "@/lib/platform/backup-policies-store";
import { cn } from "@/lib/utils";

function formatAge(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const diffMins = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.floor(diffHours / 24)}d ago`;
}

function formatFullISO(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ageHours(iso?: string): number {
  if (!iso) return Infinity;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return Infinity;
  return Math.max(0, (Date.now() - ms) / 3_600_000);
}

function ageDays(iso?: string): number {
  const h = ageHours(iso);
  return Number.isFinite(h) ? Math.floor(h / 24) : Infinity;
}

export function BackupsDrPage() {
  const { user, navigate } = usePlatform();
  const backup = useBackupsDr();
  const policies = useBackupPolicies();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const actor = user?.name ?? "Console operator";

  // Drill progress state with ref-based cleanup & overlap guard
  const [drillRunning, setDrillRunning] = useState(false);
  const [drillProgress, setDrillProgress] = useState(0);
  const drillIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (drillIntervalRef.current) {
        clearInterval(drillIntervalRef.current);
        drillIntervalRef.current = null;
      }
    };
  }, []);

  // On-demand snapshot dialog
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [snapType, setSnapType] = useState<"full" | "wal">("full");
  const [snapRegion, setSnapRegion] = useState("us-east-1 / eu-west-1");
  const [snapEncryption, setSnapEncryption] = useState("KMS-CMK");
  const [snapLabel, setSnapLabel] = useState("");

  // PITR dialog
  const [pitrArtifact, setPitrArtifact] = useState<BackupArtifact | null>(null);
  const [pitrTimestamp, setPitrTimestamp] = useState(() => new Date().toISOString().slice(0, 16) + ":00Z");
  const [pitrEnvironment, setPitrEnvironment] = useState<"isolated-staging" | "production-cutover">("isolated-staging");
  const [pitrReason, setPitrReason] = useState("");
  const [prodPitrPending, setProdPitrPending] = useState<{
    artifact: BackupArtifact;
    timestamp: string;
    reason: string;
  } | null>(null);

  // Drill dialog
  const [drillOpen, setDrillOpen] = useState(false);
  const [drillSnapshotId, setDrillSnapshotId] = useState<string>("");
  const [drillRegion, setDrillRegion] = useState("eu-west-1");
  const [drillCheckSchema, setDrillCheckSchema] = useState(true);
  const [drillCheckServices, setDrillCheckServices] = useState(true);

  const walAgeHrs = ageHours(backup.lastWalAt);
  const rpoCompliant = Number.isFinite(walAgeHrs) && walAgeHrs <= backup.rpoTargetHours;
  const rtoMeasured = backup.lastDrillRtoMinutes;
  const rtoCompliant = rtoMeasured !== undefined && rtoMeasured <= backup.rtoTargetMinutes;
  const drillAgeDays = ageDays(backup.lastDrill);
  const drillOverdue = !backup.lastDrill || drillAgeDays > 7;
  const verifiedArtifacts = backup.artifacts.filter((a) => a.status === "verified").length;
  const crossRegionPolicies = useMemo(
    () => policies.filter((p) => p.crossRegion && p.status === "active").length,
    [policies],
  );
  const activePoliciesCount = useMemo(
    () => policies.filter((p) => p.status === "active").length,
    [policies],
  );

  const handleVerify = (artifactId?: string) => {
    const result = verifyBackup(actor, artifactId);
    toast({ title: result.title, description: result.description });
  };

  const handleConfirmSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createBackupSnapshot(
      {
        type: snapType,
        region: snapRegion,
        encryption: snapEncryption,
        label: snapLabel.trim() || `On-demand ${snapType.toUpperCase()} snapshot`,
      },
      actor,
    );
    toast({
      title: `Snapshot ${created.id} captured`,
      description: `${created.type.toUpperCase()} · ${created.sizeGb} GB in ${created.region}. Run integrity check to verify.`,
    });
    setSnapLabel("");
    setSnapshotOpen(false);
  };

  const openPitrDialog = (artifact: BackupArtifact) => {
    setPitrArtifact(artifact);
    setPitrTimestamp(new Date(Date.now() - 60_000).toISOString().slice(0, 16) + ":00Z");
    setPitrEnvironment("isolated-staging");
    setPitrReason("");
  };

  const handleConfirmPitr = () => {
    if (!pitrArtifact) return;
    const parsedTs = Date.parse(pitrTimestamp.trim());
    if (!Number.isFinite(parsedTs)) {
      toast({
        title: "Invalid recovery timestamp",
        description: "Enter a valid ISO-8601 UTC timestamp (e.g. 2026-12-25T12:00:00Z).",
        variant: "destructive",
      });
      return;
    }
    if (parsedTs > Date.now() + 60_000) {
      toast({
        title: "Timestamp cannot be in the future",
        description: "Choose a checkpoint at or before the current UTC time.",
        variant: "destructive",
      });
      return;
    }

    if (pitrEnvironment === "production-cutover") {
      // Close PITR modal before opening SensitiveActionDialog (no nested dialogs)
      const pending = {
        artifact: pitrArtifact,
        timestamp: new Date(parsedTs).toISOString(),
        reason: pitrReason.trim() || "Production PITR cutover",
      };
      setPitrArtifact(null);
      setProdPitrPending(pending);
      return;
    }

    if (pitrReason.trim().length < 5) {
      toast({
        title: "Audit reason required",
        description: "Enter at least 5 characters explaining why this PITR restore is being initiated.",
        variant: "destructive",
      });
      return;
    }

    const result = restorePITR(pitrArtifact.id, actor, {
      timestamp: new Date(parsedTs).toISOString(),
      environment: "isolated-staging",
      reason: pitrReason.trim(),
    });
    toast({ title: result.title, description: result.description });
    setPitrArtifact(null);
  };

  const openDrillDialog = () => {
    if (drillRunning) return;
    setDrillSnapshotId(backup.artifacts[0]?.id ?? "");
    setDrillOpen(true);
  };

  const handleConfirmDrill = () => {
    if (drillRunning) return;
    const checks = [
      drillCheckSchema ? "schema-checksum" : null,
      drillCheckServices ? "service-health" : null,
    ].filter(Boolean) as string[];
    const snapshot = drillSnapshotId || backup.artifacts[0]?.id;

    setDrillOpen(false);
    setDrillRunning(true);
    setDrillProgress(25);

    if (drillIntervalRef.current) clearInterval(drillIntervalRef.current);
    drillIntervalRef.current = setInterval(() => {
      setDrillProgress((prev) => {
        const next = prev + 25;
        if (next >= 100) {
          if (drillIntervalRef.current) {
            clearInterval(drillIntervalRef.current);
            drillIntervalRef.current = null;
          }
          setDrillRunning(false);
          const result = startDrill(actor, { snapshotId: snapshot, region: drillRegion, checks });
          toast({ title: result.title, description: result.description });
          return 100;
        }
        return next;
      });
    }, 650);
  };

  const handleExportCsv = () => {
    const filename = `backups-dr-artifacts-${new Date().toISOString().slice(0, 10)}.csv`;
    recordAudit({
      actor,
      action: "backups.export_csv",
      target: "backups-dr",
      severity: "info",
      detail: `Exported ${backup.artifacts.length} backup artifacts to ${filename}.`,
    });
    exportToCsv(
      backup.artifacts,
      [
        { key: "id", header: "Artifact ID", value: (a) => a.id },
        { key: "type", header: "Type", value: (a) => a.type.toUpperCase() },
        { key: "region", header: "Region", value: (a) => a.region },
        { key: "sizeGb", header: "Size (GB)", value: (a) => a.sizeGb },
        { key: "encryption", header: "Encryption", value: (a) => a.encryption },
        { key: "checksum", header: "Checksum", value: (a) => a.checksum },
        { key: "retentionDays", header: "Retention (d)", value: (a) => a.retentionDays },
        { key: "status", header: "Status", value: (a) => a.status },
        { key: "createdAt", header: "Created At", value: (a) => a.createdAt },
        { key: "verifiedAt", header: "Verified At", value: (a) => a.verifiedAt ?? "—" },
      ],
      filename,
    );
  };

  const artifactColumns: Column<BackupArtifact>[] = [
    {
      key: "id",
      header: "Snapshot Artifact",
      sortValue: (a) => a.id,
      cell: (a) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-foreground">{a.id}</span>
            <Badge variant="outline" className="text-[10px] uppercase">
              {a.type}
            </Badge>
          </div>
          <p className="font-mono text-[10px] text-muted-foreground">{a.checksum}</p>
        </div>
      ),
    },
    {
      key: "region",
      header: "Region & Encryption",
      sortValue: (a) => a.region,
      cell: (a) => (
        <div className="text-xs">
          <div className="text-foreground">{a.region}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{a.encryption}</div>
        </div>
      ),
    },
    {
      key: "sizeGb",
      header: "Size",
      numeric: true,
      sortValue: (a) => a.sizeGb,
      cell: (a) => <span className="font-mono text-xs tabular-nums">{a.sizeGb.toFixed(1)} GB</span>,
    },
    {
      key: "createdAt",
      header: "Captured",
      sortValue: (a) => a.createdAt,
      cell: (a) => (
        <div className="text-xs tabular-nums">
          <div className="text-foreground">{formatAge(a.createdAt)}</div>
          <div className="text-[10px] text-muted-foreground">{formatFullISO(a.createdAt)}</div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Integrity",
      sortValue: (a) => a.status,
      cell: (a) => (
        <StatusBadge
          tone={a.status === "verified" ? "success" : a.status === "pending_verify" ? "warning" : "danger"}
        >
          {a.status === "verified" ? "Verified" : a.status === "pending_verify" ? "Pending Verify" : "Expired"}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (a) => (
        <div className="flex items-center justify-end gap-1.5">
          {canManage && a.status !== "verified" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              onClick={() => handleVerify(a.id)}
            >
              Verify
            </Button>
          ) : null}
          {canManage ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px] whitespace-nowrap"
              onClick={() => openPitrDialog(a)}
            >
              Restore PITR
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const eventColumns: Column<BackupEvent>[] = [
    {
      key: "startedAt",
      header: "Timestamp",
      sortValue: (e) => e.startedAt,
      cell: (e) => (
        <span className="font-mono text-xs tabular-nums text-foreground">
          {formatFullISO(e.startedAt)}
        </span>
      ),
    },
    {
      key: "type",
      header: "Event",
      sortValue: (e) => e.type,
      cell: (e) => (
        <Badge variant="outline" className="text-[10px] capitalize">
          {e.type}
        </Badge>
      ),
    },
    {
      key: "target",
      header: "Target / Region",
      sortValue: (e) => e.target ?? "",
      cell: (e) => (
        <div className="text-xs">
          <div className="font-mono text-foreground">{e.target ?? "—"}</div>
          {e.region || e.environment ? (
            <div className="text-[10px] text-muted-foreground">{e.region ?? e.environment}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: "detail",
      header: "Detail",
      sortValue: (e) => e.detail ?? "",
      cell: (e) => <span className="text-xs text-muted-foreground">{e.detail ?? "—"}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (e) => e.status,
      cell: (e) => (
        <StatusBadge tone={e.status === "completed" ? "success" : e.status === "failed" ? "danger" : "info"}>
          {e.status}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "RTO",
      className: "text-end",
      cell: (e) => (
        <span className="font-mono text-xs tabular-nums text-foreground">
          {e.rtoMinutes !== undefined ? `${e.rtoMinutes}m` : "—"}
        </span>
      ),
    },
  ];

  const drillSteps = [
    { label: "Provision isolated enclave", threshold: 25 },
    { label: "Replay latest WAL stream", threshold: 50 },
    { label: "Verify service & rule health", threshold: 75 },
    { label: "Validate SHA-256 ledger consistency", threshold: 100 },
  ];

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  !rpoCompliant
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : drillOverdue
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    !rpoCompliant
                      ? "bg-rose-600 dark:bg-rose-400"
                      : drillOverdue
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {!rpoCompliant
                  ? `RPO breach (${Math.round(walAgeHrs)}h > ${backup.rpoTargetHours}h)`
                  : drillOverdue
                    ? "Restore drill overdue"
                    : "RPO & RTO within target"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Backups &amp; Disaster Recovery
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Continuous WAL archiving, snapshot integrity verification, cross-region failover drills, and two-operator PITR cutover.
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
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("backup-policies")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Globe className="h-3.5 w-3.5" /> Policies
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
            {canManage ? (
              <Button
                size="sm"
                onClick={() => setSnapshotOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5" /> Trigger Snapshot
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Backup and DR metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Last WAL Archive</span>
              <HardDrive className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {formatAge(backup.lastWalAt)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                Full: {formatAge(backup.lastFullAt)} · Verified: {backup.lastVerify ? formatAge(backup.lastVerify) : "Never"}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">RPO Compliance</span>
              <Clock
                className={cn(
                  "h-4 w-4 shrink-0",
                  rpoCompliant ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
                )}
              />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {rpoCompliant ? "Within SLA" : "Breached"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                Age {Number.isFinite(walAgeHrs) ? `${walAgeHrs.toFixed(1)}h` : "—"} / target {backup.rpoTargetHours}h
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">RTO Measured</span>
              <ShieldCheck
                className={cn(
                  "h-4 w-4 shrink-0",
                  rtoCompliant ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400",
                )}
              />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {rtoMeasured !== undefined ? `${rtoMeasured}m` : "—"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                Target {backup.rtoTargetMinutes}m · Drill {backup.lastDrill ? formatAge(backup.lastDrill) : "Not run"}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Snapshot Integrity</span>
              <Database className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {verifiedArtifacts}/{backup.artifacts.length}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {backup.lastVerify ? `Last check ${formatAge(backup.lastVerify)}` : "Integrity unverified"}
              </p>
            </div>
          </div>
        </section>

        {/* ══ Cross-Region Readiness & Quick Actions ══ */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="border-border/80 lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Operational Readiness &amp; Verification</CardTitle>
              <CardDescription>
                Live DR posture derived from WAL timestamps, checksum audits, and drill completions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 p-2.5">
                <div>
                  <p className="font-medium text-foreground">WAL &amp; Integrity Checksum</p>
                  <p className="text-muted-foreground">
                    {backup.lastVerify
                      ? `Last verified ${formatFullISO(backup.lastVerify)}`
                      : "No integrity verification recorded yet."}
                  </p>
                </div>
                <StatusBadge tone={backup.lastVerify ? "success" : "warning"}>
                  {backup.lastVerify ? "Verified" : "Unverified"}
                </StatusBadge>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 p-2.5">
                <div>
                  <p className="font-medium text-foreground">Cross-Region Policy Coverage</p>
                  <p className="text-muted-foreground">
                    {crossRegionPolicies} of {activePoliciesCount} active policies replicate across regions.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2.5 text-[11px]"
                  onClick={() => navigate("backup-policies")}
                >
                  Manage Policies <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 p-2.5">
                <div>
                  <p className="font-medium text-foreground">Restore Drill Cadence (7d target)</p>
                  <p className="text-muted-foreground">
                    {backup.lastDrill
                      ? `Last drill ${formatAge(backup.lastDrill)} (${backup.drillStatus ?? "unknown"})`
                      : "No isolated failover drill recorded yet."}
                  </p>
                </div>
                <StatusBadge tone={!drillOverdue && backup.drillStatus === "passed" ? "success" : "warning"}>
                  {drillOverdue ? "Overdue" : backup.drillStatus === "passed" ? "Passed" : "Pending"}
                </StatusBadge>
              </div>
              {canManage ? (
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" variant="default" onClick={() => handleVerify()}>
                    <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Verify Latest Backup
                  </Button>
                  <Button size="sm" variant="outline" disabled={drillRunning} onClick={openDrillDialog}>
                    <ShieldCheck className="me-1.5 h-3.5 w-3.5" />
                    {drillRunning ? `Drill Running (${drillProgress}%)` : "Start Restore Drill"}
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Failover Drill Stepper</CardTitle>
              <CardDescription>
                {drillRunning
                  ? `Isolated enclave replay in progress (${drillProgress}%)`
                  : drillProgress === 100
                    ? "Latest drill completed successfully."
                    : "Idle — launch a drill to verify recovery."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {drillSteps.map((s) => {
                const done = drillProgress >= s.threshold;
                const active = drillRunning && !done && drillProgress >= s.threshold - 25;
                return (
                  <div
                    key={s.label}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/80 p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          "h-2 w-2 shrink-0 rounded-full",
                          done
                            ? "bg-emerald-500"
                            : active
                              ? "animate-pulse bg-sky-500"
                              : "bg-muted-foreground/40",
                        )}
                      />
                      <span className="truncate font-medium text-foreground">{s.label}</span>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        "shrink-0 text-[10px]",
                        done
                          ? "border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
                          : active
                            ? "border-sky-500/30 text-sky-700 dark:text-sky-400"
                            : "text-muted-foreground",
                      )}
                    >
                      {done ? "Completed" : active ? "Running" : "Idle"}
                    </Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>

        {/* ══ Dynamic Drill Overdue Notice ══ */}
        {drillOverdue ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.06] p-3.5 text-xs">
            <p className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Restore drill overdue
            </p>
            <p className="mt-1 text-muted-foreground">
              {backup.lastDrill
                ? `The last isolated failover drill ran ${drillAgeDays} days ago (recommended cadence: every 7 days).`
                : "No isolated failover drill has been executed yet. Launch a drill to validate recovery integrity."}
            </p>
          </div>
        ) : null}

        {/* ══ Backup Artifacts DataTable ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Backup Artifacts</CardTitle>
            <CardDescription>
              WAL and full database snapshots stored with immutable SHA-256 checksums.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={artifactColumns}
              data={backup.artifacts}
              rowKey={(a) => a.id}
              searchPlaceholder="Search artifact ID, region, checksum, or encryption…"
              searchableText={(a) => `${a.id} ${a.type} ${a.region} ${a.encryption} ${a.checksum} ${a.status}`}
              pageSize={8}
            />
          </CardContent>
        </Card>

        {/* ══ Drill & Restore History DataTable ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Drill, Verification &amp; Restore History</CardTitle>
            <CardDescription>
              Chronological audit log of integrity checks, snapshots, drills, and PITR operations.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={eventColumns}
              data={backup.events}
              rowKey={(e) => e.id}
              searchPlaceholder="Search events, targets, or details…"
              searchableText={(e) => `${e.type} ${e.target ?? ""} ${e.region ?? ""} ${e.detail ?? ""} ${e.status}`}
              pageSize={8}
              emptyTitle="No DR events recorded yet"
              emptyDescription="Verify a backup, trigger a snapshot, or launch an isolated restore drill."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* ══ Trigger On-Demand Snapshot Modal ══ */}
      <Dialog open={snapshotOpen} onOpenChange={setSnapshotOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleConfirmSnapshot} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Trigger On-Demand Snapshot</DialogTitle>
              <DialogDescription>
                Capture an immediate encrypted snapshot outside the scheduled backup policy cadence.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Snapshot Type</Label>
                <Select value={snapType} onValueChange={(v) => setSnapType(v as "full" | "wal")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="full">Full Snapshot</SelectItem>
                    <SelectItem value="wal">WAL Archive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Encryption</Label>
                <Select value={snapEncryption} onValueChange={setSnapEncryption}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="KMS-CMK">KMS-CMK</SelectItem>
                    <SelectItem value="AES-256-GCM">AES-256-GCM</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Target Region</Label>
              <Select value={snapRegion} onValueChange={setSnapRegion}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="us-east-1 / eu-west-1">us-east-1 / eu-west-1 (Cross-Region)</SelectItem>
                  <SelectItem value="us-east-1">us-east-1 (Primary)</SelectItem>
                  <SelectItem value="eu-west-1">eu-west-1 (EU Standby)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="snap-label" className="text-xs">Label (optional)</Label>
              <Input
                id="snap-label"
                value={snapLabel}
                onChange={(e) => setSnapLabel(e.target.value)}
                placeholder="e.g. Pre-migration checkpoint"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSnapshotOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                <Camera className="me-1.5 h-3.5 w-3.5" /> Capture Snapshot
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ══ PITR Dialog ══ */}
      <Dialog open={pitrArtifact !== null} onOpenChange={(open) => !open && setPitrArtifact(null)}>
        <DialogContent className="sm:max-w-lg">
          {pitrArtifact ? (
            <>
              <DialogHeader>
                <DialogTitle>Point-in-Time Recovery (PITR)</DialogTitle>
                <DialogDescription>
                  Specify a valid UTC ISO timestamp and target environment for snapshot replay.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1 rounded-lg border border-border/80 bg-muted/30 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-foreground">{pitrArtifact.id}</span>
                    <Badge variant="outline" className="text-[10px] uppercase">
                      {pitrArtifact.type} · {pitrArtifact.sizeGb} GB
                    </Badge>
                  </div>
                  <p className="font-mono text-muted-foreground">{pitrArtifact.checksum}</p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pitr-ts" className="text-xs">Target UTC ISO Timestamp</Label>
                  <Input
                    id="pitr-ts"
                    value={pitrTimestamp}
                    onChange={(e) => setPitrTimestamp(e.target.value)}
                    placeholder="2026-12-25T12:00:00Z"
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Target Environment</Label>
                  <Select
                    value={pitrEnvironment}
                    onValueChange={(v) => setPitrEnvironment(v as "isolated-staging" | "production-cutover")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="isolated-staging">Isolated Staging Sandbox (Recommended)</SelectItem>
                      <SelectItem value="production-cutover">Production Cutover (2FA + Two-Operator)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {pitrEnvironment === "production-cutover" ? (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                    Next step opens the two-operator 2FA confirmation where you will enter the mandatory audit justification and type RESTORE.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="pitr-reason" className="text-xs">Audit Reason (min 5 chars)</Label>
                    <Textarea
                      id="pitr-reason"
                      rows={3}
                      value={pitrReason}
                      onChange={(e) => setPitrReason(e.target.value)}
                      placeholder="Incident ID or verification justification…"
                    />
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPitrArtifact(null)}>
                  Cancel
                </Button>
                <Button
                  variant={pitrEnvironment === "production-cutover" ? "destructive" : "default"}
                  onClick={handleConfirmPitr}
                >
                  {pitrEnvironment === "production-cutover" ? "Continue to 2FA Approval" : "Restore to Staging"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* ══ Configure DR Drill Dialog ══ */}
      <Dialog open={drillOpen} onOpenChange={setDrillOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Configure Isolated Failover Drill</DialogTitle>
            <DialogDescription>
              Runs inside a sandboxed verification enclave with zero impact on live production clusters.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Source Snapshot</Label>
              <Select value={drillSnapshotId} onValueChange={setDrillSnapshotId}>
                <SelectTrigger className="font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {backup.artifacts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.id} ({a.type.toUpperCase()} · {a.sizeGb} GB)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Failover Region</Label>
              <Select value={drillRegion} onValueChange={setDrillRegion}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="eu-west-1">eu-west-1 (Primary EU Failover)</SelectItem>
                  <SelectItem value="us-east-1">us-east-1 (US East Failover)</SelectItem>
                  <SelectItem value="eu-central-1">eu-central-1 (Frankfurt Cold Standby)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 rounded-lg border border-border/80 p-3 text-xs">
              <p className="font-medium text-foreground">Verification Checks</p>
              <label className="flex cursor-pointer items-center gap-2">
                <Checkbox
                  checked={drillCheckSchema}
                  onCheckedChange={(v) => setDrillCheckSchema(v === true)}
                />
                <span>Validate ledger &amp; schema SHA-256 checksums</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <Checkbox
                  checked={drillCheckServices}
                  onCheckedChange={(v) => setDrillCheckServices(v === true)}
                />
                <span>Probe risk engine, billing worker, and auth health</span>
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDrillOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmDrill}>
              <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Launch Drill
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══ Two-Operator Production PITR Cutover SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={prodPitrPending !== null}
        onOpenChange={(open) => !open && setProdPitrPending(null)}
        actionKey="platform.pitr_restore"
        title={`Production PITR Cutover — ${prodPitrPending?.artifact.id ?? ""}`}
        consequence="Replaying a snapshot to production pauses live order-routing writers and restores cluster state across all tenants."
        blastRadius={[
          `Artifact: ${prodPitrPending?.artifact.id ?? "—"}`,
          `Target timestamp: ${prodPitrPending?.timestamp ?? "—"}`,
          "Requires 2FA step-up and second-operator approval",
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
        requireReason
        twoOperator
        onExecute={() => setProdPitrPending(null)}
        onApprovalInitiated={(req) => {
          setProdPitrPending(null);
          toast({
            title: "Production PITR approval requested",
            description: `${req.actionLabel} — awaiting second operator sign-off.`,
          });
        }}
      />
    </Page>
  );
}
