"use client";

/**
 * Security Overview — Terra Operations Control Plane.
 *
 * Powered by persistent `security-store.ts` (WAF deny rules, credential
 * rotation timestamps + fingerprints, ISO-sorted security event stream).
 * Edge WAF blocks/unblocks and credential rotations are 2FA-gated, with
 * optional two-operator Maker-Checker approval for rotations.
 */

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { StatusBadge } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import { initiateApproval, recordAudit } from "@/lib/platform/console-store";
import {
  blockWafIp,
  rotateSecurityCredential,
  unblockWafIp,
  useSecurityStore,
  type SecurityEventItem,
} from "@/lib/platform/security-store";
import { usePlatform, useUserOverrides } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { users as seededUsers } from "@/lib/platform/mock-data";
import { timeAgo } from "@/hooks/use-countdown";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import {
  Ban,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  Undo2,
  Users,
  XCircle,
} from "lucide-react";

interface CredentialRecord {
  id: string;
  name: string;
  status: "Current" | "Expiring (14d)";
  baselineAge: string;
  tone: "success" | "warning";
}

const INITIAL_CREDENTIALS: CredentialRecord[] = [
  { id: "metaapi", name: "MetaApi key", status: "Current", baselineAge: "12 days", tone: "success" },
  { id: "veriff", name: "Veriff key", status: "Current", baselineAge: "45 days", tone: "success" },
  { id: "nowpayments", name: "NOWPayments key", status: "Current", baselineAge: "8 days", tone: "success" },
  { id: "postmark", name: "Postmark key", status: "Current", baselineAge: "30 days", tone: "success" },
  { id: "mt5-ssl", name: "MT5 SSL cert", status: "Expiring (14d)", baselineAge: "351 days", tone: "warning" },
];

type EventFilter = "all" | SecurityEventItem["severity"] | "blocked";

type Pending2FA =
  | { kind: "block"; ip: string; reason: string; ttlHours: number }
  | { kind: "unblock"; ip: string; reason: string }
  | { kind: "rotate_direct"; cred: CredentialRecord; reason: string }
  | { kind: "rotate_approval"; cred: CredentialRecord; reason: string };

const sevTone = (s: SecurityEventItem["severity"]) =>
  s === "critical" ? "danger" : s === "warning" ? "warning" : "info";

const IP_OR_CIDR_RE =
  /^(?:(?:\d{1,3}\.){3}\d{1,3}(?:\/(?:[0-9]|[12][0-9]|3[0-2]))?|[0-9a-fA-F:]+(?:\/(?:[0-9]|[1-9][0-9]|1[01][0-9]|12[0-8]))?)$/;

