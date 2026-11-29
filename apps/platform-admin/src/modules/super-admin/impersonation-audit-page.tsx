"use client";

import { useEffect, useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { recordAudit } from "@/lib/platform/console-store";
import { Eye, Clock, Shield, AlertTriangle, CheckCircle2, UserCheck, Flag } from "lucide-react";
import { toast } from "@/hooks/use-toast";

const STORAGE_KEY = "pfaas:platform-admin:impersonation-audit";

interface ImpersonationEntry {
  id: string;
  operator: string;
  operatorRole: string;
  targetTenant: string;
  targetAdmin: string;
  action: "impersonate" | "view_as" | "revert" | "session_ended" | "flagged" | "approved";
  duration: string;
  timestamp: string;
  reason: string;
  status: "normal" | "flagged" | "audited";
  ip: string;
  reviewNote?: string;
}

const initialEntries: ImpersonationEntry[] = [
  { id: "IMP-001", operator: "Alex Morgan", operatorRole: "super-admin", targetTenant: "Alpha Capital", targetAdmin: "sarah@alphacapital.com", action: "impersonate", duration: "12m", timestamp: "15m ago", reason: "Investigate payout workflow", status: "normal", ip: "192.168.1.1" },
  { id: "IMP-002", operator: "Marcus Vance", operatorRole: "super-admin", targetTenant: "Beta Trading", targetAdmin: "tom@betatrading.io", action: "view_as", duration: "8m", timestamp: "1h ago", reason: "Verify dashboard configuration", status: "normal", ip: "10.0.0.42" },
  { id: "IMP-003", operator: "Sarah Chen", operatorRole: "super-admin", targetTenant: "Gamma Futures", targetAdmin: "linda@gammafutures.com", action: "impersonate", duration: "23m", timestamp: "2h ago", reason: "Review KYC queue", status: "flagged", ip: "203.0.113.5" },
  { id: "IMP-004", operator: "Tom Harper", operatorRole: "super-admin", targetTenant: "Gamma Futures", targetAdmin: "linda@gammafutures.com", action: "revert", duration: "35m", timestamp: "3h ago", reason: "Completed configuration review", status: "normal", ip: "198.51.100.1" },
  { id: "IMP-005", operator: "Lisa Park", operatorRole: "super-admin", targetTenant: "Alpha Capital", targetAdmin: "sarah@alphacapital.com", action: "impersonate", duration: "4h 12m", timestamp: "1d ago", reason: "Emergency payout investigation", status: "audited", ip: "192.168.1.1", reviewNote: "Verified emergency payout incident ticket #INC-882." },
  { id: "IMP-006", operator: "James Wright", operatorRole: "prop-admin", targetTenant: "Beta Trading", targetAdmin: "tom@betatrading.io", action: "flagged", duration: "2m", timestamp: "1d ago", reason: "Privilege escalation attempt detected", status: "flagged", ip: "45.33.22.11" },
  { id: "IMP-007", operator: "Alex Morgan", operatorRole: "super-admin", targetTenant: "Gamma Futures", targetAdmin: "linda@gammafutures.com", action: "session_ended", duration: "18m", timestamp: "2d ago", reason: "Session terminated by operator", status: "normal", ip: "192.168.1.1" },
  { id: "IMP-008", operator: "Platform System", operatorRole: "system", targetTenant: "All tenants", targetAdmin: "—", action: "approved", duration: "—", timestamp: "3d ago", reason: "Automated impersonation audit completed. All sessions nominal.", status: "normal", ip: "—" },
];

function loadOverrides(): {
  statusById: Record<string, { status: ImpersonationEntry["status"]; reviewNote?: string }>;
  added: ImpersonationEntry[];
} {
  if (typeof window === "undefined") return { statusById: {}, added: [] };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { statusById: {}, added: [] };
    const parsed = JSON.parse(raw);
    return {
      statusById: parsed?.statusById ?? {},
      added: Array.isArray(parsed?.added) ? parsed.added : [],
    };
  } catch {
    return { statusById: {}, added: [] };
  }
}

