"use client";

import { useState, useEffect } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { useStaff } from "@/lib/platform/staff-store";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import {
  Lock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  KeyRound,
  Clock,
  Eye,
  ShieldAlert,
  Ban,
  RefreshCw,
  Undo2,
  Users,
  ShieldOff,
} from "lucide-react";

interface SecurityEvent {
  id: string;
  type: string;
  severity: "critical" | "warning" | "info";
  actor: string;
  detail: string;
  ip: string;
  timestamp: string;
}

interface CredentialRecord {
  id: string;
  name: string;
  status: "Current" | "Expiring (14d)" | "Rotated";
  age: string;
  tone: "success" | "warning";
}

const BLOCKED_IPS_KEY = "pfaas:platform-admin:security-blocked-ips";
const ROTATED_CREDS_KEY = "pfaas:platform-admin:security-rotated-creds";
const LEGACY_BLOCKED_IPS_KEY = "pfaas.security.blockedIps";
const LEGACY_ROTATED_CREDS_KEY = "pfaas.security.rotatedCreds";

const INITIAL_CREDENTIALS: CredentialRecord[] = [
  { id: "metaapi", name: "MetaApi key", status: "Current", age: "12 days", tone: "success" },
  { id: "veriff", name: "Veriff key", status: "Current", age: "45 days", tone: "success" },
  { id: "nowpayments", name: "NOWPayments key", status: "Current", age: "8 days", tone: "success" },
  { id: "postmark", name: "Postmark key", status: "Current", age: "30 days", tone: "success" },
  { id: "mt5-ssl", name: "MT5 SSL cert", status: "Expiring (14d)", age: "351 days", tone: "warning" },
];

const demoEvents: SecurityEvent[] = [
  { id: "SE-001", type: "Failed login", severity: "warning", actor: "unknown@example.com", detail: "3 failed attempts from new IP", ip: "203.0.113.10", timestamp: "15m ago" },
  { id: "SE-002", type: "Suspicious login", severity: "critical", actor: "admin@gammafutures.com", detail: "Login from anomalous location — flagged for edge block", ip: "198.51.100.42", timestamp: "1h ago" },
  { id: "SE-003", type: "MFA challenge", severity: "warning", actor: "sarah@alphacapital.com", detail: "TOTP verification required after device change", ip: "192.168.1.1", timestamp: "2h ago" },
  { id: "SE-004", type: "Session revoked", severity: "info", actor: "marcus@betatrading.com", detail: "Admin revoked stale session from London, UK", ip: "203.0.113.5", timestamp: "5h ago" },
  { id: "SE-005", type: "Credential rotation", severity: "info", actor: "system", detail: "Postmark API key rotated — fingerprint changed to ••••C2D5", ip: "—", timestamp: "1d ago" },
  { id: "SE-006", type: "Certificate expiry", severity: "warning", actor: "system", detail: "MT5 Bridge SSL certificate expires in 14 days", ip: "—", timestamp: "1d ago" },
];

const sevTone = (s: SecurityEvent["severity"]) =>
  s === "critical" ? "danger" : s === "warning" ? "warning" : "info";

