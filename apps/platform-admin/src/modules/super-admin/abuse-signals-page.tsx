"use client";

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import {
  AlertTriangle,
  Download,
  Lock,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
} from "@/components/platform/drawer-parts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  promoteAbuseSignalToConsortium,
  updateAbuseSignalTriage,
  useAbuseSignalsStore,
  type AbuseSignalItem,
  type AbuseTriageStatus,
} from "@/lib/platform/abuse-signals-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const sevTone = (s: AbuseSignalItem["severity"]) =>
  s === "critical" ? "danger" : s === "high" ? "warning" : "info";

const statusTone = (st: AbuseTriageStatus) =>
  st === "escalated_to_tenant"
    ? "danger"
    : st === "investigating"
      ? "warning"
      : st === "dismissed"
        ? "muted"
        : "info";

const statusLabel: Record<AbuseTriageStatus, string> = {
  open: "Open",
  investigating: "Investigating",
  escalated_to_tenant: "Escalated",
  dismissed: "Dismissed",
};

function formatUtcDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d)} UTC`;
}

export function AbuseSignalsPage() {
  const { user, navigate } = usePlatform();
  const { signals, triageMap } = useAbuseSignalsStore();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedSignal, setSelectedSignal] = useState<AbuseSignalItem | null>(null);
  const [draftStatus, setDraftStatus] = useState<AbuseTriageStatus>("investigating");
  const [draftNotes, setDraftNotes] = useState("");
  const [dismissTarget, setDismissTarget] = useState<{
    signal: AbuseSignalItem;
    notes: string;
  } | null>(null);

  const sortedSignals = useMemo(
    () =>
      [...signals].sort(
        (a, b) =>
          new Date(b.detectedAtIso).getTime() - new Date(a.detectedAtIso).getTime(),
      ),
    [signals],
  );

  const filteredSignals = useMemo(
    () =>
      sortedSignals.filter((sig) => {
        const st = triageMap[sig.id]?.status ?? "open";
        if (severityFilter !== "all" && sig.severity !== severityFilter) return false;
        if (statusFilter !== "all" && st !== statusFilter) return false;
        return true;
      }),
    [sortedSignals, triageMap, severityFilter, statusFilter],
  );

  const metrics = useMemo(() => {
    const critical = signals.filter((s) => s.severity === "critical").length;
    const escalated = signals.filter(
      (s) => triageMap[s.id]?.status === "escalated_to_tenant",
    ).length;
    const affectedCount = new Set(signals.flatMap((s) => s.tenantIds)).size;
    return { total: signals.length, critical, escalated, affectedCount };
  }, [signals, triageMap]);

  const openSignal = (signal: AbuseSignalItem) => {
    const existing = triageMap[signal.id];
    setSelectedSignal(signal);
    setDraftStatus(existing?.status ?? "open");
    setDraftNotes(existing?.notes ?? "");
  };

  const handleSaveTriage = () => {
    if (!selectedSignal || !canManage) return;
    if (draftStatus === "dismissed" && selectedSignal.severity === "critical") {
      setDismissTarget({ signal: selectedSignal, notes: draftNotes });
      return;
    }
    updateAbuseSignalTriage(selectedSignal.id, draftStatus, draftNotes, user.name);
    toast({
      title: "Triage updated",
      description: `${selectedSignal.id} marked as ${statusLabel[draftStatus]}.`,
    });
    setSelectedSignal(null);
  };

  const handleEscalateNow = () => {
    if (!selectedSignal || !canManage) return;
    updateAbuseSignalTriage(
      selectedSignal.id,
      "escalated_to_tenant",
      draftNotes,
      user.name,
    );
    toast({
      title: `Escalated ${selectedSignal.id} to ${selectedSignal.affectedTenants.length} tenant${selectedSignal.affectedTenants.length === 1 ? "" : "s"}`,
      description: `Dispatched cross-app risk alerts to ${selectedSignal.affectedTenants.join(", ")}.`,
    });
    setDraftStatus("escalated_to_tenant");
  };

  const handlePromoteToConsortium = () => {
    if (!selectedSignal || !canManage) return;
    const digest = promoteAbuseSignalToConsortium(selectedSignal.id, user.name);
    if (digest) {
      toast({
        title: `Promoted ${selectedSignal.id} to Fraud Consortium`,
        description: `Salted hash (${digest.slice(0, 12)}…) synced to Fraud Consortium Shield.`,
      });
      setDraftStatus("escalated_to_tenant");
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredSignals,
      [
        { key: "id", header: "Signal ID", value: (s) => s.id },
        { key: "type", header: "Type", value: (s) => s.type },
        { key: "severity", header: "Severity", value: (s) => s.severity },
        { key: "status", header: "Triage Status", value: (s) => triageMap[s.id]?.status ?? "open" },
        { key: "tenants", header: "Affected Tenants", value: (s) => s.affectedTenants.join(" / ") },
        { key: "detail", header: "Detail", value: (s) => s.detail },
        { key: "evidence", header: "Evidence", value: (s) => s.evidence },
        { key: "detectedAt", header: "Detected At (UTC)", value: (s) => s.detectedAtIso },
        { key: "updatedBy", header: "Last Updated By", value: (s) => triageMap[s.id]?.updatedBy ?? "" },
        { key: "updatedAt", header: "Last Updated At (UTC)", value: (s) => triageMap[s.id]?.updatedAt ?? "" },
      ],
      `abuse-signals-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<AbuseSignalItem>[] = useMemo(
    () => [
      {
        key: "type",
        header: "Signal",
        cell: (s) => (
          <div className="min-w-0">
            <p className="font-medium text-foreground">{s.type}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1">
              <span className="font-mono text-[10.5px] text-muted-foreground">{s.id}</span>
              {triageMap[s.id]?.promotedToConsortium ? (
                <Badge variant="outline" className="text-[9.5px] text-primary">
                  In Consortium
                </Badge>
              ) : null}
            </div>
          </div>
        ),
        sortValue: (s) => s.type,
      },
      {
        key: "severity",
        header: "Severity",
        cell: (s) => <StatusBadge tone={sevTone(s.severity)}>{s.severity}</StatusBadge>,
        sortValue: (s) => s.severity,
      },
      {
        key: "status",
        header: "Triage",
        cell: (s) => {
          const rec = triageMap[s.id];
          const st = rec?.status ?? "open";
          return (
            <div className="space-y-0.5">
              <StatusBadge tone={statusTone(st)}>{statusLabel[st]}</StatusBadge>
              {rec ? (
                <p className="text-[10.5px] text-muted-foreground">{rec.updatedBy}</p>
              ) : null}
            </div>
          );
        },
        sortValue: (s) => triageMap[s.id]?.status ?? "open",
      },
      {
        key: "detail",
        header: "Detail & Evidence",
        cell: (s) => (
          <div className="min-w-[200px] max-w-[300px] space-y-0.5">
            <p className="whitespace-normal text-xs text-foreground">{s.detail}</p>
            <p className="whitespace-normal font-mono text-[10.5px] text-muted-foreground">
              {s.evidence}
            </p>
          </div>
        ),
      },
      {
        key: "tenants",
        header: "Affected",
        cell: (s) => (
          <div className="flex flex-wrap gap-1">
            {s.tenantIds.map((tid, idx) => (
              <button
                key={tid}
                type="button"
                className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] font-medium text-primary hover:bg-muted"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("tenant-detail", { id: tid });
                }}
              >
                {s.affectedTenants[idx] ?? tid}
              </button>
            ))}
          </div>
        ),
      },
      {
        key: "detectedAt",
        header: "Detected (UTC)",
        cell: (s) => (
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {formatUtcDateTime(s.detectedAtIso)}
          </span>
        ),
        sortValue: (s) => new Date(s.detectedAtIso).getTime(),
      },
      {
        key: "actions",
        header: "",
        cell: (s) => (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              openSignal(s);
            }}
          >
            {canManage ? "Investigate" : "Inspect"}
          </Button>
        ),
      },
    ],
    [canManage, navigate, triageMap],
  );

  const selectedTriage = selectedSignal ? triageMap[selectedSignal.id] : undefined;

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
                  metrics.critical > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    metrics.critical > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {metrics.critical} critical signal{metrics.critical === 1 ? "" : "s"} in queue
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Cross-Tenant Abuse Signals
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Observe, triage, escalate to affected tenants, and promote confirmed abuse indicators into the Fraud Consortium Shield.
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
              onClick={() => navigate("fraud-consortium")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Fraud Consortium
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
          </div>
        </header>

        {/* ══ ZONE 2: Stable 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Abuse signal metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Signals</span>
              <AlertTriangle className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.total}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Cross-tenant telemetry feed
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setSeverityFilter((prev) => (prev === "critical" ? "all" : "critical"))
            }
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Critical Severity</span>
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.critical}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Requires confirmation to dismiss · click to filter
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) =>
                prev === "escalated_to_tenant" ? "all" : "escalated_to_tenant",
              )
            }
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Escalated Cases</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.escalated}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Dispatched to affected prop firms
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tenants Affected</span>
              <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.affectedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Distinct firms linked across signals
            </p>
          </div>
        </section>

        <div className="rounded-xl border border-amber-600/25 bg-amber-500/10 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Observation &amp; Tenant Coordination</p>
          <p className="mt-1">
            The platform console observes cross-tenant telemetry and coordinates escalations.
            Tenant-level trader bans remain owned by each firm; click any signal to investigate, escalate, or promote its salted hash to the Fraud Consortium.
          </p>
        </div>

        {/* ══ ZONE 3: Active Abuse Signals DataTable ══ */}
        <Card>
          <CardHeader className="gap-3 pb-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-base font-semibold">Active Abuse Signals</span>
              <Badge variant="outline" className="w-fit font-mono text-[10.5px] tabular-nums">
                {filteredSignals.length} of {signals.length} signals
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={severityFilter} onValueChange={setSeverityFilter}>
                <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by severity">
                  <SelectValue placeholder="All Severities" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Severities</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter by triage status">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Triage Statuses</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="investigating">Investigating</SelectItem>
                  <SelectItem value="escalated_to_tenant">Escalated</SelectItem>
                  <SelectItem value="dismissed">Dismissed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={columns}
              data={filteredSignals}
              rowKey={(s) => s.id}
              onRowClick={openSignal}
              searchableText={(s) =>
                `${s.id} ${s.type} ${s.detail} ${s.evidence} ${s.affectedTenants.join(" ")}`
              }
              searchPlaceholder="Search signals, evidence, or tenants…"
              pageSize={10}
              emptyTitle="No signals match"
              emptyDescription="Adjust the severity or triage filter to see all abuse signals."
            />
          </CardContent>
        </Card>

        {/* ══ Investigation Sheet ══ */}
        <Sheet
          open={!!selectedSignal}
          onOpenChange={(open) => !open && setSelectedSignal(null)}
        >
          <SheetContent size="lg">
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle>{selectedSignal?.type ?? "Abuse Signal"}</SheetTitle>
                {selectedSignal ? (
                  <DrawerCopyButton
                    value={selectedSignal.id}
                    label="Copy ID"
                    toastTitle="Signal ID copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px]"
                  />
                ) : null}
              </div>
              <SheetDescription className="font-mono text-xs">
                {selectedSignal?.id} · Detected{" "}
                {formatUtcDateTime(selectedSignal?.detectedAtIso)}
              </SheetDescription>
            </SheetHeader>
            {selectedSignal ? (
              <SheetBody className="space-y-4">
                {!canManage ? (
                  <DrawerReadOnlyNotice message="Read-only access — escalating signals or recording triage decisions requires risk management permission." />
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={sevTone(selectedSignal.severity)}>
                    {selectedSignal.severity}
                  </StatusBadge>
                  <StatusBadge tone={statusTone(draftStatus)}>
                    {statusLabel[draftStatus]}
                  </StatusBadge>
                  {selectedTriage?.promotedToConsortium ? (
                    <Badge variant="outline" className="text-[10px] text-primary">
                      Promoted to Consortium
                    </Badge>
                  ) : null}
                </div>

                <div className="space-y-1.5 rounded-md border bg-muted/30 p-3 text-xs">
                  <p className="font-medium text-foreground">Signal Detail</p>
                  <p className="whitespace-normal text-muted-foreground">
                    {selectedSignal.detail}
                  </p>
                  <p className="whitespace-normal pt-1 font-mono text-[11px] text-foreground">
                    {selectedSignal.evidence}
                  </p>
                </div>

                {selectedTriage ? (
                  <div className="rounded-md border border-border/80 bg-card p-3 text-[11px] text-muted-foreground">
                    Last updated by{" "}
                    <span className="font-medium text-foreground">
                      {selectedTriage.updatedBy}
                    </span>{" "}
                    on {formatUtcDateTime(selectedTriage.updatedAt)}
                    {selectedTriage.escalatedAt ? (
                      <div className="mt-0.5">
                        Escalated to tenants: {formatUtcDateTime(selectedTriage.escalatedAt)}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div>
                  <p className="mb-1.5 text-xs font-medium">Affected Tenants</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSignal.tenantIds.map((tid, idx) => (
                      <button
                        key={tid}
                        type="button"
                        className="rounded-md border border-border bg-muted/40 px-2 py-1 text-xs font-medium text-primary hover:bg-muted"
                        onClick={() => {
                          setSelectedSignal(null);
                          navigate("tenant-detail", { id: tid });
                        }}
                      >
                        {selectedSignal.affectedTenants[idx] ?? tid}
                      </button>
                    ))}
                  </div>
                </div>

                {canManage ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleEscalateNow}
                      className="gap-1.5 text-xs"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Escalate to Affected Tenants
                    </Button>
                    <Button
                      size="sm"
                      variant={
                        selectedTriage?.promotedToConsortium ? "outline" : "destructive"
                      }
                      onClick={handlePromoteToConsortium}
                      className="gap-1.5 text-xs"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {selectedTriage?.promotedToConsortium
                        ? "Re-Sync to Consortium"
                        : "Promote to Fraud Consortium"}
                    </Button>
                  </div>
                ) : null}

                <Separator />

                <div>
                  <Label className="text-xs">Triage Decision</Label>
                  <Select
                    value={draftStatus}
                    onValueChange={(v) => setDraftStatus(v as AbuseTriageStatus)}
                    disabled={!canManage}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">Open</SelectItem>
                      <SelectItem value="investigating">Investigating</SelectItem>
                      <SelectItem value="escalated_to_tenant">
                        Escalate to Affected Tenants
                      </SelectItem>
                      <SelectItem value="dismissed">Dismiss (False Positive)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="triage-notes" className="text-xs">
                    Investigator Notes
                  </Label>
                  <Textarea
                    id="triage-notes"
                    rows={4}
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    disabled={!canManage}
                    placeholder="Document cross-tenant account IDs, payout wallet overlaps, or tenant compliance outreach…"
                    className="mt-1"
                  />
                </div>
              </SheetBody>
            ) : null}
            <SheetFooter className="sm:justify-between">
              <Button variant="outline" size="sm" onClick={() => setSelectedSignal(null)}>
                {canManage ? "Cancel" : "Close"}
              </Button>
              {canManage ? (
                <Button size="sm" onClick={handleSaveTriage}>Save Triage Decision</Button>
              ) : null}
            </SheetFooter>
          </SheetContent>
        </Sheet>

        {/* Critical Signal Dismissal Confirmation */}
        <SensitiveActionDialog
          open={dismissTarget !== null}
          onOpenChange={(open) => !open && setDismissTarget(null)}
          actionKey="abuse_signal.critical_dismissed"
          title={`Dismiss Critical Signal ${dismissTarget?.signal.id ?? ""}`}
          consequence="Marks a critical cross-tenant abuse alert as a false positive without further tenant escalation."
          blastRadius={[
            `Affects ${dismissTarget?.signal.affectedTenants.join(", ") || "linked tenants"}`,
            `Evidence: ${dismissTarget?.signal.evidence ?? ""}`,
            "Recorded in Platform Audit with mandatory justification",
          ]}
          requireReason
          onExecute={(reason) => {
            if (!dismissTarget) return;
            const mergedNotes = dismissTarget.notes.trim()
              ? `${dismissTarget.notes.trim()} | Dismissal reason: ${reason}`
              : `Dismissal reason: ${reason}`;
            updateAbuseSignalTriage(
              dismissTarget.signal.id,
              "dismissed",
              mergedNotes,
              user.name,
            );
            toast({
              title: `Dismissed ${dismissTarget.signal.id}`,
              description: "Critical abuse signal marked dismissed with audit reason.",
            });
            setDismissTarget(null);
            setSelectedSignal(null);
          }}
        />
      </PageContent>
    </Page>
  );
}