export function ImpersonationAuditPage() {
  const {
    data: baseEntries = [],
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => initialEntries, { delayMs: 320 }), []);
  const [search, setSearch] = useState("");
  const [overrides, setOverrides] = useState<{
    statusById: Record<string, { status: ImpersonationEntry["status"]; reviewNote?: string }>;
    added: ImpersonationEntry[];
  }>({ statusById: {}, added: [] });
  const [selectedEntry, setSelectedEntry] = useState<ImpersonationEntry | null>(null);
  const [reviewNote, setReviewNote] = useState("");

  useEffect(() => {
    setOverrides(loadOverrides());
  }, []);

  const persistOverrides = (next: typeof overrides) => {
    setOverrides(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore quota */
      }
    }
  };

  const entries = useMemo(() => {
    return [...overrides.added, ...baseEntries].map((e) => {
      const ov = overrides.statusById[e.id];
      return ov ? { ...e, status: ov.status, reviewNote: ov.reviewNote ?? e.reviewNote } : e;
    });
  }, [baseEntries, overrides]);

  const filtered = entries.filter((e) => {
    const q = search.toLowerCase();
    return !search || e.operator.toLowerCase().includes(q) || e.targetTenant.toLowerCase().includes(q) || e.targetAdmin.toLowerCase().includes(q) || e.id.toLowerCase().includes(q);
  });

  const flagged = entries.filter((e) => e.status === "flagged").length;
  const audited = entries.filter((e) => e.status === "audited").length;
  const totalSessions = entries.filter((e) => e.action === "impersonate" || e.action === "view_as").length;

  const statusTone = (s: ImpersonationEntry["status"]) => s === "flagged" ? "danger" : s === "audited" ? "warning" : "success";

  const openInspector = (entry: ImpersonationEntry) => {
    setSelectedEntry(entry);
    setReviewNote(entry.reviewNote ?? "");
  };

  const updateSessionStatus = (entry: ImpersonationEntry, nextStatus: ImpersonationEntry["status"]) => {
    const trimmed = reviewNote.trim();
    const nextOverrides = {
      ...overrides,
      statusById: {
        ...overrides.statusById,
        [entry.id]: { status: nextStatus, reviewNote: trimmed || entry.reviewNote },
      },
    };
    persistOverrides(nextOverrides);
    recordAudit({
      actor: "Console operator",
      action: nextStatus === "audited" ? "security.impersonation_audited" : "security.impersonation_flagged",
      target: entry.id,
      severity: nextStatus === "flagged" ? "warning" : "info",
      detail: `${entry.id} (${entry.operator} → ${entry.targetTenant}) marked ${nextStatus}${trimmed ? `: ${trimmed}` : "."}`,
    });
    toast({
      title: nextStatus === "audited" ? "Session marked audited" : "Session flagged for review",
      description: `${entry.id} status updated to ${nextStatus}.`,
    });
    setSelectedEntry(null);
  };

  const handleAuditNow = () => {
    const sweepId = `IMP-AUD-${String(overrides.added.length + 1).padStart(3, "0")}`;
    const flaggedCount = entries.filter((e) => e.status === "flagged").length;
    const sweepEntry: ImpersonationEntry = {
      id: sweepId,
      operator: "Console operator",
      operatorRole: "super-admin",
      targetTenant: "All tenants",
      targetAdmin: "—",
      action: "approved",
      duration: "—",
      timestamp: "Just now",
      reason: `Manual impersonation audit pass completed (${flaggedCount} flagged session${flaggedCount === 1 ? "" : "s"} queued).`,
      status: "audited",
      ip: "console-session",
    };
    persistOverrides({
      ...overrides,
      added: [sweepEntry, ...overrides.added],
    });
    recordAudit({
      actor: "Console operator",
      action: "security.impersonation_sweep",
      target: sweepId,
      severity: flaggedCount > 0 ? "warning" : "info",
      detail: `Ran impersonation audit sweep across ${entries.length} records (${flaggedCount} flagged).`,
    });
    toast({
      title: "Audit sweep completed",
      description: `${entries.length} sessions checked · ${flaggedCount} flagged item${flaggedCount === 1 ? "" : "s"} awaiting review.`,
    });
  };

  const columns: Column<ImpersonationEntry>[] = [
    { key: "id", header: "ID", cell: (e) => <Badge variant="outline" className="text-[9px] font-mono">{e.id}</Badge>, sortValue: (e) => e.id },
    { key: "operator", header: "Operator", cell: (e) => <span className="font-medium">{e.operator}</span>, sortValue: (e) => e.operator },
    { key: "operatorRole", header: "Role", cell: (e) => <Badge variant="outline" className="text-[9px]">{e.operatorRole}</Badge>, sortValue: (e) => e.operatorRole },
    { key: "targetTenant", header: "Target Tenant", cell: (e) => <span className="text-xs">{e.targetTenant}</span>, sortValue: (e) => e.targetTenant },
    { key: "targetAdmin", header: "Target Admin", cell: (e) => <span className="text-xs font-mono">{e.targetAdmin}</span>, sortValue: (e) => e.targetAdmin },
    { key: "action", header: "Action", cell: (e) => <Badge variant="outline" className="text-[9px] capitalize">{e.action.replace(/_/g, " ")}</Badge>, sortValue: (e) => e.action },
    { key: "duration", header: "Duration", cell: (e) => <span className="text-xs tabular-nums">{e.duration}</span>, sortValue: (e) => e.duration },
    { key: "reason", header: "Reason", cell: (e) => <span className="text-xs text-muted-foreground">{e.reason}</span> },
    { key: "status", header: "Status", cell: (e) => <StatusBadge tone={statusTone(e.status)}>{e.status}</StatusBadge>, sortValue: (e) => e.status },
    { key: "timestamp", header: "Time", cell: (e) => <span className="text-xs text-muted-foreground tabular-nums">{e.timestamp}</span>, sortValue: (e) => e.timestamp },
    {
      key: "inspect",
      header: "",
      cell: (e) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          onClick={(ev) => {
            ev.stopPropagation();
            openInspector(e);
          }}
        >
          Inspect
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Impersonation Audit Trail"
        description="All tenant impersonation and view-as sessions with operator, target, duration, and audit status."
        icon={Eye}
        actions={
          <Button size="sm" variant="outline" onClick={handleAuditNow}>
            <Shield className="mr-1 h-4 w-4" /> Audit Now
          </Button>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={entries.length > 0}
          loadingLabel="Loading impersonation history…"
        >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Total Sessions" value={totalSessions} icon={UserCheck} />
          <MetricCard label="Flagged" value={flagged} icon={AlertTriangle} tone="negative" />
          <MetricCard label="Audited" value={audited} icon={Shield} tone="warning" />
          <MetricCard label="Avg Duration" value="18m" icon={Clock} />
        </div>

        <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground dark:bg-muted/10">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <Shield className="h-4 w-4" /> Impersonation Audit: All sessions logged with &quot;impersonated by&quot; flag
          </div>
          <p className="mt-1 tabular-nums">{entries.length} entries · {totalSessions} operator sessions · Click any session row to inspect metadata or complete review sign-off.</p>
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search operator, tenant, admin…" className="flex-1" />
          </div>

          {filtered.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center">
                <Eye className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm font-medium">No impersonation sessions found</p>
                <p className="text-xs text-muted-foreground mt-1">Try a different search term.</p>
              </CardContent>
            </Card>
          ) : (
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(e) => e.id}
              onRowClick={openInspector}
              pageSize={10}
              searchableText={(e) => `${e.operator} ${e.targetTenant} ${e.targetAdmin} ${e.reason}`}
              searchPlaceholder="Search impersonation log…"
              emptyTitle="No entries"
              emptyDescription="Impersonation sessions will appear here."
            />
          )}
        </div>

        <Card>
          <CardHeader className="pb-2"><span className="text-sm font-medium">Audit Policy</span></CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-emerald-500" /> Single-operator start</span>
              <span className="font-medium">Every action audit-logged</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1"><AlertTriangle className="h-3 w-3 text-amber-500" /> Flagged sessions</span>
              <span className="font-medium tabular-nums">{flagged} pending review</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1"><Shield className="h-3 w-3 text-sky-500" /> Audit retention</span>
              <span className="font-medium">180 days</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> Session timeout</span>
              <span className="font-medium">24h inactivity</span>
            </div>
          </CardContent>
        </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Session Inspector Sheet */}
      <Sheet open={selectedEntry !== null} onOpenChange={(o) => { if (!o) setSelectedEntry(null); }}>
        <SheetContent className="sm:max-w-md overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <span>Impersonation Session</span>
              {selectedEntry ? <Badge variant="outline" className="font-mono text-xs">{selectedEntry.id}</Badge> : null}
            </SheetTitle>
            <SheetDescription>Inspect operator context, source IP, and record security review outcome.</SheetDescription>
          </SheetHeader>
          {selectedEntry ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                <div>
                  <p className="text-xs text-muted-foreground">Operator</p>
                  <p className="text-sm font-semibold">{selectedEntry.operator}</p>
                  <p className="text-[11px] text-muted-foreground">{selectedEntry.operatorRole}</p>
                </div>
                <StatusBadge tone={statusTone(selectedEntry.status)}>{selectedEntry.status}</StatusBadge>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Target Tenant</p>
                  <p className="mt-0.5 font-medium">{selectedEntry.targetTenant}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Target Admin</p>
                  <p className="mt-0.5 font-mono break-all">{selectedEntry.targetAdmin}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Duration</p>
                  <p className="mt-0.5 tabular-nums">{selectedEntry.duration}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Source IP</p>
                  <p className="mt-0.5 font-mono">{selectedEntry.ip}</p>
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Declared Reason</p>
                <p className="rounded-md border bg-card p-3 text-xs">{selectedEntry.reason}</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="imp-review-note">Review Note</Label>
                <Textarea
                  id="imp-review-note"
                  rows={3}
                  placeholder="Record verification ticket, anomaly disposition, or sign-off notes…"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                />
              </div>

              <SheetFooter className="gap-2 pt-2">
                {selectedEntry.status !== "flagged" ? (
                  <Button variant="outline" size="sm" onClick={() => updateSessionStatus(selectedEntry, "flagged")}>
                    <Flag className="mr-1 h-3.5 w-3.5" /> Flag for Review
                  </Button>
                ) : null}
                {selectedEntry.status !== "audited" ? (
                  <Button size="sm" onClick={() => updateSessionStatus(selectedEntry, "audited")}>
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Mark Audited
                  </Button>
                ) : null}
              </SheetFooter>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
