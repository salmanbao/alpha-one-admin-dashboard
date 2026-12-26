"use client";

/**
 * Backup Policies — Terra Operations Control Plane.
 * Wired to `backup-policies-store.ts` + live `useTenants()` (zero fake tenants).
 * Supports Create/Edit modal with validation, Clone, Pause/Resume toggle,
 * Delete Policy, Manual Snapshot synced to `backups-dr-store.ts` (single audit),
 * scope/status filters, compliance indicators, DataTable, and audited CSV export.
 * Pausing a Platform-scope policy or reducing retention below 30d requires
 * `SensitiveActionDialog`.
 */

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  Globe,
  HardDrive,
  Layers,
  Lock,
  MoreHorizontal,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  useBackupPolicies,
  savePolicy,
  togglePolicyStatus,
  deletePolicy,
  runPolicySnapshot,
  computeNextRunIso,
  type BackupPolicy,
} from "@/lib/platform/backup-policies-store";
import { cn } from "@/lib/utils";

function formatShortIso(iso?: string): string {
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

function getCompliance(pol: BackupPolicy): { label: string; ok: boolean } {
  if (pol.status === "paused") return { label: "Paused", ok: false };
  if (pol.status === "failed" || pol.status === "danger") return { label: "Failed", ok: false };
  if (pol.retentionDays < 30) return { label: "<30d Retention", ok: false };
  if (!pol.crossRegion) return { label: "Single-Region", ok: false };
  return { label: "Compliant", ok: true };
}

export function BackupPoliciesPage() {
  const { navigate, user } = usePlatform();
  const policies = useBackupPolicies();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const [scopeFilter, setScopeFilter] = useState<"all" | "platform" | "tenant">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused">("all");

  // Create / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<BackupPolicy | null>(null);
  const [formName, setFormName] = useState("");
  const [formScope, setFormScope] = useState("Platform");
  const [formFrequency, setFormFrequency] = useState("Daily 02:00 UTC");
  const [formRetention, setFormRetention] = useState("30");
  const [formVersions, setFormVersions] = useState("12");
  const [formEncryption, setFormEncryption] = useState("KMS-CMK");
  const [formCrossRegion, setFormCrossRegion] = useState(true);

  // Manual snapshot confirm dialog
  const [manualTarget, setManualTarget] = useState<BackupPolicy | null>(null);

  // SensitiveActionDialog targets (never nested)
  const [pendingPausePlatform, setPendingPausePlatform] = useState<BackupPolicy | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BackupPolicy | null>(null);
  const [pendingLowRetentionSave, setPendingLowRetentionSave] = useState<{
    policy: BackupPolicy;
    prevRetention: number;
  } | null>(null);

  const filteredPolicies = useMemo(() => {
    return policies.filter((p) => {
      if (scopeFilter === "platform" && p.scope !== "Platform") return false;
      if (scopeFilter === "tenant" && !p.scope.startsWith("Tenant")) return false;
      if (statusFilter === "active" && p.status !== "active") return false;
      if (statusFilter === "paused" && p.status !== "paused") return false;
      return true;
    });
  }, [policies, scopeFilter, statusFilter]);

  const stats = useMemo(() => {
    const total = policies.length;
    const active = policies.filter((p) => p.status === "active").length;
    const totalSize = policies.reduce((s, p) => s + p.sizeGB, 0);
    const crossRegionCount = policies.filter((p) => p.crossRegion).length;
    const compliantCount = policies.filter((p) => getCompliance(p).ok).length;
    const tenantOverrides = policies.filter((p) => p.scope.startsWith("Tenant")).length;
    return { total, active, totalSize, crossRegionCount, compliantCount, tenantOverrides };
  }, [policies]);

  const openCreateModal = () => {
    setEditingPolicy(null);
    setFormName("");
    setFormScope("Platform");
    setFormFrequency("Daily 02:00 UTC");
    setFormRetention("30");
    setFormVersions("12");
    setFormEncryption("KMS-CMK");
    setFormCrossRegion(true);
    setEditorOpen(true);
  };

  const openEditModal = (pol: BackupPolicy) => {
    setEditingPolicy(pol);
    setFormName(pol.name);
    setFormScope(pol.scope);
    setFormFrequency(pol.frequency);
    setFormRetention(String(pol.retentionDays));
    setFormVersions(String(pol.keepVersions));
    setFormEncryption(pol.encryption);
    setFormCrossRegion(pol.crossRegion);
    setEditorOpen(true);
  };

  const handleClonePolicy = (pol: BackupPolicy) => {
    const cloned: BackupPolicy = {
      ...pol,
      id: `pol-${Date.now().toString(36)}`,
      name: `${pol.name} (Copy)`,
      lastRun: new Date().toISOString(),
      nextRun: computeNextRunIso(pol.frequency),
      status: "paused",
      sizeGB: 0,
    };
    savePolicy(cloned, user.name);
    toast({
      title: "Policy cloned",
      description: `Created paused copy "${cloned.name}". Edit schedule before activating.`,
    });
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const name = formName.trim();
    const frequency = formFrequency.trim();
    const retentionDays = Number(formRetention);
    const keepVersions = Number(formVersions);

    if (!name || !frequency) {
      toast({
        title: "Missing required fields",
        description: "Provide both a policy name and a schedule/frequency expression.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(retentionDays) || retentionDays < 1) {
      toast({
        title: "Invalid retention window",
        description: "Retention must be at least 1 day.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(keepVersions) || keepVersions < 1) {
      toast({
        title: "Invalid version count",
        description: "Versions to keep must be at least 1.",
        variant: "destructive",
      });
      return;
    }

    const nextPolicy: BackupPolicy = editingPolicy
      ? {
          ...editingPolicy,
          name,
          scope: formScope,
          frequency,
          retentionDays: Math.floor(retentionDays),
          keepVersions: Math.floor(keepVersions),
          encryption: formEncryption,
          crossRegion: formCrossRegion,
          nextRun: computeNextRunIso(frequency),
        }
      : {
          id: `pol-${Date.now().toString(36)}`,
          name,
          scope: formScope,
          frequency,
          retentionDays: Math.floor(retentionDays),
          keepVersions: Math.floor(keepVersions),
          encryption: formEncryption,
          crossRegion: formCrossRegion,
          lastRun: new Date().toISOString(),
          nextRun: computeNextRunIso(frequency),
          status: "active",
          sizeGB: 0,
        };

    // Gate reducing retention below 30d via SensitiveActionDialog
    if (
      editingPolicy &&
      nextPolicy.retentionDays < 30 &&
      nextPolicy.retentionDays < editingPolicy.retentionDays
    ) {
      setEditorOpen(false);
      setPendingLowRetentionSave({
        policy: nextPolicy,
        prevRetention: editingPolicy.retentionDays,
      });
      return;
    }

    savePolicy(nextPolicy, user.name);
    toast({
      title: editingPolicy ? "Backup policy updated" : "Backup policy created",
      description: `${nextPolicy.name}: ${nextPolicy.frequency}, keep ${nextPolicy.retentionDays}d / ${nextPolicy.keepVersions}v (${nextPolicy.encryption}).`,
    });
    setEditorOpen(false);
  };

  const handleTogglePause = (pol: BackupPolicy) => {
    if (pol.status === "active" && pol.scope === "Platform") {
      setPendingPausePlatform(pol);
      return;
    }
    const updated = togglePolicyStatus(pol.id, user.name);
    if (!updated) return;
    toast({
      title: updated.status === "paused" ? "Policy paused" : "Policy resumed",
      description: `${updated.name} is now ${updated.status}.`,
    });
  };

  const handleConfirmManualSnapshot = () => {
    if (!manualTarget) return;
    const updated = runPolicySnapshot(manualTarget.id, user.name);
    if (updated) {
      toast({
        title: "Manual snapshot synced to Backups & DR",
        description: `${updated.name} captured (${updated.sizeGB.toFixed(1)} GB).`,
      });
    }
    setManualTarget(null);
  };

  const handleExportCsv = () => {
    const filename = `backup-policies-${new Date().toISOString().slice(0, 10)}.csv`;
    recordAudit({
      actor: user.name,
      action: "backup_policies.export_csv",
      target: "backup-policies",
      severity: "info",
      detail: `Exported ${filteredPolicies.length} backup policies to ${filename}.`,
    });
    exportToCsv(
      filteredPolicies,
      [
        { key: "id", header: "Policy ID", value: (p) => p.id },
        { key: "name", header: "Name", value: (p) => p.name },
        { key: "scope", header: "Scope", value: (p) => p.scope },
        { key: "frequency", header: "Schedule", value: (p) => p.frequency },
        { key: "retentionDays", header: "Retention (d)", value: (p) => p.retentionDays },
        { key: "keepVersions", header: "Versions", value: (p) => p.keepVersions },
        { key: "encryption", header: "Encryption", value: (p) => p.encryption },
        { key: "crossRegion", header: "Cross-Region", value: (p) => (p.crossRegion ? "Yes" : "No") },
        { key: "sizeGB", header: "Size (GB)", value: (p) => p.sizeGB },
        { key: "lastRun", header: "Last Run", value: (p) => p.lastRun },
        { key: "nextRun", header: "Next Run", value: (p) => p.nextRun },
        { key: "status", header: "Status", value: (p) => p.status },
      ],
      filename,
    );
  };

  const columns: Column<BackupPolicy>[] = [
    {
      key: "name",
      header: "Policy & Scope",
      sortValue: (p) => p.name,
      cell: (p) => (
        <div className="min-w-0">
          <p className="truncate font-semibold text-foreground">{p.name}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <Badge
              variant={p.scope === "Platform" ? "secondary" : "outline"}
              className="text-[10px]"
            >
              {p.scope}
            </Badge>
            <span className="font-mono text-[10px] text-muted-foreground">{p.encryption}</span>
          </div>
        </div>
      ),
    },
    {
      key: "schedule",
      header: "Schedule & Runs",
      sortValue: (p) => p.frequency,
      cell: (p) => (
        <div className="text-xs">
          <p className="font-medium text-foreground">{p.frequency}</p>
          <p className="text-[10px] text-muted-foreground tabular-nums">
            Last: {formatShortIso(p.lastRun)} · Next: {formatShortIso(p.nextRun)}
          </p>
        </div>
      ),
    },
    {
      key: "retention",
      header: "Retention",
      numeric: true,
      sortValue: (p) => p.retentionDays,
      cell: (p) => (
        <div className="text-end font-mono text-xs tabular-nums">
          <span
            className={cn(
              "font-semibold",
              p.retentionDays < 30 ? "text-amber-700 dark:text-amber-400" : "text-foreground",
            )}
          >
            {p.retentionDays}d
          </span>
          <div className="text-[10px] text-muted-foreground">{p.keepVersions} versions</div>
        </div>
      ),
    },
    {
      key: "sizeGB",
      header: "Size",
      numeric: true,
      sortValue: (p) => p.sizeGB,
      cell: (p) => (
        <span className="font-mono text-xs tabular-nums text-foreground">
          {p.sizeGB.toLocaleString()} GB
        </span>
      ),
    },
    {
      key: "compliance",
      header: "Replication & Status",
      sortValue: (p) => getCompliance(p).label,
      cell: (p) => {
        const comp = getCompliance(p);
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge
              tone={
                p.status === "active"
                  ? "success"
                  : p.status === "paused"
                    ? "warning"
                    : "danger"
              }
            >
              {p.status}
            </StatusBadge>
            <Badge
              variant="outline"
              className={cn(
                "text-[10px]",
                comp.ok
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
              )}
            >
              {comp.label}
            </Badge>
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (p) => (
        <div
          className="flex items-center justify-end gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {canManage ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[11px]"
                aria-label={`${p.status === "active" ? "Pause" : "Resume"} ${p.name}`}
                onClick={() => handleTogglePause(p)}
              >
                {p.status === "active" ? (
                  <>
                    <PauseCircle className="h-3 w-3" /> Pause
                  </>
                ) : (
                  <>
                    <PlayCircle className="h-3 w-3" /> Resume
                  </>
                )}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0"
                aria-label={`Run manual snapshot for ${p.name}`}
                onClick={() => setManualTarget(p)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 p-0"
                    aria-label={`More actions for ${p.name}`}
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => openEditModal(p)}>
                    <Pencil className="me-2 h-3.5 w-3.5" /> Edit Policy
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleClonePolicy(p)}>
                    <Copy className="me-2 h-3.5 w-3.5" /> Clone Policy
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setManualTarget(p)}>
                    <RefreshCw className="me-2 h-3.5 w-3.5" /> Manual Snapshot
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => setPendingDelete(p)}
                  >
                    <Trash2 className="me-2 h-3.5 w-3.5" /> Delete Policy
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <span className="text-[11px] text-muted-foreground">View only</span>
          )}
        </div>
      ),
    },
  ];

  const tenantScopeOptions = useMemo(() => {
    const names = tenants.map((t) => `Tenant: ${t.name}`);
    if (editingPolicy?.scope && editingPolicy.scope.startsWith("Tenant:") && !names.includes(editingPolicy.scope)) {
      names.unshift(editingPolicy.scope);
    }
    return names;
  }, [tenants, editingPolicy]);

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
                  stats.compliantCount < stats.total
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.compliantCount < stats.total
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {stats.active}/{stats.total} policies active · {stats.compliantCount} compliant
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Backup Policies
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Snapshot cadence, KMS encryption standards, retention compliance, and live per-tenant override policies.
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
              onClick={() => navigate("backups-dr")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5" /> Backups &amp; DR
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
                onClick={openCreateModal}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" /> New Policy
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Backup policy metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Policies</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {stats.active}/{stats.total}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {stats.tenantOverrides} tenant override{stats.tenantOverrides === 1 ? "" : "s"}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Protected Footprint</span>
              <Layers className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {stats.totalSize.toLocaleString()} GB
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Aggregated across managed schedules
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Cross-Region Replicated</span>
              <Globe className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {stats.crossRegionCount}/{stats.total}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Geo-redundant snapshot rules
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Policy Compliance</span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  stats.compliantCount < stats.total
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {stats.compliantCount}/{stats.total}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Active · ≥30d retention · cross-region
              </p>
            </div>
          </div>
        </section>

        {/* ══ Policies DataTable ══ */}
        <Card className="border-border/80">
          <CardContent className="pt-5">
            <DataTable
              columns={columns}
              data={filteredPolicies}
              rowKey={(p) => p.id}
              searchPlaceholder="Search policy name, scope, schedule, or encryption…"
              searchableText={(p) => `${p.id} ${p.name} ${p.scope} ${p.frequency} ${p.encryption} ${p.status}`}
              pageSize={10}
              toolbar={
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["all", "platform", "tenant"] as const).map((sc) => (
                    <Button
                      key={sc}
                      size="sm"
                      variant={scopeFilter === sc ? "default" : "outline"}
                      onClick={() => setScopeFilter(sc)}
                      className="h-7 px-2.5 text-xs capitalize"
                    >
                      {sc === "all" ? "All Scopes" : sc === "platform" ? "Platform" : "Tenant Overrides"}
                    </Button>
                  ))}
                  <Select
                    value={statusFilter}
                    onValueChange={(v) => setStatusFilter(v as "all" | "active" | "paused")}
                  >
                    <SelectTrigger className="h-7 w-[120px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="paused">Paused</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              }
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* ══ Create / Edit Backup Policy Modal ══ */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={handleSaveForm} className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                {editingPolicy ? `Edit Policy — ${editingPolicy.name}` : "Create Backup Policy"}
              </DialogTitle>
              <DialogDescription>
                Configure schedule cadence, retention window, encryption standard, and cross-region replication.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="pol-name" className="text-xs">Policy Name</Label>
              <Input
                id="pol-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Sovereign EU Tenant Ledger"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Scope</Label>
                <Select value={formScope} onValueChange={setFormScope}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Platform">Platform-Wide</SelectItem>
                    {tenantScopeOptions.map((opt) => (
                      <SelectItem key={opt} value={opt}>
                        {opt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pol-freq" className="text-xs">Schedule / Frequency</Label>
                <Input
                  id="pol-freq"
                  value={formFrequency}
                  onChange={(e) => setFormFrequency(e.target.value)}
                  placeholder="Daily 02:00 UTC"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="pol-ret" className="text-xs">Retention (d)</Label>
                <Input
                  id="pol-ret"
                  type="number"
                  min={1}
                  max={3650}
                  value={formRetention}
                  onChange={(e) => setFormRetention(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pol-ver" className="text-xs">Versions</Label>
                <Input
                  id="pol-ver"
                  type="number"
                  min={1}
                  max={365}
                  value={formVersions}
                  onChange={(e) => setFormVersions(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Encryption</Label>
                <Select value={formEncryption} onValueChange={setFormEncryption}>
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
            <div className="flex items-center justify-between rounded-lg border border-border/80 bg-muted/30 p-3">
              <div>
                <p className="text-xs font-medium text-foreground">Cross-Region Replication</p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  Projected next run: {formatShortIso(computeNextRunIso(formFrequency))}
                </p>
              </div>
              <Switch checked={formCrossRegion} onCheckedChange={setFormCrossRegion} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                <HardDrive className="me-1.5 h-3.5 w-3.5" />
                {editingPolicy ? "Save Changes" : "Create Policy"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ══ Manual Snapshot Confirm Dialog ══ */}
      <Dialog open={manualTarget !== null} onOpenChange={(o) => !o && setManualTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Run Manual Snapshot — {manualTarget?.name}</DialogTitle>
            <DialogDescription>
              Captures an immediate {manualTarget?.encryption} encrypted snapshot for {manualTarget?.scope} and syncs it directly to Backups &amp; DR.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmManualSnapshot}>
              <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Run Snapshot Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══ Pause Platform Policy SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={pendingPausePlatform !== null}
        onOpenChange={(open) => !open && setPendingPausePlatform(null)}
        actionKey="backup_policy.pause_platform"
        title={`Pause Platform Policy — ${pendingPausePlatform?.name ?? ""}`}
        consequence="Pausing a Platform-scope backup policy halts automated scheduled snapshots for all covered tenants."
        blastRadius={[
          `Schedule: ${pendingPausePlatform?.frequency ?? "—"}`,
          `Footprint: ${pendingPausePlatform?.sizeGB ?? 0} GB`,
        ]}
        beforeState={pendingPausePlatform ? { status: "active", scope: "Platform" } : undefined}
        afterState={{ status: "paused", scope: "Platform" }}
        requireReason
        onExecute={() => {
          if (!pendingPausePlatform) return;
          togglePolicyStatus(pendingPausePlatform.id, user.name, "paused");
          toast({
            title: "Platform backup policy paused",
            description: `${pendingPausePlatform.name} halted. Resume as soon as maintenance completes.`,
          });
          setPendingPausePlatform(null);
        }}
      />

      {/* ══ Reduce Retention <30d SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={pendingLowRetentionSave !== null}
        onOpenChange={(open) => !open && setPendingLowRetentionSave(null)}
        actionKey="backup_policy.reduce_retention"
        title={`Reduce Retention Below 30d — ${pendingLowRetentionSave?.policy.name ?? ""}`}
        consequence={`Lowering retention from ${pendingLowRetentionSave?.prevRetention ?? "—"}d to ${pendingLowRetentionSave?.policy.retentionDays ?? "—"}d may purge historical recovery points early.`}
        blastRadius={[
          `Scope: ${pendingLowRetentionSave?.policy.scope ?? "—"}`,
          "Below recommended 30-day compliance floor",
        ]}
        beforeState={
          pendingLowRetentionSave
            ? { retentionDays: pendingLowRetentionSave.prevRetention }
            : undefined
        }
        afterState={
          pendingLowRetentionSave
            ? { retentionDays: pendingLowRetentionSave.policy.retentionDays }
            : undefined
        }
        requireReason
        onExecute={() => {
          if (!pendingLowRetentionSave) return;
          savePolicy(pendingLowRetentionSave.policy, user.name);
          toast({
            title: "Backup policy updated",
            description: `${pendingLowRetentionSave.policy.name} retention set to ${pendingLowRetentionSave.policy.retentionDays} days.`,
          });
          setPendingLowRetentionSave(null);
        }}
      />

      {/* ══ Delete Policy SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        actionKey="backup_policy.delete"
        title={`Delete Backup Policy — ${pendingDelete?.name ?? ""}`}
        consequence="Removes this policy schedule permanently. Existing snapshot artifacts remain until their retention expires."
        blastRadius={[
          `Scope: ${pendingDelete?.scope ?? "—"}`,
          `Schedule: ${pendingDelete?.frequency ?? "—"}`,
        ]}
        beforeState={
          pendingDelete
            ? { name: pendingDelete.name, status: pendingDelete.status, retentionDays: pendingDelete.retentionDays }
            : undefined
        }
        afterState={{ deleted: true }}
        requireReason
        onExecute={() => {
          if (!pendingDelete) return;
          deletePolicy(pendingDelete.id, user.name);
          toast({
            title: "Backup policy deleted",
            description: `${pendingDelete.name} removed from scheduled backups.`,
          });
          setPendingDelete(null);
        }}
      />
    </Page>
  );
}
