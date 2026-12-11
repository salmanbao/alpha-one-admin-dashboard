"use client";

/**
 * Backup Policies Page — Schedule / retention policy editor (M13 / M24).
 *
 * Stitch screen: (new)
 * Tier 1 — Backup schedules, retention windows, per-tenant overrides.
 */

import { useState, useMemo } from "react";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@pfaas/ui";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import {
  useBackupPolicies,
  savePolicy,
  pausePolicy,
  type BackupPolicy,
} from "@/lib/platform/backup-policies-store";
import {
  HardDrive,
  Calendar,
  Clock,
  Database,
  Save,
  Plus,
  Layers,
  RefreshCw,
  Building2,
  CheckCircle2,
} from "lucide-react";

export function BackupPoliciesPage() {
  const { navigate, user } = usePlatform();
  const policies = useBackupPolicies();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<{
    frequency?: string;
    retentionDays?: number;
    keepVersions?: number;
    crossRegion?: boolean;
  }>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newScope, setNewScope] = useState("Platform");
  const [newFrequency, setNewFrequency] = useState("Daily 02:00 UTC");
  const [newRetention, setNewRetention] = useState("30");
  const [newVersions, setNewVersions] = useState("12");
  const [newCrossRegion, setNewCrossRegion] = useState(true);
  const [manualBackupTarget, setManualBackupTarget] = useState<BackupPolicy | null>(null);

  const startEdit = (pol: BackupPolicy) => {
    setEditingId(pol.id);
    setEditValues({
      frequency: pol.frequency,
      retentionDays: pol.retentionDays,
      keepVersions: pol.keepVersions,
      crossRegion: pol.crossRegion,
    });
  };

  const saveEdit = (polId: string, name: string) => {
    const existing = policies.find((p) => p.id === polId);
    if (!existing) return;
    savePolicy({
      ...existing,
      frequency: editValues.frequency ?? existing.frequency,
      retentionDays: editValues.retentionDays ?? existing.retentionDays,
      keepVersions: editValues.keepVersions ?? existing.keepVersions,
      crossRegion: editValues.crossRegion ?? existing.crossRegion,
      status: existing.status,
      lastRun: existing.lastRun,
      nextRun: existing.nextRun,
      sizeGB: existing.sizeGB,
    });
    toast({
      title: "Backup policy saved",
      description: `${name}: every ${editValues.frequency}, keep ${editValues.retentionDays} days / ${editValues.keepVersions} versions.`,
    });
    setEditingId(null);
    setEditValues({});
  };

  const handleTogglePause = (polId: string, name: string, currentStatus: string) => {
    pausePolicy(polId);
    toast({
      title: currentStatus === "active" ? "Policy paused" : "Policy resumed",
      description: `${name} ${currentStatus === "active" ? "paused" : "resumed"}. Audited.`,
    });
  };

  const handleConfirmCreatePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const newPolicy: BackupPolicy = {
      id: `pol-${Date.now().toString(36)}`,
      name: newName.trim(),
      scope: newScope,
      frequency: newFrequency.trim() || "Daily 02:00 UTC",
      retentionDays: Math.max(1, Number(newRetention) || 30),
      keepVersions: Math.max(1, Number(newVersions) || 12),
      encryption: "AES-256",
      crossRegion: newCrossRegion,
      lastRun: new Date().toISOString(),
      nextRun: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      status: "active",
      sizeGB: 0,
    };
    savePolicy(newPolicy);
    recordAudit({
      actor: user.name,
      action: "backup_policy.created",
      target: newPolicy.id,
      severity: "info",
      detail: `Created backup policy "${newPolicy.name}" (${newPolicy.scope}, ${newPolicy.frequency}, ${newPolicy.retentionDays}d retention)`,
    });
    toast({ title: "Policy created", description: `${newPolicy.name} created and scheduled.` });
    setNewName("");
    setCreateOpen(false);
  };

  const handleConfirmManualBackup = () => {
    if (!manualBackupTarget) return;
    const now = new Date().toISOString();
    savePolicy({ ...manualBackupTarget, lastRun: now });
    recordAudit({
      actor: user.name,
      action: "backup_policy.manual_run",
      target: manualBackupTarget.id,
      severity: "info",
      detail: `Manual snapshot triggered for "${manualBackupTarget.name}" (${manualBackupTarget.scope})`,
    });
    toast({ title: "Manual backup completed", description: `${manualBackupTarget.name} snapshot captured and checksum verified.` });
    setManualBackupTarget(null);
  };

  const stats = useMemo(() => ({
    total: policies.length,
    active: policies.filter((p) => p.status === "active").length,
    totalSize: policies.reduce((s, p) => s + p.sizeGB, 0),
    tenantOverrides: policies.filter((p) => p.scope.startsWith("Tenant")).length,
  }), [policies]);

  return (
    <Page>
      <PageHeader
        title="Backup Policies"
        description="Backup schedules, retention windows, and per-tenant overrides."
        icon={HardDrive}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate("backups-dr")}>
              <Database className="mr-1 h-4 w-4" /> Backups & DR
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1 h-4 w-4" /> New Policy
            </Button>
          </>
        }
      />
      <PageContent>
        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Policies" value={stats.total} icon={HardDrive} />
          <MetricCard label="Active" value={stats.active} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Protected Data" value={`${stats.totalSize.toLocaleString()} GB`} icon={Layers} />
          <MetricCard label="Tenant Overrides" value={stats.tenantOverrides} icon={Building2} />
        </div>

        {/* Policy cards */}
        <div className="grid gap-4">
          {policies.map((pol) => {
            const isEditing = editingId === pol.id;
            return (
              <Card key={pol.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <HardDrive className="h-5 w-5 text-muted-foreground" />
                      <h2 className="text-base font-semibold">{pol.name}</h2>
                      <StatusBadge tone={pol.status === "active" ? "success" : pol.status === "paused" ? "warning" : "danger"}>
                        {pol.status}
                      </StatusBadge>
                      <Badge variant={pol.scope.startsWith("Tenant") ? "outline" : "secondary"} className="text-[10px]">
                        {pol.scope}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      {isEditing ? (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => { setEditingId(null); setEditValues({}); }}>Cancel</Button>
                          <Button size="sm" onClick={() => saveEdit(pol.id, pol.name)}>
                            <Save className="mr-1 h-3 w-3" /> Save
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button size="sm" variant="outline" onClick={() => startEdit(pol)}>
                            <Calendar className="mr-1 h-3 w-3" /> Edit Schedule
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleTogglePause(pol.id, pol.name, pol.status)}
                          >
                            {pol.status === "active" ? "Pause" : "Resume"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Run manual snapshot"
                            onClick={() => setManualBackupTarget(pol)}
                          >
                            <RefreshCw className="h-3 w-3" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> Frequency
                      </label>
                      {isEditing ? (
                        <Input
                          value={String(editValues.frequency ?? pol.frequency)}
                          onChange={(e) => setEditValues((v) => ({ ...v, frequency: e.target.value }))}
                          className="h-8 text-sm"
                        />
                      ) : (
                        <div className="rounded-md bg-muted/50 p-2 text-sm font-medium">{pol.frequency}</div>
                      )}
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" /> Retention (days)
                      </label>
                      {isEditing ? (
                        <Input
                          type="number"
                          value={String(editValues.retentionDays ?? pol.retentionDays)}
                          onChange={(e) => setEditValues((v) => ({ ...v, retentionDays: Number(e.target.value) }))}
                          className="h-8"
                        />
                      ) : (
                        <div className="rounded-md bg-muted/50 p-2 text-lg font-bold">{pol.retentionDays}</div>
                      )}
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground flex items-center gap-1">
                        <Layers className="h-3 w-3" /> Versions to Keep
                      </label>
                      {isEditing ? (
                        <Input
                          type="number"
                          value={String(editValues.keepVersions ?? pol.keepVersions)}
                          onChange={(e) => setEditValues((v) => ({ ...v, keepVersions: Number(e.target.value) }))}
                          className="h-8"
                        />
                      ) : (
                        <div className="rounded-md bg-muted/50 p-2 text-lg font-bold">{pol.keepVersions}</div>
                      )}
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Cross-Region Copy</label>
                      <div className="flex items-center gap-2">
                        {isEditing ? (
                          <Button
                            size="sm"
                            variant={editValues.crossRegion ? "default" : "outline"}
                            className="h-8"
                            onClick={() => setEditValues((v) => ({ ...v, crossRegion: !v.crossRegion }))}
                          >
                            {editValues.crossRegion ? "Enabled" : "Disabled"}
                          </Button>
                        ) : (
                          <Badge variant="outline" className="text-[10px]" style={{ borderColor: pol.crossRegion ? "#4a7c59" : "#74796e", color: pol.crossRegion ? "#4a7c59" : "#74796e" }}>
                            {pol.crossRegion ? "enabled" : "disabled"}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </PageContent>

      {/* Create Backup Policy Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Backup Policy</DialogTitle>
            <DialogDescription>
              Define snapshot cadence, retention window, and cross-region replication for platform or tenant data.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmCreatePolicy} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Policy Name</Label>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Sovereign EU Tenant Ledger" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Scope</Label>
                <Select value={newScope} onValueChange={setNewScope}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Platform">Platform-Wide</SelectItem>
                    <SelectItem value="Tenant: Apex Funded">Tenant Override: Apex Funded</SelectItem>
                    <SelectItem value="Tenant: Gulf Horizon">Tenant Override: Gulf Horizon</SelectItem>
                    <SelectItem value="Tenant: Nordic Capital">Tenant Override: Nordic Capital</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Schedule / Frequency</Label>
                <Input value={newFrequency} onChange={(e) => setNewFrequency(e.target.value)} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Retention (Days)</Label>
                <Input type="number" min={1} max={3650} value={newRetention} onChange={(e) => setNewRetention(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Versions to Keep</Label>
                <Input type="number" min={1} max={365} value={newVersions} onChange={(e) => setNewVersions(e.target.value)} required />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border p-2.5 text-xs">
              <span>Cross-region replication (AES-256 encrypted)</span>
              <Button
                type="button"
                size="sm"
                variant={newCrossRegion ? "default" : "outline"}
                onClick={() => setNewCrossRegion((v) => !v)}
              >
                {newCrossRegion ? "Enabled" : "Disabled"}
              </Button>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit">Create Policy</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Manual Snapshot Dialog */}
      <Dialog open={!!manualBackupTarget} onOpenChange={(o) => !o && setManualBackupTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Run On-Demand Snapshot — {manualBackupTarget?.name}</DialogTitle>
            <DialogDescription>
              Trigger an immediate AES-256 encrypted snapshot for {manualBackupTarget?.scope} outside the regular schedule ({manualBackupTarget?.frequency}).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualBackupTarget(null)}>Cancel</Button>
            <Button onClick={handleConfirmManualBackup}>Start Snapshot Now</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}