export function SecurityOverviewPage() {
  const { user, navigate } = usePlatform();
  const overrides = useUserOverrides();
  const { events: rawEvents, blockedRules, rotations } = useSecurityStore();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManageSecurity =
    !isReadOnly && can(["*", "platform.audit.*", "platform.security.manage"], user);
  const canReadAudit = can("platform.audit.read", user);

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 280 }), []);

  const [eventFilter, setEventFilter] = useState<EventFilter>("all");
  const [selectedEvent, setSelectedEvent] = useState<SecurityEventItem | null>(null);
  const [manualBlockOpen, setManualBlockOpen] = useState(false);
  const [blockIpInput, setBlockIpInput] = useState("");
  const [blockReason, setBlockReason] = useState("");
  const [blockTtlHours, setBlockTtlHours] = useState("24");
  const [rotateDialogCred, setRotateDialogCred] = useState<CredentialRecord | null>(null);
  const [rotateReason, setRotateReason] = useState("");
  const [rotateMode, setRotateMode] = useState<"direct" | "two_operator">("direct");
  const [pending2FA, setPending2FA] = useState<Pending2FA | null>(null);

  const events = useMemo(
    () =>
      [...rawEvents].sort(
        (a, b) => Date.parse(b.occurredAtIso) - Date.parse(a.occurredAtIso),
      ),
    [rawEvents],
  );

  const blockedIpSet = useMemo(
    () => new Set(blockedRules.map((r) => r.ip)),
    [blockedRules],
  );

  const mfaStats = useMemo(() => {
    const merged = seededUsers.map((u) => ({ ...u, ...(overrides[u.id] ?? {}) }));
    const operators = merged.filter(
      (u) => u.application === "super-admin" && u.status !== "suspended",
    );
    const operatorsWithMfa = operators.filter((u) => (u.mfa ?? "enabled") === "enabled").length;
    const operatorPct = operators.length > 0 ? Math.round((operatorsWithMfa / operators.length) * 100) : 100;

    const tenantAdmins = merged.filter((u) => u.application === "prop-admin");
    const tenantAdminsWithMfa = tenantAdmins.filter((u) => (u.mfa ?? "enabled") === "enabled").length;
    const tenantPct =
      tenantAdmins.length > 0 ? Math.round((tenantAdminsWithMfa / tenantAdmins.length) * 100) : 100;

    return {
      operatorsTotal: operators.length,
      operatorsWithMfa,
      operatorPct,
      tenantAdminsTotal: tenantAdmins.length,
      tenantAdminsWithMfa,
      tenantPct,
    };
  }, [overrides]);

  const failedLogins = events.filter((e) => e.type === "Failed login").length;
  const suspiciousEvents = events.filter((e) => e.type === "Suspicious login");
  const unblockedSuspicious = suspiciousEvents.filter((e) => !blockedIpSet.has(e.ip));
  const anomalyBlocks = blockedRules.length;
  const lastMfaEvent = events.find((e) => e.type === "MFA challenge");

  const filteredEvents = useMemo(() => {
    if (eventFilter === "all") return events;
    if (eventFilter === "blocked") {
      return events.filter((e) => e.ip !== "—" && blockedIpSet.has(e.ip));
    }
    return events.filter((e) => e.severity === eventFilter);
  }, [events, eventFilter, blockedIpSet]);

  const handleExportCsv = () => {
    exportToCsv(
      filteredEvents,
      [
        { key: "id", header: "ID", value: (e) => e.id },
        { key: "type", header: "Event", value: (e) => e.type },
        { key: "severity", header: "Severity", value: (e) => e.severity },
        { key: "actor", header: "Actor", value: (e) => e.actor },
        { key: "ip", header: "IP", value: (e) => e.ip },
        { key: "detail", header: "Detail", value: (e) => e.detail },
        { key: "occurredAtIso", header: "Occurred At", value: (e) => e.occurredAtIso },
      ],
      `security-events-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "security.events_exported",
      target: "security-overview",
      severity: "info",
      detail: `Exported ${filteredEvents.length} security event(s) to CSV (filter: ${eventFilter}).`,
    });
  };

  const openBlockModal = (prefillIp = "", prefillReason = "") => {
    setBlockIpInput(prefillIp);
    setBlockReason(prefillReason);
    setBlockTtlHours("24");
    setManualBlockOpen(true);
  };

  const submitManualBlock = () => {
    const cleanIp = blockIpInput.trim();
    if (!cleanIp || !IP_OR_CIDR_RE.test(cleanIp)) {
      toast({
        title: "Invalid IP or CIDR",
        description: "Enter a valid IPv4/IPv6 address or CIDR range (e.g. 198.51.100.42 or 203.0.113.0/24).",
        variant: "destructive",
      });
      return;
    }
    if (blockedIpSet.has(cleanIp)) {
      toast({
        title: "Already blocked",
        description: `${cleanIp} already has an active edge WAF deny rule.`,
        variant: "destructive",
      });
      return;
    }
    const ttlHours = Math.max(0, Number(blockTtlHours) || 0);
    setManualBlockOpen(false);
    setPending2FA({
      kind: "block",
      ip: cleanIp,
      reason: blockReason.trim() || "Anomalous access pattern blocked via Security Overview",
      ttlHours,
    });
  };

  const openRotateModal = (cred: CredentialRecord) => {
    setRotateDialogCred(cred);
    setRotateReason("");
    setRotateMode("direct");
  };

  const submitRotateModal = () => {
    if (!rotateDialogCred) return;
    const reason = rotateReason.trim() || "Scheduled security rotation";
    const cred = rotateDialogCred;
    setRotateDialogCred(null);
    setPending2FA({
      kind: rotateMode === "two_operator" ? "rotate_approval" : "rotate_direct",
      cred,
      reason,
    });
  };

  const columns: Column<SecurityEventItem>[] = [
    {
      key: "type",
      header: "Event",
      sortValue: (e) => e.type,
      cell: (e) => <span className="font-medium">{e.type}</span>,
    },
    {
      key: "severity",
      header: "Severity",
      sortValue: (e) => e.severity,
      cell: (e) => <StatusBadge tone={sevTone(e.severity)}>{e.severity}</StatusBadge>,
    },
    {
      key: "actor",
      header: "Actor",
      sortValue: (e) => e.actor,
      cell: (e) => <span className="text-xs">{e.actor}</span>,
    },
    {
      key: "detail",
      header: "Detail",
      cell: (e) => (
        <span className="block max-w-[220px] whitespace-normal text-xs text-muted-foreground">
          {e.detail}
        </span>
      ),
    },
    {
      key: "ip",
      header: "IP",
      sortValue: (e) => e.ip,
      cell: (e) => <span className="font-mono text-xs tabular-nums">{e.ip}</span>,
    },
    {
      key: "occurredAtIso",
      header: "Time",
      sortValue: (e) => Date.parse(e.occurredAtIso),
      cell: (e) => (
        <span className="text-xs text-muted-foreground tabular-nums">
          {timeAgo(Date.parse(e.occurredAtIso))}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (e) => {
        if (e.ip === "—") return null;
        const isBlocked = blockedIpSet.has(e.ip);
        if (isBlocked) {
          return (
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary" className="text-[10px]">
                Blocked
              </Badge>
              {canManageSecurity ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setPending2FA({
                      kind: "unblock",
                      ip: e.ip,
                      reason: `Manual unblock from event ${e.id}`,
                    });
                  }}
                >
                  <Undo2 className="me-1 h-3 w-3" /> Unblock
                </Button>
              ) : null}
            </div>
          );
        }
        if (!canManageSecurity) return null;
        return (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={(ev) => {
              ev.stopPropagation();
              openBlockModal(e.ip, `Flagged from ${e.type} (${e.actor})`);
            }}
          >
            <Ban className="me-1 h-3 w-3" /> Block IP
          </Button>
        );
      },
    },
  ];

  const twoFactorMeta = useMemo(() => {
    if (!pending2FA) return { title: "", description: "", submitLabel: "Verify & continue" };
    switch (pending2FA.kind) {
      case "block":
        return {
          title: `Block ${pending2FA.ip} at edge WAF`,
          description: `Deploys an edge deny rule (${pending2FA.ttlHours === 0 ? "permanent" : `${pending2FA.ttlHours}h TTL`}) across platform and tenant gateways. Reason: ${pending2FA.reason}`,
          submitLabel: "Verify & block IP",
        };
      case "unblock":
        return {
          title: `Unblock ${pending2FA.ip}`,
          description: `Removes the edge WAF deny rule for ${pending2FA.ip} and records the change in the audit trail.`,
          submitLabel: "Verify & unblock",
        };
      case "rotate_direct":
        return {
          title: `Rotate ${pending2FA.cred.name}`,
          description: `Issues a new secret fingerprint for ${pending2FA.cred.name} across platform workers. Reason: ${pending2FA.reason}`,
          submitLabel: "Verify & rotate",
        };
      case "rotate_approval":
        return {
          title: `Request peer approval: rotate ${pending2FA.cred.name}`,
          description: `Submits a two-operator Maker-Checker request to Approval Center. A second operator must approve within 10 minutes.`,
          submitLabel: "Verify & submit request",
        };
    }
  }, [pending2FA]);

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
                  unblockedSuspicious.length > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : anomalyBlocks > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    unblockedSuspicious.length > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : anomalyBlocks > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {unblockedSuspicious.length > 0
                  ? `${unblockedSuspicious.length} suspicious IP uncontained`
                  : anomalyBlocks > 0
                    ? `${anomalyBlocks} active WAF deny rule${anomalyBlocks === 1 ? "" : "s"}`
                    : "Edge posture nominal"}
              </span>
              {!canManageSecurity ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Security Overview
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Edge WAF containment, credential &amp; certificate rotation, live MFA compliance derived from directory overrides, and ISO-ordered security telemetry.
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
              onClick={() => navigate("tenant-sessions")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Users className="h-3.5 w-3.5" /> Sessions
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("abuse-signals")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldOff className="h-3.5 w-3.5" /> Abuse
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
            {canManageSecurity ? (
              <Button
                size="sm"
                variant={unblockedSuspicious.length > 0 ? "destructive" : "default"}
                onClick={() =>
                  openBlockModal(
                    unblockedSuspicious[0]?.ip ?? "",
                    unblockedSuspicious[0]
                      ? `Anomalous login (${unblockedSuspicious[0].actor})`
                      : "",
                  )
                }
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {unblockedSuspicious.length > 0
                  ? `Block ${unblockedSuspicious[0].ip}`
                  : "Block IP / CIDR"}
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading security events…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Security metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setEventFilter((prev) => (prev === "warning" ? "all" : "warning"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                eventFilter === "warning" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Failed Logins (24h)</span>
                <XCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {failedLogins}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click to filter warning events
              </p>
            </button>

            <button
              type="button"
              onClick={() => setEventFilter((prev) => (prev === "critical" ? "all" : "critical"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                eventFilter === "critical" ? "border-rose-500 ring-1 ring-rose-500/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Uncontained Suspicious</span>
                <ShieldAlert
                  className={cn(
                    "h-4 w-4 shrink-0",
                    unblockedSuspicious.length > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {unblockedSuspicious.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click to filter critical alerts
              </p>
            </button>

            <button
              type="button"
              onClick={() => setEventFilter((prev) => (prev === "blocked" ? "all" : "blocked"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                eventFilter === "blocked" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Edge Blocks Active</span>
                <Ban className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {anomalyBlocks}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click to filter blocked IP events
              </p>
            </button>

            <button
              type="button"
              onClick={() => setEventFilter("all")}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                eventFilter === "all" ? "border-border/80" : "border-border/80 opacity-85",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Operator MFA</span>
                <KeyRound className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {mfaStats.operatorPct}%
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {mfaStats.operatorsWithMfa} / {mfaStats.operatorsTotal} active operators
              </p>
            </button>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Credential Rotation Card */}
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Credential &amp; certificate rotation</span>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {INITIAL_CREDENTIALS.map((c) => {
                  const rot = rotations[c.id];
                  const effectiveStatus = rot ? "Rotated" : c.status;
                  const effectiveTone = rot ? "success" : c.tone;
                  const effectiveAge = rot
                    ? `${timeAgo(Date.parse(rot.rotatedAtIso))} · ${rot.fingerprint}`
                    : c.baselineAge;
                  return (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <span className="flex items-center gap-1.5 font-medium">
                        <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                        {c.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {effectiveAge}
                        </span>
                        <StatusBadge tone={effectiveTone}>{effectiveStatus}</StatusBadge>
                        {canManageSecurity ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => openRotateModal(c)}
                          >
                            <RefreshCw className="me-1 h-3 w-3" />
                            {rot ? "Rotate again" : "Rotate"}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* MFA & WAF Posture Card */}
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">MFA &amp; session posture</span>
              </CardHeader>
              <CardContent className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Platform operators with MFA
                  </span>
                  <span className="font-medium tabular-nums">
                    {mfaStats.operatorsWithMfa} / {mfaStats.operatorsTotal} ({mfaStats.operatorPct}%)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Tenant admins with MFA
                  </span>
                  <span className="font-medium tabular-nums">
                    {mfaStats.tenantAdminsWithMfa} / {mfaStats.tenantAdminsTotal} ({mfaStats.tenantPct}%)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    Last MFA challenge
                  </span>
                  <span className="font-medium tabular-nums">
                    {lastMfaEvent ? timeAgo(Date.parse(lastMfaEvent.occurredAtIso)) : "None recorded"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5">
                    <Ban className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                    Edge WAF blocked IPs
                  </span>
                  <span className="font-medium tabular-nums">{blockedRules.length} active</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5">
                    <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                    Security events tracked
                  </span>
                  <span className="font-medium tabular-nums">{events.length}</span>
                </div>

                {blockedRules.length > 0 ? (
                  <div className="mt-2 space-y-2 border-t pt-2.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Active WAF Deny Rules
                    </p>
                    <div className="space-y-1.5">
                      {blockedRules.map((rule) => (
                        <div
                          key={rule.ip}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-medium">{rule.ip}</span>
                            <span className="ms-2 text-muted-foreground">
                              {rule.ttlHours === 0 ? "Permanent" : `${rule.ttlHours}h TTL`} · {rule.reason}
                            </span>
                          </div>
                          {canManageSecurity ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px]"
                              onClick={() =>
                                setPending2FA({
                                  kind: "unblock",
                                  ip: rule.ip,
                                  reason: "Removed from active WAF deny rules list",
                                })
                              }
                            >
                              Unblock
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          {/* Security Events Table */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium">Security events</span>
                <div className="flex flex-wrap items-center gap-1">
                  {(["all", "critical", "warning", "info", "blocked"] as const).map((sev) => (
                    <Button
                      key={sev}
                      size="sm"
                      variant={eventFilter === sev ? "default" : "outline"}
                      onClick={() => setEventFilter(sev)}
                      className="h-7 px-2.5 text-xs capitalize"
                    >
                      {sev === "blocked" ? `Blocked (${blockedRules.length})` : sev}
                    </Button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <DataTable
                  columns={columns}
                  data={filteredEvents}
                  rowKey={(e) => e.id}
                  onRowClick={(e) => setSelectedEvent(e)}
                  searchableText={(e) => `${e.type} ${e.actor} ${e.detail} ${e.ip}`}
                  searchPlaceholder="Search security events or IPs…"
                  pageSize={10}
                  emptyTitle="No matching events"
                  emptyDescription={
                    eventFilter === "all"
                      ? "Security events will appear here."
                      : "Try clearing the active filter."
                  }
                />
              </div>
            </CardContent>
          </Card>
        </PageAsyncBoundary>

        {/* Event Inspector Sheet */}
        <Sheet open={selectedEvent !== null} onOpenChange={(o) => { if (!o) setSelectedEvent(null); }}>
          <SheetContent size="lg">
            {selectedEvent ? (
              <>
                <SheetHeader>
                  <div className="flex flex-wrap items-center gap-2">
                    <SheetTitle>{selectedEvent.type}</SheetTitle>
                    <DrawerCopyButton
                      value={selectedEvent.id}
                      label="Copy ID"
                      toastTitle="Event ID copied"
                      variant="ghost"
                      className="h-6 px-1.5 text-[10px]"
                    />
                  </div>
                  <SheetDescription>
                    Event {selectedEvent.id} · {new Date(selectedEvent.occurredAtIso).toLocaleString()}
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4 text-sm">
                  <div className="space-y-2 rounded-lg border p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Severity</span>
                      <StatusBadge tone={sevTone(selectedEvent.severity)}>
                        {selectedEvent.severity}
                      </StatusBadge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Actor</span>
                      <span className="font-mono text-xs break-all">{selectedEvent.actor}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Source IP</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs">{selectedEvent.ip}</span>
                        {selectedEvent.ip !== "—" ? (
                          <DrawerCopyButton
                            value={selectedEvent.ip}
                            iconOnly
                            variant="ghost"
                            toastTitle="Source IP copied"
                            className="h-5 w-5"
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="mb-1 text-xs font-medium">Detail</p>
                    <p className="text-xs text-muted-foreground">{selectedEvent.detail}</p>
                  </div>
                  {canReadAudit ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedEvent(null);
                        navigate("platform-audit");
                      }}
                    >
                      Open Platform Audit
                    </Button>
                  ) : null}
                </SheetBody>
                <SheetFooter className="sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setSelectedEvent(null)}>
                    Close
                  </Button>
                  {canManageSecurity &&
                  selectedEvent.ip !== "—" &&
                  !blockedIpSet.has(selectedEvent.ip) ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() =>
                        openBlockModal(
                          selectedEvent.ip,
                          `Flagged from ${selectedEvent.type} (${selectedEvent.actor})`,
                        )
                      }
                    >
                      <Ban className="me-1.5 h-3.5 w-3.5" /> Block IP ({selectedEvent.ip})
                    </Button>
                  ) : canManageSecurity &&
                    selectedEvent.ip !== "—" &&
                    blockedIpSet.has(selectedEvent.ip) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setPending2FA({
                          kind: "unblock",
                          ip: selectedEvent.ip,
                          reason: `Unblocked via event ${selectedEvent.id}`,
                        })
                      }
                    >
                      <Undo2 className="me-1.5 h-3.5 w-3.5" /> Unblock IP ({selectedEvent.ip})
                    </Button>
                  ) : null}
                </SheetFooter>
              </>
            ) : null}
          </SheetContent>
        </Sheet>

        {/* Manual IP / CIDR Block Dialog */}
        <Dialog open={manualBlockOpen} onOpenChange={setManualBlockOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Block IP or CIDR at Edge WAF</DialogTitle>
              <DialogDescription>
                Specify the IP/CIDR, retention TTL, and justification. Step-up 2FA is required before the deny rule activates.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="waf-ip-input">IP address or CIDR</Label>
                <Input
                  id="waf-ip-input"
                  value={blockIpInput}
                  onChange={(e) => setBlockIpInput(e.target.value)}
                  placeholder="e.g. 198.51.100.42 or 203.0.113.0/24"
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="waf-ttl">Block duration (TTL)</Label>
                <Select value={blockTtlHours} onValueChange={setBlockTtlHours}>
                  <SelectTrigger id="waf-ttl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 hour</SelectItem>
                    <SelectItem value="6">6 hours</SelectItem>
                    <SelectItem value="24">24 hours</SelectItem>
                    <SelectItem value="168">7 days (168h)</SelectItem>
                    <SelectItem value="0">Permanent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="waf-reason">Reason (audited)</Label>
                <Input
                  id="waf-reason"
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  placeholder="e.g. Credential stuffing spike from ASN 64500"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setManualBlockOpen(false)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={submitManualBlock}>
                Continue to 2FA
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Credential Rotation Dialog */}
        <Dialog
          open={rotateDialogCred !== null}
          onOpenChange={(o) => { if (!o) setRotateDialogCred(null); }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Rotate {rotateDialogCred?.name}</DialogTitle>
              <DialogDescription>
                Rotate immediately with 2FA or route to the Approval Center for two-operator Maker-Checker sign-off.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="rotate-mode">Execution mode</Label>
                <Select
                  value={rotateMode}
                  onValueChange={(v) => setRotateMode(v as "direct" | "two_operator")}
                >
                  <SelectTrigger id="rotate-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="direct">Immediate rotation (2FA)</SelectItem>
                    <SelectItem value="two_operator">Two-operator approval request</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rotate-reason">Reason / ticket reference</Label>
                <Input
                  id="rotate-reason"
                  value={rotateReason}
                  onChange={(e) => setRotateReason(e.target.value)}
                  placeholder="e.g. Quarterly key rotation · SEC-2026-14"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRotateDialogCred(null)}>
                Cancel
              </Button>
              <Button onClick={submitRotateModal}>Continue to 2FA</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 2FA Step-Up Dialog */}
        <TwoFactorDialog
          open={pending2FA !== null}
          onOpenChange={(o) => { if (!o) setPending2FA(null); }}
          title={twoFactorMeta.title}
          description={twoFactorMeta.description}
          submitLabel={twoFactorMeta.submitLabel}
          onVerify={(code) => {
            if (code === "000000") return Promise.reject(new Error("Invalid code. Please try again."));
            if (!pending2FA) return undefined;
            if (pending2FA.kind === "block") {
              const res = blockWafIp(
                { ip: pending2FA.ip, reason: pending2FA.reason, ttlHours: pending2FA.ttlHours },
                user.name,
              );
              if (!res.ok) {
                toast({
                  title: "Could not block IP",
                  description: res.error,
                  variant: "destructive",
                });
              } else {
                toast({
                  title: `Blocked ${pending2FA.ip}`,
                  description: `Edge WAF deny rule deployed (${pending2FA.ttlHours === 0 ? "permanent" : `${pending2FA.ttlHours}h TTL`}).`,
                });
              }
            } else if (pending2FA.kind === "unblock") {
              unblockWafIp(pending2FA.ip, user.name, pending2FA.reason);
              toast({
                title: `Unblocked ${pending2FA.ip}`,
                description: "Edge WAF deny rule removed and recorded in the audit trail.",
              });
            } else if (pending2FA.kind === "rotate_direct") {
              const info = rotateSecurityCredential(
                pending2FA.cred.id,
                pending2FA.cred.name,
                user.name,
                pending2FA.reason,
              );
              toast({
                title: `${pending2FA.cred.name} rotated`,
                description: `New fingerprint ${info.fingerprint} active across platform workers.`,
              });
            } else if (pending2FA.kind === "rotate_approval") {
              const req = initiateApproval({
                actionKey: "security.credential_rotate",
                actionLabel: `Rotate ${pending2FA.cred.name}`,
                blastRadius: [
                  `Issues a new secret version for ${pending2FA.cred.name}`,
                  "Active workers roll over to the new fingerprint upon approval",
                ],
                initiator: { id: user.id, name: user.name },
                detail: pending2FA.reason,
                payload: {
                  credId: pending2FA.cred.id,
                  credName: pending2FA.cred.name,
                },
              });
              toast({
                title: "Approval request submitted",
                description: `${req.id} queued in Approval Center for a second operator.`,
              });
            }
            setPending2FA(null);
            return undefined;
          }}
        />
      </PageContent>
    </Page>
  );
}