export function SecurityOverviewPage() {
  const { user, navigate } = usePlatform();
  const staff = useStaff();
  const canManageSecurity = can(["*", "platform.audit.*", "platform.security.manage"], user);
  const canReadAudit = can("platform.audit.read", user);
  const activeStaffCount = staff.filter((s) => s.status === "active").length;
  const {
    data: loadedData,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => demoEvents, { delayMs: 350 }), []);

  const [blockedIps, setBlockedIps] = useState<string[]>([]);
  const [rotatedCreds, setRotatedCreds] = useState<Record<string, string>>({});
  const [extraEvents, setExtraEvents] = useState<SecurityEvent[]>([]);
  const [blockTarget, setBlockTarget] = useState<{ ip: string; actor: string } | null>(null);
  const [rotateTarget, setRotateTarget] = useState<CredentialRecord | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [severityFilter, setSeverityFilter] = useState<"all" | SecurityEvent["severity"]>("all");

  useEffect(() => {
    try {
      const rawIps =
        localStorage.getItem(BLOCKED_IPS_KEY) ?? localStorage.getItem(LEGACY_BLOCKED_IPS_KEY);
      if (rawIps) {
        setBlockedIps(JSON.parse(rawIps));
        if (!localStorage.getItem(BLOCKED_IPS_KEY)) {
          localStorage.setItem(BLOCKED_IPS_KEY, rawIps);
        }
      }
      const rawCreds =
        localStorage.getItem(ROTATED_CREDS_KEY) ?? localStorage.getItem(LEGACY_ROTATED_CREDS_KEY);
      if (rawCreds) {
        setRotatedCreds(JSON.parse(rawCreds));
        if (!localStorage.getItem(ROTATED_CREDS_KEY)) {
          localStorage.setItem(ROTATED_CREDS_KEY, rawCreds);
        }
      }
    } catch {
      /* ignore malformed storage */
    }
  }, []);

  const events = [...extraEvents, ...(loadedData ?? [])];
  const failedLogins = events.filter((e) => e.type === "Failed login").length;
  const suspiciousEvents = events.filter((e) => e.type === "Suspicious login");
  const unblockedSuspicious = suspiciousEvents.filter((e) => !blockedIps.includes(e.ip));
  const anomalyBlocks = events.filter((e) => e.severity === "critical").length + blockedIps.length;

  const blockIp = (ip: string, actor: string) => {
    if (!ip || ip === "—" || blockedIps.includes(ip)) return;
    const next = [...blockedIps, ip];
    setBlockedIps(next);
    try {
      localStorage.setItem(BLOCKED_IPS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    const newEvt: SecurityEvent = {
      id: `SE-${Date.now().toString().slice(-4)}`,
      type: "Edge IP block",
      severity: "info",
      actor: user.name,
      detail: `Blocked suspicious IP ${ip} (${actor}) at WAF edge`,
      ip,
      timestamp: "Just now",
    };
    setExtraEvents((prev) => [newEvt, ...prev]);
    recordAudit({
      actor: user.name,
      action: "security.ip_blocked",
      target: ip,
      severity: "warning",
      detail: `Blocked IP ${ip} associated with ${actor}`,
    });
    toast({ title: `Blocked ${ip}`, description: "Edge WAF deny rule deployed and recorded in audit log." });
  };

  const unblockIp = (ip: string) => {
    if (!blockedIps.includes(ip)) return;
    const next = blockedIps.filter((item) => item !== ip);
    setBlockedIps(next);
    try {
      localStorage.setItem(BLOCKED_IPS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    const newEvt: SecurityEvent = {
      id: `SE-${Date.now().toString().slice(-4)}`,
      type: "Edge IP unblocked",
      severity: "info",
      actor: user.name,
      detail: `Removed WAF edge deny rule for ${ip}`,
      ip,
      timestamp: "Just now",
    };
    setExtraEvents((prev) => [newEvt, ...prev]);
    recordAudit({
      actor: user.name,
      action: "security.ip_unblocked",
      target: ip,
      severity: "info",
      detail: `Unblocked IP ${ip} from WAF edge`,
    });
    toast({ title: `Unblocked ${ip}`, description: "Edge WAF deny rule removed and audited." });
  };

  const filteredEvents = severityFilter === "all" ? events : events.filter((e) => e.severity === severityFilter);

  const rotateCredential = (cred: CredentialRecord) => {
    const nowLabel = "Just rotated";
    const next = { ...rotatedCreds, [cred.id]: nowLabel };
    setRotatedCreds(next);
    try {
      localStorage.setItem(ROTATED_CREDS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setExtraEvents((prev) => [
      {
        id: `SE-${Date.now().toString().slice(-4)}`,
        type: "Credential rotation",
        severity: "info",
        actor: user.name,
        detail: `Rotated ${cred.name} — active sessions invalidated cleanly`,
        ip: "—",
        timestamp: "Just now",
      },
      ...prev,
    ]);
    recordAudit({
      actor: user.name,
      action: "security.credential_rotated",
      target: cred.name,
      severity: "info",
      detail: `Rotated ${cred.name} from security overview`,
    });
    toast({ title: `${cred.name} rotated`, description: "New key version active across platform workers." });
  };

  const columns: Column<SecurityEvent>[] = [
    { key: "type", header: "Event", cell: (e) => <span className="font-medium">{e.type}</span>, sortValue: (e) => e.type },
    { key: "severity", header: "Severity", cell: (e) => <StatusBadge tone={sevTone(e.severity)}>{e.severity}</StatusBadge>, sortValue: (e) => e.severity },
    { key: "actor", header: "Actor", cell: (e) => <span className="text-xs">{e.actor}</span>, sortValue: (e) => e.actor },
    { key: "detail", header: "Detail", cell: (e) => <span className="text-xs text-muted-foreground">{e.detail}</span> },
    { key: "ip", header: "IP", cell: (e) => <span className="font-mono text-xs tabular-nums">{e.ip}</span>, sortValue: (e) => e.ip },
    { key: "timestamp", header: "Time", cell: (e) => <span className="text-xs text-muted-foreground tabular-nums">{e.timestamp}</span>, sortValue: (e) => e.timestamp },
    {
      key: "action",
      header: "",
      cell: (e) => {
        if (e.ip === "—") return null;
        const isBlocked = blockedIps.includes(e.ip);
        if (isBlocked) {
          return (
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary" className="text-[10px]">Blocked</Badge>
              {canManageSecurity ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    unblockIp(e.ip);
                  }}
                >
                  <Undo2 className="mr-1 h-3 w-3" /> Unblock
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
              setBlockTarget({ ip: e.ip, actor: e.actor });
            }}
          >
            <Ban className="mr-1 h-3 w-3" /> Block IP
          </Button>
        );
      },
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Security Overview"
        description="Edge anomaly containment, credential rotation, MFA compliance, and certificate health."
        icon={Lock}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {canManageSecurity && unblockedSuspicious.length > 0 && (
              <Button
                size="sm"
                variant="destructive"
                className="whitespace-nowrap"
                onClick={() => setBlockTarget({ ip: unblockedSuspicious[0].ip, actor: unblockedSuspicious[0].actor })}
              >
                <Ban className="mr-1.5 h-3.5 w-3.5" /> Block IP ({unblockedSuspicious[0].ip})
              </Button>
            )}
            {!canManageSecurity ? (
              <Badge variant="outline" className="text-xs">Read-only review</Badge>
            ) : null}
            <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => navigate("tenant-sessions")}>
              <Users className="mr-1.5 h-3.5 w-3.5" /> Sessions
            </Button>
            <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => navigate("abuse-signals")}>
              <ShieldOff className="mr-1.5 h-3.5 w-3.5" /> Abuse
            </Button>
            {canReadAudit ? (
              <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => navigate("audit-log")}>
                Audit Trail
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={loadedData !== undefined}
          loadingLabel="Loading security events…"
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              label="Failed Logins (24h)"
              value={failedLogins}
              icon={XCircle}
              tone={failedLogins > 2 ? "warning" : "positive"}
              onClick={() => setSeverityFilter((prev) => (prev === "warning" ? "all" : "warning"))}
              className={cn(severityFilter === "warning" && "ring-1 ring-primary/60")}
            />
            <MetricCard
              label="Uncontained Suspicious"
              value={unblockedSuspicious.length}
              icon={ShieldAlert}
              tone={unblockedSuspicious.length > 0 ? "negative" : "positive"}
              onClick={() => setSeverityFilter((prev) => (prev === "critical" ? "all" : "critical"))}
              className={cn(severityFilter === "critical" && "ring-1 ring-primary/60")}
            />
            <MetricCard
              label="Edge Blocks Active"
              value={anomalyBlocks}
              icon={AlertTriangle}
              tone={anomalyBlocks > 0 ? "warning" : "positive"}
              onClick={() => setSeverityFilter((prev) => (prev === "info" ? "all" : "info"))}
              className={cn(severityFilter === "info" && "ring-1 ring-primary/60")}
            />
            <MetricCard
              label="Operator MFA"
              value="100%"
              deltaLabel={`${activeStaffCount} active operators`}
              icon={KeyRound}
              tone="positive"
              onClick={() => setSeverityFilter("all")}
              className={cn(severityFilter === "all" && "ring-1 ring-primary/30")}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2"><span className="text-sm font-medium">Credential &amp; certificate rotation</span></CardHeader>
              <CardContent className="space-y-2.5">
                {INITIAL_CREDENTIALS.map((c) => {
                  const rotated = Boolean(rotatedCreds[c.id]);
                  const effectiveStatus = rotated ? "Rotated" : c.status;
                  const effectiveTone = rotated ? "success" : c.tone;
                  const effectiveAge = rotated ? rotatedCreds[c.id] : c.age;
                  return (
                    <div key={c.id} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-medium"><KeyRound className="h-3.5 w-3.5 text-muted-foreground" />{c.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground tabular-nums">{effectiveAge}</span>
                        <StatusBadge tone={effectiveTone}>{effectiveStatus}</StatusBadge>
                        {canManageSecurity ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => setRotateTarget(c)}
                            disabled={rotated}
                          >
                            <RefreshCw className="mr-1 h-3 w-3" /> {rotated ? "Done" : "Rotate"}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2"><span className="text-sm font-medium">MFA &amp; session posture</span></CardHeader>
              <CardContent className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />Platform operators with MFA</span>
                  <span className="font-medium tabular-nums">{activeStaffCount} / {activeStaffCount} (100%)</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />Tenant admins with MFA (avg)</span>
                  <span className="font-medium tabular-nums">89%</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-amber-500" />Last MFA challenge</span>
                  <span className="font-medium tabular-nums">2h ago</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5"><Ban className="h-3.5 w-3.5 text-rose-500" />Edge WAF blocked IPs</span>
                  <span className="font-medium tabular-nums">{blockedIps.length} active</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5"><Eye className="h-3.5 w-3.5 text-muted-foreground" />Security events (24h)</span>
                  <span className="font-medium tabular-nums">{events.length}</span>
                </div>
                {blockedIps.length > 0 ? (
                  <div className="mt-2 border-t pt-2.5 space-y-1.5">
                    <p className="text-[11px] font-medium text-muted-foreground">Active WAF Deny Rules</p>
                    <div className="flex flex-wrap gap-1.5">
                      {blockedIps.map((ip) => (
                        <div key={ip} className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1 text-[11px]">
                          <span className="font-mono">{ip}</span>
                          {canManageSecurity ? (
                            <button
                              type="button"
                              onClick={() => unblockIp(ip)}
                              className="text-muted-foreground hover:text-foreground underline underline-offset-2"
                            >
                              Unblock
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium">Security events</span>
                <div className="flex items-center gap-1">
                  {(["all", "critical", "warning", "info"] as const).map((sev) => (
                    <Button
                      key={sev}
                      size="sm"
                      variant={severityFilter === sev ? "default" : "outline"}
                      onClick={() => setSeverityFilter(sev)}
                      className="h-7 px-2.5 text-xs capitalize"
                    >
                      {sev}
                    </Button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={columns}
                data={filteredEvents}
                rowKey={(e) => e.id}
                onRowClick={(e) => setSelectedEvent(e)}
                searchableText={(e) => `${e.type} ${e.actor} ${e.detail} ${e.ip}`}
                searchPlaceholder="Search security events or IPs…"
                pageSize={10}
                emptyTitle="No matching events"
                emptyDescription={severityFilter === "all" ? "Security events will appear here." : "Try clearing the severity filter."}
              />
            </CardContent>
          </Card>
        </PageAsyncBoundary>

        {/* Event Inspector Sheet */}
        <Sheet open={selectedEvent !== null} onOpenChange={(o) => { if (!o) setSelectedEvent(null); }}>
          <SheetContent className="sm:max-w-md">
            {selectedEvent ? (
              <>
                <SheetHeader>
                  <SheetTitle>{selectedEvent.type}</SheetTitle>
                  <SheetDescription>
                    Event {selectedEvent.id} · {selectedEvent.timestamp}
                  </SheetDescription>
                </SheetHeader>
                <div className="mt-4 space-y-4 text-sm">
                  <div className="rounded-md border p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Severity</span>
                      <StatusBadge tone={sevTone(selectedEvent.severity)}>{selectedEvent.severity}</StatusBadge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Actor</span>
                      <span className="font-mono text-xs">{selectedEvent.actor}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Source IP</span>
                      <span className="font-mono text-xs">{selectedEvent.ip}</span>
                    </div>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-xs font-medium mb-1">Detail</p>
                    <p className="text-xs text-muted-foreground">{selectedEvent.detail}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canManageSecurity && selectedEvent.ip !== "—" && !blockedIps.includes(selectedEvent.ip) ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setBlockTarget({ ip: selectedEvent.ip, actor: selectedEvent.actor })}
                      >
                        <Ban className="mr-1.5 h-3.5 w-3.5" /> Block IP ({selectedEvent.ip})
                      </Button>
                    ) : canManageSecurity && selectedEvent.ip !== "—" && blockedIps.includes(selectedEvent.ip) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => unblockIp(selectedEvent.ip)}
                      >
                        <Undo2 className="mr-1.5 h-3.5 w-3.5" /> Unblock IP ({selectedEvent.ip})
                      </Button>
                    ) : null}
                    {canReadAudit ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedEvent(null);
                          navigate("audit-log");
                        }}
                      >
                        Open Audit Trail
                      </Button>
                    ) : null}
                  </div>
                </div>
              </>
            ) : null}
          </SheetContent>
        </Sheet>

        {/* Block IP Confirmation */}
        <AlertDialog open={blockTarget !== null} onOpenChange={(o) => { if (!o) setBlockTarget(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Block IP {blockTarget?.ip} at WAF edge?</AlertDialogTitle>
              <AlertDialogDescription>
                Deploying an edge deny rule drops all traffic from {blockTarget?.ip} ({blockTarget?.actor}) across platform and tenant gateways and writes an audit entry.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (blockTarget) blockIp(blockTarget.ip, blockTarget.actor);
                  setBlockTarget(null);
                }}
              >
                Block IP
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Credential Rotation Confirmation */}
        <AlertDialog open={rotateTarget !== null} onOpenChange={(o) => { if (!o) setRotateTarget(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Rotate {rotateTarget?.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                Rotating {rotateTarget?.name} issues a new secret version across platform workers and cleanly invalidates previous sessions using the old key.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (rotateTarget) rotateCredential(rotateTarget);
                  setRotateTarget(null);
                }}
              >
                Rotate Credential
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
