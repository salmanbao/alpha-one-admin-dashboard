"use client";

/**
 * Incident Control Center — research item #13.
 *
 * Lists incidents with scope, affected tenants, affected services, started,
 * current impact, owner, status, related alerts, runbook.
 *
 * Actions: open incident, assign operator, add note, escalate, resolve.
 */

import { useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/platform/status";
import { Textarea } from "@/components/ui/textarea";
import { AlertTriangle, CheckCircle2, Clock, User, ShieldAlert, BookOpen, ArrowRight, MessageSquare, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { recordAudit, useConsoleStore, type OperatorRef } from "@/lib/platform/console-store";
import {
  readIncidents,
  useIncidentCenter,
  setIncidentOverride,
  createIncident,
  acknowledgeCorrelation,
  correlationsFor,
  effectiveSeverity,
  type Incident,
  type IncidentSeverity,
  type Correlation,
} from "@/lib/platform/incident-center-store";
import { providerById, providerName } from "@/lib/platform/provider-catalog";
import { useTenants } from "@/lib/platform/tenant-store";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";

const severityTone = (s: Incident["severity"]) =>
  s === "critical" ? "danger" : s === "high" ? "warning" : s === "medium" ? "info" : "muted";

const providerTone = (s: string | undefined) =>
  s === "operational" ? "success" : s === "degraded" ? "warning" : "danger";

export function IncidentCenterPage() {
  // Async seam (frontend-first): hydrate via the mock layer so the
  // loading skeleton + error/retry states are exercised; local
  // interactive state below stays authoritative once loaded.
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const { user, navigate } = usePlatform();
  const consoleStore = useConsoleStore();
  const operator: OperatorRef = { id: user.id, name: user.name };

  const center = useIncidentCenter();
  const incidents = useMemo(() => readIncidents(), [center]);
  const tenants = useTenants();
  const firmTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);

  const [selectedId, setSelectedId] = useState<string | null>(incidents[0]?.id ?? null);
  const selected = useMemo(
    () => incidents.find((i) => i.id === selectedId) ?? incidents[0] ?? null,
    [incidents, selectedId],
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"all" | "open" | IncidentSeverity>("all");
  const [declareOpen, setDeclareOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSeverity, setNewSeverity] = useState<Exclude<IncidentSeverity, "resolved">>("high");
  const [newService, setNewService] = useState("mt5-bridge");
  const [newTenantId, setNewTenantId] = useState("all");
  const [newImpact, setNewImpact] = useState("");
  const [note, setNote] = useState("");
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);

  const effective: Incident | null = selected
    ? { ...selected, ...center.overrides[selected.id] }
    : null;
  const incidentNotes = effective
    ? consoleStore.audit.filter(
        (a) => a.target === effective.id && (a.detail ?? "").startsWith(`Note on ${effective.id}:`),
      )
    : [];

  // Escalation ladder (docs/21 CON-15 incident ladder).
  const LADDER: Array<Incident["severity"]> = ["medium", "high", "critical"];

  const severityOf = (i: Incident): Incident["severity"] =>
    effectiveSeverity(i, center.overrides);

  // UC-P4 — open incidents grouped by provider-registry root cause;
  // the banner, the "correlated" chips and the tenant deep-links below
  // all derive from these groups.
  const correlations = correlationsFor(incidents, center);
  const correlatedIds = new Set(
    correlations.flatMap((c) => c.incidents.map((i) => i.id)),
  );
  const tenantName = (id: string) => tenants.find((t) => t.id === id)?.name ?? id;

  const handleAcknowledge = (c: Correlation) => {
    acknowledgeCorrelation(
      {
        providerId: c.providerId,
        providerName: c.providerName,
        incidentIds: c.incidents.map((i) => i.id),
        tenantCount: c.tenantIds.length,
      },
      user.name,
    );
    toast({
      title: "Correlation acknowledged",
      description: `${c.providerName} — ${c.tenantIds.length} tenants correlated. Audit row recorded.`,
    });
  };

  const handleAssign = () => {
    if (!effective) return;
    setIncidentOverride(effective.id, { owner: user.name });
    recordAudit({
      actor: user.name,
      action: "console.operator_action",
      target: effective.id,
      severity: "info",
      detail: `Assigned incident ${effective.id} to ${user.name}`,
    });
    toast({ title: "Operator assigned", description: `${effective.id} is now owned by ${user.name}.` });
  };

  const handleEscalateExecute = (reason: string) => {
    if (!effective) return;
    const idx = LADDER.indexOf(effective.severity);
    const next = LADDER[Math.min(idx + 1, LADDER.length - 1)];
    setIncidentOverride(effective.id, { severity: next });
    recordAudit({
      actor: user.name,
      action: "console.escalate_incident",
      target: effective.id,
      severity: "critical",
      detail: `Escalated ${effective.id} to ${next} — ${reason}`,
    });
    toast({ title: "Incident escalated", description: `${effective.id} raised to ${next}. Reason recorded.`, variant: "destructive" });
  };

  const handleResolveExecute = (reason: string) => {
    if (!effective) return;
    setIncidentOverride(effective.id, { severity: "resolved" });
    recordAudit({
      actor: user.name,
      action: "console.resolve_incident",
      target: effective.id,
      severity: "info",
      detail: `Resolved ${effective.id} — post-incident note: ${reason}`,
    });
    toast({ title: "Incident resolved", description: `${effective.id} resolved. Post-incident note recorded (CON-28).` });
  };

  const handleAddNote = () => {
    if (!effective || !note.trim()) return;
    recordAudit({
      actor: user.name,
      action: "console.operator_action",
      target: effective.id,
      severity: "info",
      detail: `Note on ${effective.id}: ${note.trim()}`,
    });
    toast({ title: "Note added", description: `Note on ${effective.id} logged to the audit trail.` });
    setNote("");
  };

  const handleDeclareIncident = () => {
    if (newTitle.trim().length < 4) return;
    const affectedTenantIds =
      newTenantId === "all"
        ? firmTenants.slice(0, 3).map((t) => t.id)
        : [newTenantId];
    const created = createIncident(
      {
        title: newTitle.trim(),
        severity: newSeverity,
        affectedTenantIds,
        affectedServices: [newService],
        currentImpact: newImpact.trim() || "Investigating service degradation across impacted tenants.",
        owner: user.name,
      },
      user.name,
    );
    setSelectedId(created.id);
    setDeclareOpen(false);
    setNewTitle("");
    setNewImpact("");
    toast({
      title: `Incident ${created.id} declared`,
      description: `${created.title} (${created.severity}) added to the live incident rail.`,
    });
  };

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((inc) => {
      const sev = severityOf(inc);
      if (severityFilter === "open" && sev === "resolved") return false;
      if (severityFilter !== "all" && severityFilter !== "open" && sev !== severityFilter) return false;
      if (!q) return true;
      return (
        inc.title.toLowerCase().includes(q) ||
        inc.id.toLowerCase().includes(q) ||
        inc.currentImpact.toLowerCase().includes(q) ||
        inc.affectedServices.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [incidents, searchQuery, severityFilter, center.overrides]);

  const countBy = (sev: Incident["severity"]) =>
    incidents.filter((i) => severityOf(i) === sev).length;
  const critical = countBy("critical");
  const high = countBy("high");
  const medium = countBy("medium");
  const resolved = countBy("resolved");

  return (
    <Page>
      <PageHeader
        title="Incident Control Center"
        description="Active and resolved incidents. Each item links to the affected service, tenants, and runbook."
        icon={ShieldAlert}
        actions={
          <Button size="sm" onClick={() => setDeclareOpen(true)} className="h-8 gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" /> Declare Incident
          </Button>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading incidents…"
        >
        {/* UC-P4 — cross-tenant correlation banner (provider root cause) */}
        {correlations.length > 0 && (
          <div className="space-y-2">
            {correlations.map((c) => (
              <Card key={c.providerId} className="border-amber-500/40 bg-amber-500/5">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    <span className="text-sm font-semibold">
                      {c.tenantIds.length} tenant{c.tenantIds.length === 1 ? "" : "s"} affected by provider {c.providerName}
                    </span>
                    <Badge variant="outline" className="text-[10px]">{c.incidents.map((i) => i.id).join(" + ")}</Badge>
                    <span className="text-xs text-muted-foreground">shared root cause in the Provider Registry</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.tenantIds.map((id) => (
                      <Button
                        key={id}
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2 text-[10px]"
                        onClick={() => navigate("tenant-detail", { id, tab: "incidents" })}
                        title={`Open ${tenantName(id)} — Incidents tab`}
                      >
                        {tenantName(id)} <ArrowRight className="h-3 w-3" />
                      </Button>
                    ))}
                    {c.ack ? (
                      <Badge variant="secondary" className="text-[10px]">Acknowledged by {c.ack.by}</Badge>
                    ) : (
                      <Button size="sm" className="h-7 px-2 text-[10px]" onClick={() => handleAcknowledge(c)}>
                        Acknowledge &amp; audit
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Critical" value={critical} icon={AlertTriangle} tone={critical > 0 ? "negative" : "positive"} onClick={() => setSeverityFilter(severityFilter === "critical" ? "all" : "critical")} />
          <MetricCard label="High" value={high} icon={AlertTriangle} tone={high > 0 ? "warning" : "positive"} onClick={() => setSeverityFilter(severityFilter === "high" ? "all" : "high")} />
          <MetricCard label="Medium" value={medium} icon={Clock} tone={medium > 0 ? "warning" : "positive"} onClick={() => setSeverityFilter(severityFilter === "medium" ? "all" : "medium")} />
          <MetricCard label="Resolved (24h)" value={resolved} icon={CheckCircle2} tone="positive" onClick={() => setSeverityFilter(severityFilter === "resolved" ? "all" : "resolved")} />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search incidents, IDs, or services…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(["all", "open", "critical", "high", "medium", "resolved"] as const).map((sev) => (
              <Button
                key={sev}
                size="sm"
                variant={severityFilter === sev ? "default" : "outline"}
                className="h-7 px-2.5 text-xs capitalize"
                onClick={() => setSeverityFilter(sev)}
              >
                {sev}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_1.5fr]">
          {/* Incident list */}
          <div className="space-y-2">
            {filteredIncidents.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-xs text-muted-foreground">
                  No incidents match the current filter.
                </CardContent>
              </Card>
            ) : filteredIncidents.map((inc) => {
              const sev = severityOf(inc);
              return (
                <Card
                  key={inc.id}
                  role="button"
                  tabIndex={0}
                  className={cn(
                    "cursor-pointer transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected?.id === inc.id && "ring-2 ring-primary",
                    sev === "critical" && "border-rose-500/40",
                    sev === "high" && "border-amber-500/40",
                  )}
                  onClick={() => setSelectedId(inc.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(inc.id);
                    }
                  }}
                >
                  <CardContent className="p-3">
                    <div className="flex items-center gap-2">
                      <StatusBadge tone={severityTone(sev)}>{sev}</StatusBadge>
                      <Badge variant="outline" className="text-[10px]">{inc.id}</Badge>
                      {correlatedIds.has(inc.id) ? (
                        <Badge variant="outline" className="border-amber-500/60 text-[10px] text-amber-700">correlated</Badge>
                      ) : null}
                      <span className="text-[10px] text-muted-foreground">{inc.started}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium">{inc.title}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{inc.currentImpact}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Incident detail */}
          {selected && effective && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{effective.title}</h3>
                    <StatusBadge tone={severityTone(effective.severity)}>{effective.severity}</StatusBadge>
                  </div>
                  <p className="text-xs text-muted-foreground">{effective.id} · Started {effective.started}</p>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Affected tenants</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {effective.affectedTenantIds.map((tid) => (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => navigate("tenant-detail", { id: tid, tab: "incidents" })}
                          className="inline-flex items-center gap-1 rounded border bg-muted/40 px-1.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                        >
                          {tenantName(tid)} <ArrowRight className="h-2.5 w-2.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Affected services</p>
                    <p className="mt-1 font-medium">{effective.affectedServices.join(", ")}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Owner</p>
                    <p className="flex items-center gap-1 font-medium"><User className="h-3 w-3" />{effective.owner}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Runbook</p>
                    <p className="flex items-center gap-1 font-mono"><BookOpen className="h-3 w-3" />{effective.runbook}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Provider root cause</p>
                    {effective.providerId ? (
                      <p className="flex items-center gap-2 font-medium">
                        {providerName(effective.providerId)}
                        {providerById(effective.providerId) ? (
                          <StatusBadge tone={providerTone(providerById(effective.providerId)?.status)}>
                            {providerById(effective.providerId)?.status}
                          </StatusBadge>
                        ) : null}
                        <Button size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[10px]" onClick={() => navigate("provider-registry", { provider: effective.providerId! })}>
                          Registry <ArrowRight className="h-3 w-3" />
                        </Button>
                      </p>
                    ) : (
                      <p className="font-medium text-muted-foreground">Not linked to a provider-registry entry</p>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Current impact</p>
                  <p className="text-xs">{effective.currentImpact}</p>
                </div>

                <div>
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Related alerts</p>
                  <ul className="space-y-0.5">
                    {effective.relatedAlerts.map((a) => (
                      <li key={a} className="flex items-center gap-1 text-xs text-muted-foreground">
                        <ArrowRight className="h-3 w-3" />{a}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Operator actions */}
                <div className="border-t pt-3">
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="default" onClick={handleAssign}>
                      <User className="mr-1 h-3 w-3" /> Assign to me
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEscalateOpen(true)}>
                      <AlertTriangle className="mr-1 h-3 w-3" /> Escalate
                    </Button>
                    {effective.severity !== "resolved" && (
                      <Button size="sm" variant="outline" className="text-emerald-700 hover:text-emerald-700" onClick={() => setResolveOpen(true)}>
                        <CheckCircle2 className="mr-1 h-3 w-3" /> Resolve
                      </Button>
                    )}
                  </div>
                </div>

                {/* Operator notes */}
                <div className="space-y-2 border-t pt-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Operator notes ({incidentNotes.length})
                  </p>
                  {incidentNotes.length > 0 && (
                    <ul className="space-y-1.5">
                      {incidentNotes.map((entry) => (
                        <li key={entry.id} className="rounded-md border bg-muted/30 p-2 text-xs">
                          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                            <span className="font-medium text-foreground">{entry.actor}</span>
                            <span className="tabular-nums">{new Date(entry.at).toLocaleString()}</span>
                          </div>
                          <p className="mt-0.5 text-foreground">
                            {(entry.detail ?? "").replace(`Note on ${effective.id}: `, "")}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Textarea
                    placeholder="Add an incident note (visible to all operators, audited)…"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={2}
                    className="text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!note.trim()}
                    onClick={handleAddNote}
                  >
                    <MessageSquare className="mr-1 h-3 w-3" /> Add note
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Escalate — 2FA + reason, audited as console.escalate_incident */}
        {effective && (
          <SensitiveActionDialog
            open={escalateOpen}
            onOpenChange={setEscalateOpen}
            actionKey="console.escalate_incident"
            title={`Escalate ${effective.id}`}
            consequence={`Raises this incident one rung on the ladder to ${LADDER[Math.min(LADDER.indexOf(effective.severity) + 1, LADDER.length - 1)]}. All operators and the on-call are paged.`}
            blastRadius={[
              "Pages the on-call operator immediately",
              "Notifies every console operator via the ops channel",
              "Adds the incident to the criticals rail on the overview",
            ]}
            detail={`Runbook ${effective.runbook} · ${effective.affectedServices.join(", ")}`}
            requireReason
            onExecute={handleEscalateExecute}
          />
        )}

        {/* Resolve — 2FA + mandatory post-incident note (CON-28) */}
        {effective && (
          <SensitiveActionDialog
            open={resolveOpen}
            onOpenChange={setResolveOpen}
            actionKey="console.resolve_incident"
            title={`Resolve ${effective.id}`}
            consequence="Marks the incident resolved and files a post-incident note to the audit trail. Monitoring stays on for recurrence."
            blastRadius={[
              "Removes the incident from the active rail",
              "Files a post-incident note (required — CON-28)",
              "Alerts linked to this incident stop firing",
            ]}
            detail={`Runbook ${effective.runbook} · ${effective.affectedServices.join(", ")}`}
            requireReason
            onExecute={handleResolveExecute}
          />
        )}
        </PageAsyncBoundary>
      </PageContent>

      <Dialog open={declareOpen} onOpenChange={setDeclareOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Declare platform incident</DialogTitle>
            <DialogDescription>
              Creates a live incident record, notifies the overview rail, and writes a Platform Audit entry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="inc-title" className="text-xs">Incident title</Label>
              <Input
                id="inc-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Elevated payout webhook timeouts"
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Severity</Label>
                <Select
                  value={newSeverity}
                  onValueChange={(v) => setNewSeverity(v as Exclude<IncidentSeverity, "resolved">)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="critical">Critical</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Affected service</Label>
                <Select value={newService} onValueChange={setNewService}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mt5-bridge">mt5-bridge</SelectItem>
                    <SelectItem value="api-gateway">api-gateway</SelectItem>
                    <SelectItem value="payment-processor">payment-processor</SelectItem>
                    <SelectItem value="notification-service">notification-service</SelectItem>
                    <SelectItem value="kyc-provider">kyc-provider</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Impacted tenant scope</Label>
              <Select value={newTenantId} onValueChange={setNewTenantId}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Fleet-wide ({firmTenants.length} firms)</SelectItem>
                  {firmTenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inc-impact" className="text-xs">Current customer impact</Label>
              <Textarea
                id="inc-impact"
                value={newImpact}
                onChange={(e) => setNewImpact(e.target.value)}
                placeholder="Describe observable symptoms, latency, or impacted workflows…"
                rows={3}
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDeclareOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={newTitle.trim().length < 4} onClick={handleDeclareIncident}>
              Declare incident
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
