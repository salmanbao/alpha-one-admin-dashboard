"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FlaskConical,
  GitCompare,
  Lock,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import {
  cloneTenantSandbox,
  decommissionSandbox,
  promoteSandboxToProd,
  resyncSandboxFromProd,
  rollbackSandboxPromotion,
  stageSandboxDiff,
  useTenantSandboxes,
  type ConfigDiffItem,
  type SandboxEnvironment,
} from "@/lib/platform/broker-infra-store";

type SandboxStatusFilter = "all" | SandboxEnvironment["status"];

const DIFF_SECTIONS: ReadonlyArray<ConfigDiffItem["section"]> = [
  "Risk Rules",
  "Branding",
  "Webhooks",
  "Checkout",
  "Payout Policy",
];

interface PendingSensitiveState {
  actionKey: string;
  title: string;
  consequence: string;
  blastRadius: string[];
  twoOperator?: boolean;
  approvalPayload?: unknown;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  tenantId?: string;
  execute: (reason: string) => void;
}

export function TenantSandboxPage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const allTenants = useTenants();
  const firmTenants = useMemo(
    () => allTenants.filter((t) => t.id !== "platform"),
    [allTenants],
  );
  const sandboxes = useTenantSandboxes();

  const [selectedId, setSelectedId] = useState<string>(sandboxes[0]?.id ?? "");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<SandboxStatusFilter>("all");
  const [cloneTenantId, setCloneTenantId] = useState<string>("");
  const [overwriteConfirmTenantId, setOverwriteConfirmTenantId] = useState<string | null>(null);

  // Stage config diff dialog state
  const [stageOpen, setStageOpen] = useState(false);
  const [diffSection, setDiffSection] = useState<ConfigDiffItem["section"]>("Risk Rules");
  const [diffField, setDiffField] = useState("");
  const [diffProdValue, setDiffProdValue] = useState("");
  const [diffSandboxValue, setDiffSandboxValue] = useState("");
  const [diffError, setDiffError] = useState<string | null>(null);

  // Gated sensitive action dialog state
  const [pendingAction, setPendingAction] = useState<PendingSensitiveState | null>(null);

  useEffect(() => {
    if (!cloneTenantId && firmTenants.length > 0) {
      setCloneTenantId(firmTenants[0].id);
    }
  }, [firmTenants, cloneTenantId]);

  const filteredSandboxes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sandboxes.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      return `${s.id} ${s.tenantName} ${s.tenantId} ${s.sandboxHost} ${s.prodHost}`
        .toLowerCase()
        .includes(q);
    });
  }, [sandboxes, searchQuery, statusFilter]);

  const activeSandbox =
    filteredSandboxes.find((s) => s.id === selectedId) ??
    sandboxes.find((s) => s.id === selectedId) ??
    filteredSandboxes[0] ??
    sandboxes[0] ??
    null;

  const metrics = useMemo(() => {
    const pendingDiffSandboxes = sandboxes.filter((s) => s.diffs.length > 0).length;
    const totalStagedDiffs = sandboxes.reduce((sum, s) => sum + s.diffs.length, 0);
    const snapshotCount = sandboxes.filter((s) => Boolean(s.rollbackSnapshot)).length;
    const promotedCount = sandboxes.filter((s) => s.status === "promoted").length;
    return { pendingDiffSandboxes, totalStagedDiffs, snapshotCount, promotedCount };
  }, [sandboxes]);

  const executeClone = (tenantId: string) => {
    const tenant = firmTenants.find((t) => t.id === tenantId);
    if (!tenant) return;
    const created = cloneTenantSandbox(
      {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        domain: tenant.domain,
      },
      actor,
    );
    setSelectedId(created.id);
    toast({
      title: `Sandbox provisioned (${created.sandboxHost})`,
      description: `Isolated database and simulated bridge mirror ready for ${tenant.name}.`,
    });
  };

  const handleRequestClone = () => {
    if (!canManage || !cloneTenantId) return;
    const existing = sandboxes.find((s) => s.tenantId === cloneTenantId);
    if (existing) {
      setOverwriteConfirmTenantId(cloneTenantId);
      return;
    }
    executeClone(cloneTenantId);
  };

  const handleRequestPromote = (sbx: SandboxEnvironment) => {
    if (!canManage || sbx.diffs.length === 0) return;
    setPendingAction({
      actionKey: "sandbox.promote",
      title: `Promote Sandbox to Production — ${sbx.tenantName}`,
      consequence: `Submits a two-operator approval request to apply ${sbx.diffs.length} staged change(s) from ${sbx.sandboxHost} to ${sbx.prodHost}.`,
      blastRadius: [
        `${sbx.diffs.length} configuration diff(s) queued for live promotion`,
        "Pre-promotion rollback snapshot is captured automatically",
        "Requires second platform operator sign-off in Approval Center",
      ],
      twoOperator: true,
      approvalPayload: { sandboxId: sbx.id },
      tenantId: sbx.tenantId,
      beforeState: {
        sandboxHost: sbx.sandboxHost,
        prodHost: sbx.prodHost,
        status: sbx.status,
        stagedDiffs: sbx.diffs.length,
      },
      afterState: {
        prodHost: sbx.prodHost,
        status: "promoted",
        stagedDiffs: 0,
        rollbackSnapshotSaved: true,
      },
      execute: (reason) => {
        promoteSandboxToProd(sbx.id, actor, reason);
      },
    });
  };

  const handleRequestRollback = (sbx: SandboxEnvironment) => {
    if (!canManage || !sbx.rollbackSnapshot) return;
    setPendingAction({
      actionKey: "sandbox.rollback",
      title: `Rollback Promotion — ${sbx.tenantName}`,
      consequence: `Submits a two-operator request to roll back ${sbx.prodHost} and restore the ${sbx.rollbackSnapshot.diffs.length} diff(s) from snapshot saved at ${sbx.rollbackSnapshot.savedAt}.`,
      blastRadius: [
        `Snapshot author: ${sbx.rollbackSnapshot.savedBy}`,
        `Restores ${sbx.rollbackSnapshot.diffs.length} staged diff(s) for review`,
        "Requires second platform operator approval in Approval Center",
      ],
      twoOperator: true,
      approvalPayload: { sandboxId: sbx.id },
      tenantId: sbx.tenantId,
      beforeState: {
        prodHost: sbx.prodHost,
        status: sbx.status,
        activeDiffs: sbx.diffs.length,
      },
      afterState: {
        prodHost: sbx.prodHost,
        status: "rolled_back",
        restoredDiffs: sbx.rollbackSnapshot.diffs.length,
      },
      execute: (reason) => {
        rollbackSandboxPromotion(sbx.id, actor, reason);
      },
    });
  };

  const handleResync = (sbx: SandboxEnvironment) => {
    if (!canManage) return;
    resyncSandboxFromProd(sbx.id, actor);
    toast({
      title: `Resynced ${sbx.sandboxHost}`,
      description: `Reset staging environment to match ${sbx.prodHost} production baseline.`,
    });
  };

  const handleRequestDecommission = (sbx: SandboxEnvironment) => {
    if (!canManage) return;
    setPendingAction({
      actionKey: "sandbox.decommission",
      title: `Decommission Sandbox — ${sbx.tenantName}`,
      consequence: `Permanently removes staging environment ${sbx.sandboxHost} and discards ${sbx.diffs.length} unpromoted diff(s).`,
      blastRadius: [
        `Sandbox ID: ${sbx.id}`,
        `Production host ${sbx.prodHost} is unaffected`,
      ],
      tenantId: sbx.tenantId,
      beforeState: {
        sandboxId: sbx.id,
        sandboxHost: sbx.sandboxHost,
        stagedDiffs: sbx.diffs.length,
      },
      afterState: {
        sandboxId: sbx.id,
        status: "decommissioned",
      },
      execute: (reason) => {
        decommissionSandbox(sbx.id, actor, reason);
        toast({
          title: `Decommissioned ${sbx.sandboxHost}`,
          description: "Staging mirror removed and logged in audit trail.",
        });
      },
    });
  };

  const handleStageDiffSubmit = () => {
    if (!canManage || !activeSandbox) return;
    if (!diffField.trim() || !diffProdValue.trim() || !diffSandboxValue.trim()) {
      setDiffError("Field name, production value, and sandbox value are all required.");
      return;
    }
    setDiffError(null);
    stageSandboxDiff(
      activeSandbox.id,
      {
        section: diffSection,
        field: diffField.trim(),
        prodValue: diffProdValue.trim(),
        sandboxValue: diffSandboxValue.trim(),
      },
      actor,
    );
    toast({
      title: "Config diff staged",
      description: `Added "${diffField.trim()}" under ${diffSection} in ${activeSandbox.sandboxHost}.`,
    });
    setDiffField("");
    setDiffProdValue("");
    setDiffSandboxValue("");
    setStageOpen(false);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredSandboxes,
      [
        { key: "id", header: "Sandbox ID", value: (s) => s.id },
        { key: "tenantId", header: "Tenant ID", value: (s) => s.tenantId },
        { key: "tenantName", header: "Tenant", value: (s) => s.tenantName },
        { key: "sandboxHost", header: "Sandbox Host", value: (s) => s.sandboxHost },
        { key: "prodHost", header: "Production Host", value: (s) => s.prodHost },
        { key: "status", header: "Status", value: (s) => s.status },
        { key: "diffCount", header: "Staged Diffs", value: (s) => s.diffs.length },
        {
          key: "hasSnapshot",
          header: "Rollback Snapshot",
          value: (s) => (s.rollbackSnapshot ? "yes" : "no"),
        },
        { key: "lastSyncedAt", header: "Last Synced", value: (s) => s.lastSyncedAt },
      ],
      `tenant-sandboxes-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const diffColumns: Column<ConfigDiffItem>[] = [
    {
      key: "section",
      header: "Section",
      sortValue: (d) => d.section,
      cell: (d) => (
        <Badge variant="outline" className="text-[10px]">
          {d.section}
        </Badge>
      ),
    },
    {
      key: "field",
      header: "Configuration Field",
      sortValue: (d) => d.field,
      cell: (d) => <span className="text-xs font-medium text-foreground">{d.field}</span>,
    },
    {
      key: "prodValue",
      header: "Production (Current)",
      sortValue: (d) => d.prodValue,
      cell: (d) => (
        <span className="block max-w-[140px] break-all font-mono text-[11px] text-muted-foreground">{d.prodValue}</span>
      ),
    },
    {
      key: "sandboxValue",
      header: "Sandbox (Staged)",
      sortValue: (d) => d.sandboxValue,
      cell: (d) => (
        <span className="block max-w-[140px] break-all font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          {d.sandboxValue}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Delta",
      cell: () => (
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          Pending <ArrowRight className="h-3 w-3 rtl:rotate-180" />
        </span>
      ),
    },
  ];

  const overwriteTenantName = firmTenants.find((t) => t.id === overwriteConfirmTenantId)?.name ?? "";

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  metrics.pendingDiffSandboxes > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    metrics.pendingDiffSandboxes > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {metrics.pendingDiffSandboxes > 0
                  ? `${metrics.totalStagedDiffs} staged diff${metrics.totalStagedDiffs === 1 ? "" : "s"} across ${metrics.pendingDiffSandboxes} mirror${metrics.pendingDiffSandboxes === 1 ? "" : "s"}`
                  : "All staging mirrors in sync with production"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant Sandbox &amp; Staging Promotion Manager
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Provision isolated staging mirrors so prop firms can test risk rules, checkout rails, and webhooks before two-operator promotion or rollback against production.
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
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Sandbox promotion metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Active Tenant Sandboxes
              </span>
              <FlaskConical className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {sandboxes.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Isolated DB + simulated bridge feed
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Staged Config Diffs
              </span>
              <GitCompare
                className={cn(
                  "h-4 w-4 shrink-0",
                  metrics.totalStagedDiffs > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.totalStagedDiffs}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Across {metrics.pendingDiffSandboxes} mirror{metrics.pendingDiffSandboxes === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Rollback Snapshots
              </span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.snapshotCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Immutable pre-promotion restore points
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Promoted Environments
              </span>
              <Rocket className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.promotedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Two-operator verified promotions
            </p>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Sandbox Inventory + Clone Control */}
          <Card className="lg:col-span-5 xl:col-span-4">
            <CardHeader className="pb-3">
              <CardTitle className="font-serif text-sm font-semibold">
                Mirrored Sandbox Environments
              </CardTitle>
              <CardDescription className="text-xs">
                Filter and select a tenant staging mirror to inspect its staged config diffs.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search host or tenant…"
                    className="h-8 ps-8 text-xs"
                  />
                </div>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as SandboxStatusFilter)}
                >
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="ready">Ready</SelectItem>
                    <SelectItem value="promoted">Promoted</SelectItem>
                    <SelectItem value="rolled_back">Rolled Back</SelectItem>
                    <SelectItem value="syncing">Syncing</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {filteredSandboxes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground">
                  {sandboxes.length === 0
                    ? "No tenant sandboxes provisioned yet. Clone a live prop firm below to create one."
                    : "No sandboxes match your search or status filter."}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredSandboxes.map((sbx) => (
                    <button
                      key={sbx.id}
                      type="button"
                      onClick={() => setSelectedId(sbx.id)}
                      className={cn(
                        "w-full rounded-lg border p-3 text-start transition",
                        activeSandbox?.id === sbx.id
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/30",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{sbx.tenantName}</span>
                        <StatusBadge
                          tone={
                            sbx.status === "promoted"
                              ? "success"
                              : sbx.status === "rolled_back"
                                ? "warning"
                                : sbx.diffs.length > 0
                                  ? "warning"
                                  : "muted"
                          }
                        >
                          {sbx.status.replace("_", " ")}
                        </StatusBadge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[11px] text-muted-foreground">
                        <span>{sbx.sandboxHost}</span>
                        <ArrowRight className="h-3 w-3 shrink-0 rtl:rotate-180" />
                        <span>{sbx.prodHost}</span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>{sbx.id} · Synced {sbx.lastSyncedAt}</span>
                        <span className="font-mono tabular-nums">{sbx.diffs.length} diff(s)</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-2 border-t border-border pt-3">
                <Label className="text-xs">Clone New Staging Mirror</Label>
                <div className="flex gap-2">
                  <Select
                    value={cloneTenantId}
                    onValueChange={setCloneTenantId}
                    disabled={!canManage}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Choose prop firm…" />
                    </SelectTrigger>
                    <SelectContent>
                      {firmTenants.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name} ({t.plan})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    className="shrink-0"
                    disabled={!canManage || !cloneTenantId}
                    onClick={handleRequestClone}
                  >
                    <Plus className="me-1 h-3.5 w-3.5" />
                    Clone
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Config Diff Inspector & Controls */}
          <Card className="lg:col-span-7 xl:col-span-8">
            {activeSandbox ? (
              <>
                <CardHeader className="flex flex-col gap-3 pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="flex flex-wrap items-center gap-2 font-serif text-sm font-semibold">
                        <GitCompare className="h-4 w-4 text-primary" />
                        Config Diff · {activeSandbox.tenantName}
                      </CardTitle>
                      <CardDescription className="mt-0.5 text-xs">
                        Comparing <span className="font-mono">{activeSandbox.sandboxHost}</span> against{" "}
                        <span className="font-mono">{activeSandbox.prodHost}</span> (cloned {activeSandbox.clonedAt}).
                      </CardDescription>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 text-xs"
                      onClick={() => navigate("tenant-detail", { tenantId: activeSandbox.tenantId })}
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Tenant Detail
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      disabled={!canManage || activeSandbox.diffs.length === 0}
                      onClick={() => handleRequestPromote(activeSandbox)}
                    >
                      {activeSandbox.status === "promoted" && activeSandbox.diffs.length === 0 ? (
                        <>
                          <CheckCircle2 className="me-1.5 h-3.5 w-3.5" /> Promoted
                        </>
                      ) : (
                        <>
                          <Rocket className="me-1.5 h-3.5 w-3.5" /> Promote to Production
                        </>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canManage}
                      onClick={() => {
                        setDiffError(null);
                        setStageOpen(true);
                      }}
                    >
                      <Plus className="me-1.5 h-3.5 w-3.5" /> Stage Diff
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canManage || !activeSandbox.rollbackSnapshot}
                      onClick={() => handleRequestRollback(activeSandbox)}
                    >
                      <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Rollback Promotion
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canManage}
                      onClick={() => handleResync(activeSandbox)}
                    >
                      <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Resync from Prod
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!canManage}
                      className="text-destructive hover:text-destructive"
                      onClick={() => handleRequestDecommission(activeSandbox)}
                    >
                      <Trash2 className="me-1.5 h-3.5 w-3.5" /> Decommission
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {activeSandbox.rollbackSnapshot ? (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-900 dark:text-emerald-300">
                      Rollback snapshot saved {activeSandbox.rollbackSnapshot.savedAt} by{" "}
                      <strong>{activeSandbox.rollbackSnapshot.savedBy}</strong> (
                      {activeSandbox.rollbackSnapshot.diffs.length} diff(s)).
                    </div>
                  ) : null}

                  <DataTable
                    columns={diffColumns}
                    data={activeSandbox.diffs}
                    rowKey={(d) => d.id}
                    searchableText={(d) => `${d.section} ${d.field} ${d.prodValue} ${d.sandboxValue}`}
                    searchPlaceholder="Filter staged diffs…"
                    pageSize={8}
                    emptyTitle="No staged diffs"
                    emptyDescription="Sandbox configuration currently matches production. Use Stage Diff to queue changes."
                  />
                </CardContent>
              </>
            ) : (
              <CardContent className="flex min-h-64 flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground">
                <FlaskConical className="h-8 w-8 opacity-40" />
                <p className="font-medium text-foreground">No sandbox selected</p>
                <p>Clone a prop firm tenant mirror to inspect diffs and run two-operator promotions.</p>
              </CardContent>
            )}
          </Card>
        </div>
      </PageContent>

      {/* Stage Config Diff Dialog */}
      <Dialog open={stageOpen} onOpenChange={setStageOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">
              Stage Configuration Diff · {activeSandbox?.tenantName ?? ""}
            </DialogTitle>
            <DialogDescription>
              Add a configuration change to {activeSandbox?.sandboxHost ?? ""} for peer review and promotion.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs">Config Section</Label>
              <Select
                value={diffSection}
                onValueChange={(v) => setDiffSection(v as ConfigDiffItem["section"])}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DIFF_SECTIONS.map((sec) => (
                    <SelectItem key={sec} value={sec}>
                      {sec}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="diff-field" className="text-xs">Field Name</Label>
              <Input
                id="diff-field"
                value={diffField}
                onChange={(e) => setDiffField(e.target.value)}
                placeholder="e.g. Max Daily Loss (1-Step $50k)"
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="diff-prod" className="text-xs">Production Value</Label>
                <Input
                  id="diff-prod"
                  value={diffProdValue}
                  onChange={(e) => setDiffProdValue(e.target.value)}
                  placeholder="Current live value"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="diff-sandbox" className="text-xs">Sandbox Value</Label>
                <Input
                  id="diff-sandbox"
                  value={diffSandboxValue}
                  onChange={(e) => setDiffSandboxValue(e.target.value)}
                  placeholder="New staged value"
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
            {diffError ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {diffError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStageOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleStageDiffSubmit}>Stage Change</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm overwrite existing sandbox */}
      <AlertDialog
        open={Boolean(overwriteConfirmTenantId)}
        onOpenChange={(o) => !o && setOverwriteConfirmTenantId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace existing sandbox for {overwriteTenantName}?</AlertDialogTitle>
            <AlertDialogDescription>
              A staging mirror already exists for {overwriteTenantName}. Cloning a fresh mirror replaces its unpromoted diffs with a new baseline snapshot.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (overwriteConfirmTenantId) {
                  executeClone(overwriteConfirmTenantId);
                }
                setOverwriteConfirmTenantId(null);
              }}
            >
              Replace &amp; Clone
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SensitiveActionDialog
        open={Boolean(pendingAction)}
        onOpenChange={(o) => !o && setPendingAction(null)}
        actionKey={pendingAction?.actionKey ?? "sandbox.promote"}
        title={pendingAction?.title ?? ""}
        consequence={pendingAction?.consequence ?? ""}
        blastRadius={pendingAction?.blastRadius}
        twoOperator={pendingAction?.twoOperator}
        approvalPayload={pendingAction?.approvalPayload}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        tenantId={pendingAction?.tenantId}
        requireReason
        onExecute={(reason) => {
          pendingAction?.execute(reason);
        }}
      />
    </Page>
  );
}
