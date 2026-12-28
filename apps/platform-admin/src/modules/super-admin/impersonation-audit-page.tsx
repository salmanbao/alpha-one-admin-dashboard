"use client";

/**
 * Impersonation Audit Trail — Terra Operations Control Plane.
 *
 * Merges live console-store impersonation sessions (with `Active` badge and
 * 2FA Force-Terminate) with historical entries, numeric sort values, tenant
 * & operator filters, CSV export, review-note save & clear-flag actions, and
 * cross-links to Tenant View-As, Tenant Detail, and Platform Audit.
 */

import { useEffect, useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
} from "@/components/platform/drawer-parts";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import {
  endImpersonation,
  recordAudit,
  useConsoleStore,
} from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { timeAgo } from "@/hooks/use-countdown";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Flag,
  Lock,
  LogOut,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

const STORAGE_KEY = "pfaas:platform-admin:impersonation-audit";

interface ImpersonationEntry {
  id: string;
  operator: string;
  operatorRole: string;
  targetTenant: string;
  targetTenantId?: string;
  targetAdmin: string;
  action: "impersonate" | "view_as" | "revert" | "session_ended" | "flagged" | "approved";
  duration: string;
  durationMinutes: number;
  timestamp: string;
  timestampMs: number;
  reason: string;
  ticketId?: string;
  status: "normal" | "flagged" | "audited";
  ip: string;
  reviewNote?: string;
  isLive?: boolean;
}

const SEED_BASE_MS = Date.UTC(2026, 11, 25, 9, 0, 0);

const initialEntries: ImpersonationEntry[] = [
  { id: "IMP-001", operator: "Alex Morgan", operatorRole: "super-admin", targetTenant: "Alpha Capital", targetTenantId: "tenant-alpha", targetAdmin: "sarah@alphacapital.com", action: "impersonate", duration: "12m", durationMinutes: 12, timestamp: "15m ago", timestampMs: SEED_BASE_MS - 15 * 60_000, reason: "Investigate payout workflow", status: "normal", ip: "192.168.1.1" },
  { id: "IMP-002", operator: "Marcus Vance", operatorRole: "super-admin", targetTenant: "Beta Trading", targetTenantId: "tenant-beta", targetAdmin: "tom@betatrading.io", action: "view_as", duration: "8m", durationMinutes: 8, timestamp: "1h ago", timestampMs: SEED_BASE_MS - 60 * 60_000, reason: "Verify dashboard configuration", status: "normal", ip: "10.0.0.42" },
  { id: "IMP-003", operator: "Sarah Chen", operatorRole: "super-admin", targetTenant: "Gamma Futures", targetTenantId: "tenant-gamma", targetAdmin: "linda@gammafutures.com", action: "impersonate", duration: "23m", durationMinutes: 23, timestamp: "2h ago", timestampMs: SEED_BASE_MS - 2 * 3_600_000, reason: "Review KYC queue", status: "flagged", ip: "203.0.113.5" },
  { id: "IMP-004", operator: "Tom Harper", operatorRole: "super-admin", targetTenant: "Gamma Futures", targetTenantId: "tenant-gamma", targetAdmin: "linda@gammafutures.com", action: "revert", duration: "35m", durationMinutes: 35, timestamp: "3h ago", timestampMs: SEED_BASE_MS - 3 * 3_600_000, reason: "Completed configuration review", status: "normal", ip: "198.51.100.1" },
  { id: "IMP-005", operator: "Lisa Park", operatorRole: "super-admin", targetTenant: "Alpha Capital", targetTenantId: "tenant-alpha", targetAdmin: "sarah@alphacapital.com", action: "impersonate", duration: "4h 12m", durationMinutes: 252, timestamp: "1d ago", timestampMs: SEED_BASE_MS - 24 * 3_600_000, reason: "Emergency payout investigation", status: "audited", ip: "192.168.1.1", reviewNote: "Verified emergency payout incident ticket #INC-882." },
  { id: "IMP-006", operator: "James Wright", operatorRole: "prop-admin", targetTenant: "Beta Trading", targetTenantId: "tenant-beta", targetAdmin: "tom@betatrading.io", action: "flagged", duration: "2m", durationMinutes: 2, timestamp: "1d ago", timestampMs: SEED_BASE_MS - 26 * 3_600_000, reason: "Privilege escalation attempt detected", status: "flagged", ip: "45.33.22.11" },
  { id: "IMP-007", operator: "Alex Morgan", operatorRole: "super-admin", targetTenant: "Gamma Futures", targetTenantId: "tenant-gamma", targetAdmin: "linda@gammafutures.com", action: "session_ended", duration: "18m", durationMinutes: 18, timestamp: "2d ago", timestampMs: SEED_BASE_MS - 48 * 3_600_000, reason: "Session terminated by operator", status: "normal", ip: "192.168.1.1" },
  { id: "IMP-008", operator: "Platform System", operatorRole: "system", targetTenant: "All tenants", targetAdmin: "—", action: "approved", duration: "—", durationMinutes: 0, timestamp: "3d ago", timestampMs: SEED_BASE_MS - 72 * 3_600_000, reason: "Automated impersonation audit completed. All sessions nominal.", status: "normal", ip: "—" },
];

interface PersistedOverrides {
  statusById: Record<string, { status: ImpersonationEntry["status"]; reviewNote?: string }>;
  added: ImpersonationEntry[];
}

function loadOverrides(): PersistedOverrides {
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

function formatMinutes(mins: number): string {
  if (mins <= 0) return "<1m";
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function ImpersonationAuditPage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const { impersonations: liveImpersonations } = useConsoleStore();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canReviewImpersonation =
    !isReadOnly && can(["*", "platform.audit.*", "platform.security.manage"], user);
  const canReadAudit = can(["*", "platform.audit.read"], user);

  const {
    data: baseEntries = [],
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => initialEntries, { delayMs: 280 }), []);

  const [statusFilter, setStatusFilter] = useState<"all" | ImpersonationEntry["status"]>("all");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [operatorFilter, setOperatorFilter] = useState("all");
  const [overrides, setOverrides] = useState<PersistedOverrides>({ statusById: {}, added: [] });
  const [selectedEntry, setSelectedEntry] = useState<ImpersonationEntry | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [terminateTarget, setTerminateTarget] = useState<ImpersonationEntry | null>(null);

  useEffect(() => {
    setOverrides(loadOverrides());
  }, []);

  const persistOverrides = (next: PersistedOverrides) => {
    setOverrides(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore quota */
      }
    }
  };

  const nowMs = Date.now();

  const liveEntries = useMemo<ImpersonationEntry[]>(() => {
    return liveImpersonations.map((imp) => {
      const endMs = imp.endedAt ?? nowMs;
      const mins = Math.max(0, Math.round((endMs - imp.startedAt) / 60_000));
      return {
        id: imp.id,
        operator: imp.startedBy.name,
        operatorRole: "super-admin",
        targetTenant: imp.tenantName,
        targetTenantId: imp.tenantId,
        targetAdmin: imp.persona?.name ?? "Tenant persona",
        action: imp.endedAt ? "session_ended" : "view_as",
        duration: imp.endedAt ? formatMinutes(mins) : `${formatMinutes(mins)} (live)`,
        durationMinutes: mins,
        timestamp: timeAgo(imp.startedAt, nowMs),
        timestampMs: imp.startedAt,
        reason: imp.reason || "View-As session initiated from console",
        ticketId: imp.ticketId,
        status: "normal",
        ip: "console-session",
        isLive: !imp.endedAt,
      };
    });
  }, [liveImpersonations, nowMs]);

  const entries = useMemo(() => {
    const combined = [...liveEntries, ...overrides.added, ...baseEntries];
    return combined
      .map((e) => {
        const ov = overrides.statusById[e.id];
        return ov ? { ...e, status: ov.status, reviewNote: ov.reviewNote ?? e.reviewNote } : e;
      })
      .sort((a, b) => b.timestampMs - a.timestampMs);
  }, [liveEntries, baseEntries, overrides]);

  const tenantFilterOptions = useMemo(
    () => Array.from(new Set(entries.map((e) => e.targetTenant))).sort(),
    [entries],
  );
  const operatorFilterOptions = useMemo(
    () => Array.from(new Set(entries.map((e) => e.operator))).sort(),
    [entries],
  );

  const filtered = useMemo(
    () =>
      entries.filter(
        (e) =>
          (statusFilter === "all" || e.status === statusFilter) &&
          (tenantFilter === "all" || e.targetTenant === tenantFilter) &&
          (operatorFilter === "all" || e.operator === operatorFilter),
      ),
    [entries, statusFilter, tenantFilter, operatorFilter],
  );

  const flagged = entries.filter((e) => e.status === "flagged").length;
  const audited = entries.filter((e) => e.status === "audited").length;
  const liveCount = entries.filter((e) => e.isLive).length;
  const totalSessions = entries.filter(
    (e) => e.action === "impersonate" || e.action === "view_as",
  ).length;
  const avgDurationMinutes = useMemo(() => {
    const withDur = entries.filter((e) => e.durationMinutes > 0);
    if (withDur.length === 0) return 0;
    return Math.round(withDur.reduce((acc, e) => acc + e.durationMinutes, 0) / withDur.length);
  }, [entries]);

  const statusTone = (s: ImpersonationEntry["status"]) =>
    s === "flagged" ? "danger" : s === "audited" ? "warning" : "success";

  const openInspector = (entry: ImpersonationEntry) => {
    setSelectedEntry(entry);
    setReviewNote(entry.reviewNote ?? "");
  };

  const updateSessionStatus = (
    entry: ImpersonationEntry,
    nextStatus: ImpersonationEntry["status"],
    auditAction: string,
    toastTitle: string,
  ) => {
    if (!canReviewImpersonation) return;
    const trimmed = reviewNote.trim();
    const nextOverrides: PersistedOverrides = {
      ...overrides,
      statusById: {
        ...overrides.statusById,
        [entry.id]: { status: nextStatus, reviewNote: trimmed || entry.reviewNote },
      },
    };
    persistOverrides(nextOverrides);
    recordAudit({
      actor: user.name,
      action: auditAction,
      target: entry.id,
      tenantId: entry.targetTenantId,
      severity: nextStatus === "flagged" ? "warning" : "info",
      detail: `${entry.id} (${entry.operator} on ${entry.targetTenant}) set to ${nextStatus}${trimmed ? `: ${trimmed}` : "."}`,
    });
    toast({
      title: toastTitle,
      description: `${entry.id} status updated to ${nextStatus}.`,
    });
    setSelectedEntry({ ...entry, status: nextStatus, reviewNote: trimmed || entry.reviewNote });
  };

  const saveNoteOnly = (entry: ImpersonationEntry) => {
    if (!canReviewImpersonation) return;
    const trimmed = reviewNote.trim();
    const nextOverrides: PersistedOverrides = {
      ...overrides,
      statusById: {
        ...overrides.statusById,
        [entry.id]: { status: entry.status, reviewNote: trimmed },
      },
    };
    persistOverrides(nextOverrides);
    recordAudit({
      actor: user.name,
      action: "security.impersonation_note_saved",
      target: entry.id,
      tenantId: entry.targetTenantId,
      severity: "info",
      detail: `Saved review note on ${entry.id}: ${trimmed || "(cleared)"}`,
    });
    toast({
      title: "Review note saved",
      description: `Updated note for ${entry.id}.`,
    });
    setSelectedEntry({ ...entry, reviewNote: trimmed });
  };

  const handleAuditNow = () => {
    if (!canReviewImpersonation) return;
    const sweepId = `IMP-AUD-${String(overrides.added.length + 1).padStart(3, "0")}`;
    const sweepEntry: ImpersonationEntry = {
      id: sweepId,
      operator: user.name,
      operatorRole: user.roles[0] ?? "super-admin",
      targetTenant: "All tenants",
      targetAdmin: "—",
      action: "approved",
      duration: "—",
      durationMinutes: 0,
      timestamp: "Just now",
      timestampMs: Date.now(),
      reason: `Manual impersonation audit pass completed (${flagged} flagged, ${liveCount} active).`,
      status: "audited",
      ip: "console-session",
    };
    persistOverrides({
      ...overrides,
      added: [sweepEntry, ...overrides.added],
    });
    recordAudit({
      actor: user.name,
      action: "security.impersonation_sweep",
      target: sweepId,
      severity: flagged > 0 ? "warning" : "info",
      detail: `Ran impersonation audit sweep across ${entries.length} records (${flagged} flagged, ${liveCount} live).`,
    });
    toast({
      title: "Audit sweep completed",
      description: `${entries.length} sessions checked · ${flagged} flagged item${flagged === 1 ? "" : "s"} awaiting review.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Session ID", value: (e) => e.id },
        { key: "operator", header: "Operator", value: (e) => e.operator },
        { key: "operatorRole", header: "Role", value: (e) => e.operatorRole },
        { key: "targetTenant", header: "Target Tenant", value: (e) => e.targetTenant },
        { key: "targetAdmin", header: "Target Persona", value: (e) => e.targetAdmin },
        { key: "action", header: "Action", value: (e) => e.action },
        { key: "durationMinutes", header: "Duration (min)", value: (e) => e.durationMinutes },
        { key: "status", header: "Status", value: (e) => (e.isLive ? "active" : e.status) },
        { key: "ticketId", header: "Ticket", value: (e) => e.ticketId ?? "" },
        { key: "reason", header: "Reason", value: (e) => e.reason },
        { key: "reviewNote", header: "Review Note", value: (e) => e.reviewNote ?? "" },
        { key: "timestamp", header: "Timestamp", value: (e) => new Date(e.timestampMs).toISOString() },
      ],
      `impersonation-audit-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "security.impersonation_audit_exported",
      target: "impersonation-audit",
      severity: "info",
      detail: `Exported ${filtered.length} impersonation audit record(s) to CSV.`,
    });
  };

  const resolveTenantId = (entry: ImpersonationEntry): string | undefined => {
    if (entry.targetTenantId && tenants.some((t) => t.id === entry.targetTenantId)) {
      return entry.targetTenantId;
    }
    return tenants.find((t) => t.name === entry.targetTenant)?.id;
  };

  const columns: Column<ImpersonationEntry>[] = [
    {
      key: "operator",
      header: "Session & Operator",
      sortValue: (e) => e.operator,
      cell: (e) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-foreground">{e.operator}</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {e.id}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">{e.operatorRole}</p>
        </div>
      ),
    },
    {
      key: "targetTenant",
      header: "Target",
      sortValue: (e) => e.targetTenant,
      cell: (e) => (
        <div className="min-w-0">
          <p className="text-xs font-medium text-foreground">{e.targetTenant}</p>
          <p className="truncate font-mono text-[11px] text-muted-foreground">{e.targetAdmin}</p>
        </div>
      ),
    },
    {
      key: "action",
      header: "Action",
      sortValue: (e) => e.action,
      cell: (e) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className="text-[10px] capitalize">
            {e.action.replace(/_/g, " ")}
          </Badge>
          {e.isLive ? <StatusBadge tone="warning">Active</StatusBadge> : null}
        </div>
      ),
    },
    {
      key: "durationMinutes",
      header: "Duration",
      sortValue: (e) => e.durationMinutes,
      cell: (e) => <span className="font-mono text-xs tabular-nums">{e.duration}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (e) => e.status,
      cell: (e) => <StatusBadge tone={statusTone(e.status)}>{e.status}</StatusBadge>,
    },
    {
      key: "timestampMs",
      header: "Time",
      sortValue: (e) => e.timestampMs,
      cell: (e) => (
        <span className="text-xs text-muted-foreground tabular-nums">{e.timestamp}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (e) => (
        <div className="flex items-center gap-1">
          {e.isLive && canReviewImpersonation ? (
            <Button
              size="sm"
              variant="destructive"
              className="h-7 px-2 text-xs"
              onClick={(ev) => {
                ev.stopPropagation();
                setTerminateTarget(e);
              }}
            >
              <LogOut className="me-1 h-3 w-3" /> Terminate
            </Button>
          ) : null}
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
        </div>
      ),
    },
  ];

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
                  liveCount > 0 || flagged > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    liveCount > 0 || flagged > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {liveCount > 0
                  ? `${liveCount} active impersonation session${liveCount === 1 ? "" : "s"}`
                  : flagged > 0
                    ? `${flagged} flagged session${flagged === 1 ? "" : "s"} awaiting review`
                    : "All impersonation sessions nominal"}
              </span>
              {!canReviewImpersonation ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Impersonation Audit Trail
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Unified log of live and historical View-As sessions with operator attribution, justification, duration telemetry, and 2FA force-termination controls.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("tenant-view-as")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5" /> Tenant View-As
            </Button>
            {canReadAudit ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("platform-audit")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                Platform Audit
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
            {canReviewImpersonation ? (
              <Button
                size="sm"
                onClick={handleAuditNow}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Shield className="h-3.5 w-3.5" /> Audit Now
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={entries.length > 0}
          loadingLabel="Loading impersonation history…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Impersonation audit metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                statusFilter === "all" ? "border-border/80" : "border-border/80 opacity-85",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Sessions</span>
                <UserCheck className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {totalSessions}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {liveCount} live now · {entries.length} total records
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === "flagged" ? "all" : "flagged"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                statusFilter === "flagged" ? "border-rose-500 ring-1 ring-rose-500/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Flagged</span>
                <AlertTriangle
                  className={cn(
                    "h-4 w-4 shrink-0",
                    flagged > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {flagged}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click to filter flagged reviews
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === "audited" ? "all" : "audited"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                statusFilter === "audited" ? "border-amber-500 ring-1 ring-amber-500/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Audited</span>
                <Shield className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {audited}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Signed off by reviewer
              </p>
            </button>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Avg Duration</span>
                <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatMinutes(avgDurationMinutes)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Computed from live + historical sessions
              </p>
            </div>
          </section>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <span className="text-sm font-medium">Impersonation &amp; View-As Log</span>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={tenantFilter} onValueChange={setTenantFilter}>
                    <SelectTrigger className="h-8 w-[160px] text-xs" aria-label="Filter by tenant">
                      <SelectValue placeholder="All tenants" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All tenants</SelectItem>
                      {tenantFilterOptions.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={operatorFilter} onValueChange={setOperatorFilter}>
                    <SelectTrigger className="h-8 w-[160px] text-xs" aria-label="Filter by operator">
                      <SelectValue placeholder="All operators" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All operators</SelectItem>
                      {operatorFilterOptions.map((op) => (
                        <SelectItem key={op} value={op}>
                          {op}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex flex-wrap items-center gap-1">
                    {(["all", "flagged", "audited", "normal"] as const).map((status) => (
                      <Button
                        key={status}
                        size="sm"
                        variant={statusFilter === status ? "default" : "outline"}
                        onClick={() => setStatusFilter(status)}
                        className="h-8 px-2.5 text-xs capitalize"
                      >
                        {status}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <DataTable
                  columns={columns}
                  data={filtered}
                  rowKey={(e) => e.id}
                  onRowClick={openInspector}
                  pageSize={10}
                  searchableText={(e) =>
                    `${e.id} ${e.operator} ${e.targetTenant} ${e.targetAdmin} ${e.reason} ${e.ticketId ?? ""}`
                  }
                  searchPlaceholder="Search ID, operator, tenant, persona, or reason…"
                  emptyTitle="No matching impersonation sessions"
                  emptyDescription="Try clearing the status, tenant, or operator filters."
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Audit Policy</span>
            </CardHeader>
            <CardContent className="grid gap-2 text-xs sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border p-2.5">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Single-operator start
                </span>
                <span className="font-medium">2FA + justification logged</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border p-2.5">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  Flagged sessions
                </span>
                <span className="font-medium tabular-nums">{flagged} pending review</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border p-2.5">
                <span className="flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  Audit retention
                </span>
                <span className="font-medium">180 days</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border p-2.5">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                  Session timeout
                </span>
                <span className="font-medium">15 min renewable (24h max)</span>
              </div>
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Session Inspector Sheet */}
      <Sheet open={selectedEntry !== null} onOpenChange={(o) => { if (!o) setSelectedEntry(null); }}>
        <SheetContent size="lg">
          <SheetHeader>
            <SheetTitle className="flex flex-wrap items-center gap-2">
              <span>Impersonation Session</span>
              {selectedEntry ? (
                <Badge variant="outline" className="font-mono text-xs">
                  {selectedEntry.id}
                </Badge>
              ) : null}
              {selectedEntry?.isLive ? <StatusBadge tone="warning">Active</StatusBadge> : null}
              {selectedEntry ? (
                <DrawerCopyButton
                  value={selectedEntry.id}
                  label="Copy ID"
                  toastTitle="Session ID copied"
                  variant="ghost"
                  className="h-6 px-1.5 text-[10px]"
                />
              ) : null}
            </SheetTitle>
            <SheetDescription>
              Inspect operator context, source IP, linked tenant, and review disposition.
            </SheetDescription>
          </SheetHeader>
          {selectedEntry ? (
            <>
              <SheetBody className="space-y-4">
                {!canReviewImpersonation ? (
                  <DrawerReadOnlyNotice message="Read-only access — saving review notes, flagging sessions, or terminating live impersonations requires security review permission." />
                ) : null}
              <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Operator</p>
                  <p className="text-sm font-semibold">{selectedEntry.operator}</p>
                  <p className="text-[11px] text-muted-foreground">{selectedEntry.operatorRole}</p>
                </div>
                <StatusBadge tone={statusTone(selectedEntry.status)}>
                  {selectedEntry.status}
                </StatusBadge>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Target Tenant</p>
                  <p className="mt-0.5 font-medium">{selectedEntry.targetTenant}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Target Persona</p>
                  <p className="mt-0.5 break-all font-mono">{selectedEntry.targetAdmin}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Duration</p>
                  <p className="mt-0.5 font-mono tabular-nums">{selectedEntry.duration}</p>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-muted-foreground">Source IP</p>
                    <DrawerCopyButton
                      value={selectedEntry.ip}
                      iconOnly
                      variant="ghost"
                      toastTitle="Source IP copied"
                      className="h-5 w-5"
                    />
                  </div>
                  <p className="mt-0.5 font-mono">{selectedEntry.ip}</p>
                </div>
                {selectedEntry.ticketId ? (
                  <div className="col-span-2">
                    <p className="text-muted-foreground">Ticket Reference</p>
                    <p className="mt-0.5 font-mono">{selectedEntry.ticketId}</p>
                  </div>
                ) : null}
              </div>

              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Declared Reason</p>
                <p className="rounded-md border bg-card p-3 text-xs">{selectedEntry.reason}</p>
              </div>

              <div className="flex flex-wrap gap-2">
                {resolveTenantId(selectedEntry) ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => {
                      const tid = resolveTenantId(selectedEntry);
                      setSelectedEntry(null);
                      if (tid) navigate("tenant-detail", { tenantId: tid });
                    }}
                  >
                    <ExternalLink className="me-1 h-3 w-3" /> Open Tenant Detail
                  </Button>
                ) : null}
                {canReadAudit ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => {
                      setSelectedEntry(null);
                      navigate("platform-audit");
                    }}
                  >
                    Platform Audit
                  </Button>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="imp-review-note">Review Note</Label>
                <Textarea
                  id="imp-review-note"
                  rows={3}
                  disabled={!canReviewImpersonation}
                  placeholder={
                    canReviewImpersonation
                      ? "Record verification ticket, anomaly disposition, or sign-off notes…"
                      : "No review note recorded."
                  }
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                />
              </div>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedEntry(null)}>
                  Close
                </Button>
                {canReviewImpersonation ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedEntry.isLive ? (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => setTerminateTarget(selectedEntry)}
                      >
                        <LogOut className="me-1 h-3.5 w-3.5" /> Force Terminate
                      </Button>
                    ) : null}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => saveNoteOnly(selectedEntry)}
                    >
                      <Save className="me-1 h-3.5 w-3.5" /> Save Review Note
                    </Button>
                    {selectedEntry.status === "flagged" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          updateSessionStatus(
                            selectedEntry,
                            "normal",
                            "security.impersonation_flag_cleared",
                            "Flag cleared",
                          )
                        }
                      >
                        <RotateCcw className="me-1 h-3.5 w-3.5" /> Clear Flag
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          updateSessionStatus(
                            selectedEntry,
                            "flagged",
                            "security.impersonation_flagged",
                            "Session flagged for review",
                          )
                        }
                      >
                        <Flag className="me-1 h-3.5 w-3.5" /> Flag
                      </Button>
                    )}
                    {selectedEntry.status !== "audited" ? (
                      <Button
                        size="sm"
                        onClick={() =>
                          updateSessionStatus(
                            selectedEntry,
                            "audited",
                            "security.impersonation_audited",
                            "Session marked audited",
                          )
                        }
                      >
                        <CheckCircle2 className="me-1 h-3.5 w-3.5" /> Mark Audited
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* 2FA Step-Up for Force-Terminate */}
      <TwoFactorDialog
        open={terminateTarget !== null}
        onOpenChange={(o) => { if (!o) setTerminateTarget(null); }}
        title="Force-terminate live impersonation"
        description={
          terminateTarget
            ? `Immediately revoke ${terminateTarget.operator}'s active View-As session on ${terminateTarget.targetTenant}?`
            : undefined
        }
        submitLabel="Verify & terminate"
        onVerify={(code) => {
          if (code === "000000") return Promise.reject(new Error("Invalid code. Please try again."));
          if (terminateTarget) {
            endImpersonation(terminateTarget.id, "revoked");
            recordAudit({
              actor: user.name,
              action: "security.impersonation_force_terminated",
              target: terminateTarget.id,
              tenantId: terminateTarget.targetTenantId,
              severity: "critical",
              detail: `Force-terminated active View-As session for ${terminateTarget.operator} on ${terminateTarget.targetTenant}.`,
            });
            toast({
              title: "Session terminated",
              description: `${terminateTarget.operator}'s View-As session on ${terminateTarget.targetTenant} was revoked.`,
              variant: "destructive",
            });
            if (selectedEntry?.id === terminateTarget.id) setSelectedEntry(null);
          }
          setTerminateTarget(null);
          return undefined;
        }}
      />
    </Page>
  );
}
