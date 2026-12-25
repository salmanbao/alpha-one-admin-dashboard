"use client";

/**
 * Provider Incident Runbook — R10 PU-02.
 *
 * Guided 4-step rapid response console for provider outages:
 *   1. Select & Assess live exposure (affected firms & in-flight payouts)
 *   2. Trip / restore Master Vault circuit breaker (real @pfaas/platform-core state)
 *   3. Log & correlate incident in Incident Center (+ optional status banner)
 *   4. Verify payout drain in Kill-Switch Verification
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  getMasterVaultVersion,
  readMasterVaultMap,
  subscribeMasterVault,
  toggleMasterCircuitBreaker,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { toast } from "@/hooks/use-toast";
import { usePayouts } from "@/lib/platform/payout-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { PROVIDERS } from "@/lib/platform/provider-catalog";
import { recordAudit } from "@/lib/platform/console-store";
import {
  createIncident,
  type IncidentSeverity,
} from "@/lib/platform/incident-center-store";
import { publishIncidentToStatusPage } from "@/lib/platform/enterprise-fleet-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  Power,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const STORAGE_KEY = "pfaas:platform-admin:provider-runbook-incidents";

interface LoggedRunbookIncident {
  id: string;
  providerId: string;
  providerName: string;
  incidentType: string;
  severity: Exclude<IncidentSeverity, "resolved">;
  description: string;
  at: string;
}

function loadLoggedIncidents(): LoggedRunbookIncident[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LoggedRunbookIncident[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const FAILURE_LABELS: Record<string, string> = {
  "rail-declined": "Rail declined",
  "invalid-beneficiary": "Invalid beneficiary",
  "insufficient-float": "Insufficient float",
  timeout: "Timeout",
  "compliance-hold": "Compliance hold",
  "fraud-suspected": "Fraud suspected",
  duplicate: "Duplicate",
  "cancelled-by-operator": "Cancelled by operator",
  other: "Other",
};

const IN_FLIGHT = ["pending", "approved", "processing", "on-hold"];

function providerStatusTone(status: string) {
  if (status === "operational") return "success" as const;
  if (status === "degraded") return "warning" as const;
  return "danger" as const;
}

export function ProviderIncidentRunbookPage() {
  const { user, router, navigate } = usePlatform();
  const payouts = usePayouts();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canExecuteRunbook =
    !isReadOnlyRole &&
    can(
      ["platform.incidents.read", "platform.emergency.manage", "platform.provider-registry.read"],
      user,
    );

  const tenantMap = useMemo(
    () => new Map(tenants.map((t) => [t.id, t.name] as const)),
    [tenants],
  );

  const vaultVersion = useSyncExternalStore(
    subscribeMasterVault,
    getMasterVaultVersion,
    () => 0,
  );
  const masterVaultMap = useMemo(() => {
    void vaultVersion;
    return readMasterVaultMap();
  }, [vaultVersion]);

  const [selectedProvider, setSelectedProvider] = useState<string | null>(
    () => router.params.provider || null,
  );
  const [incidentType, setIncidentType] = useState<string>("rail-declined");
  const [severity, setSeverity] = useState<Exclude<IncidentSeverity, "resolved">>("critical");
  const [publishBanner, setPublishBanner] = useState(false);
  const [description, setDescription] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [loggedIncidents, setLoggedIncidents] = useState<LoggedRunbookIncident[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [providerScope, setProviderScope] = useState<"payout" | "all">("payout");
  const [providerQuery, setProviderQuery] = useState("");

  useEffect(() => {
    setLoggedIncidents(loadLoggedIncidents());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(loggedIncidents));
    } catch {
      /* ignore quota */
    }
  }, [hydrated, loggedIncidents]);

  useEffect(() => {
    if (router.params.provider) {
      setSelectedProvider(router.params.provider);
    }
  }, [router.params.provider]);

  const payoutProviders = useMemo(
    () => PROVIDERS.filter((p) => p.payoutCapability !== "none"),
    [],
  );
  const baseProviders = providerScope === "payout" ? payoutProviders : PROVIDERS;
  const filteredProviders = useMemo(() => {
    const q = providerQuery.trim().toLowerCase();
    if (!q) return baseProviders;
    return baseProviders.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.type.toLowerCase().includes(q) ||
        p.payoutCapability.toLowerCase().includes(q),
    );
  }, [baseProviders, providerQuery]);

  const activePayouts = useMemo(
    () => payouts.filter((p) => IN_FLIGHT.includes(p.status)),
    [payouts],
  );
  const inFlightPayouts = useMemo(
    () => activePayouts.filter((p) => ["pending", "processing"].includes(p.status)),
    [activePayouts],
  );
  const stuckPayouts = useMemo(
    () =>
      activePayouts.filter(
        (p) =>
          p.status === "pending" &&
          p.createdAt &&
          new Date(p.createdAt).getTime() < Date.now() - 7 * 24 * 60 * 60 * 1000,
      ),
    [activePayouts],
  );

  const degradedProvidersCount = PROVIDERS.filter((p) => p.status !== "operational").length;
  const trippedBreakersCount = Object.values(masterVaultMap).filter(
    (v) => v.circuitBreakerTripped,
  ).length;

  const providerImpact = useMemo(() => {
    if (!selectedProvider) return null;
    const p = PROVIDERS.find((x) => x.id === selectedProvider);
    if (!p) return null;
    const affectedPayouts =
      p.payoutCapability === "none"
        ? []
        : payouts.filter((po) => po.method === p.payoutCapability && IN_FLIGHT.includes(po.status));
    const totalExposure = affectedPayouts.reduce((s, po) => s + po.amount, 0);
    const tenantIds = Array.from(new Set(affectedPayouts.map((po) => po.tenantId)));
    const breakerTripped = Boolean(masterVaultMap[p.id]?.circuitBreakerTripped);

    return {
      provider: p,
      affectedPayouts,
      affectedCount: affectedPayouts.length,
      totalExposure,
      tenantIds,
      breakerTripped,
    };
  }, [selectedProvider, payouts, masterVaultMap]);

  const handleToggleCircuitBreaker = (providerId: string, providerName: string, nextTripped: boolean) => {
    toggleMasterCircuitBreaker(providerId, nextTripped, user.name);
    recordAudit({
      actor: user.name,
      action: nextTripped ? "provider_runbook.breaker_tripped" : "provider_runbook.breaker_restored",
      target: providerId,
      severity: nextTripped ? "critical" : "info",
      detail: `${nextTripped ? "Tripped" : "Restored"} Master Vault circuit breaker for ${providerName} from Provider Incident Runbook.`,
    });
    toast({
      title: nextTripped ? `Circuit breaker tripped — ${providerName}` : `Circuit breaker restored — ${providerName}`,
      description: nextTripped
        ? "Pooled traffic shifted away from this provider."
        : "Provider restored to normal pooled routing.",
      variant: nextTripped ? "destructive" : "default",
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmed && selectedProvider && canExecuteRunbook) {
      setConfirmDialogOpen(true);
    }
  };

  const executeIncidentLog = () => {
    if (!selectedProvider) return;
    const p = PROVIDERS.find((x) => x.id === selectedProvider);
    const providerName = p?.name ?? selectedProvider;
    const impactText =
      description.trim() ||
      `Provider ${providerName} reported ${FAILURE_LABELS[incidentType] ?? incidentType}.`;
    const created = createIncident(
      {
        title: `${providerName}: ${FAILURE_LABELS[incidentType] ?? incidentType}`,
        severity,
        affectedTenantIds: providerImpact?.tenantIds ?? [],
        affectedServices: ["payment-processor", providerName],
        currentImpact: impactText,
        owner: user.name,
        providerId: selectedProvider,
        runbook: "RB-PAY-001",
      },
      user.name,
    );
    if (publishBanner) {
      publishIncidentToStatusPage(created.id, created.title, impactText, user.name);
    }
    recordAudit({
      actor: user.name,
      action: "console.incident_created",
      target: `provider-incident-${selectedProvider}`,
      severity: severity === "critical" ? "critical" : "warning",
      detail: `Provider incident ${incidentType} (${created.id}, ${severity}): ${impactText}${publishBanner ? " · published to status.platform.com" : ""}`,
    });
    setLoggedIncidents((prev) => [
      {
        id: created.id,
        providerId: selectedProvider,
        providerName,
        incidentType,
        severity,
        description: impactText,
        at: new Date().toLocaleTimeString(),
      },
      ...prev,
    ]);
    toast({
      title: `Incident ${created.id} initiated`,
      description: publishBanner
        ? `Logged in Incident Center and published live banner for ${providerName}.`
        : `Provider ${providerName} incident (${incidentType}) logged in Incident Center.`,
    });
    setConfirmDialogOpen(false);
    setConfirmed(false);
    setPublishBanner(false);
    setDescription("");
  };

  const step1Done = Boolean(providerImpact);
  const step2Done = Boolean(providerImpact?.breakerTripped);
  const step3Done = Boolean(
    selectedProvider && loggedIncidents.some((l) => l.providerId === selectedProvider),
  );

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
                  trippedBreakersCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : degradedProvidersCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    trippedBreakersCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : degradedProvidersCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {trippedBreakersCount > 0
                  ? `${trippedBreakersCount} circuit breaker${trippedBreakersCount === 1 ? "" : "s"} tripped`
                  : degradedProvidersCount > 0
                    ? `${degradedProvidersCount} provider${degradedProvidersCount === 1 ? "" : "s"} degraded`
                    : "All rails operational"}
              </span>
              {!canExecuteRunbook ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Provider Incident Runbook
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Assess payout exposure, trip Master Vault circuit breakers, correlate outages in Incident Center, and verify queue drain.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("kill-switch-verification")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Shield className="h-3.5 w-3.5" />
              Verify Drain
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("incident-center")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Incident Center
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("provider-registry")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              Provider Registry
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Provider runbook metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Degraded / Down</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  degradedProvidersCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {degradedProvidersCount} / {PROVIDERS.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Catalog providers non-operational</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tripped Breakers</span>
              <Power
                className={cn(
                  "h-4 w-4 shrink-0",
                  trippedBreakersCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {trippedBreakersCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Master Vault failover isolated</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">In-Flight Payouts</span>
              <Clock className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {inFlightPayouts.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Pending &amp; processing payouts</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Stuck Payouts (7d+)</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  stuckPayouts.length > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stuckPayouts.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Pending longer than 7 days</p>
          </div>
        </section>

        {/* ══ ZONE 3: 4-Step Interactive Runbook Strip ══ */}
        <div className="grid gap-2.5 rounded-xl border border-border/80 bg-sfc-low/40 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { num: "1", title: "Select & Assess", desc: "Pick an affected rail below", done: step1Done },
            { num: "2", title: "Trip Circuit Breaker", desc: "Isolate pooled traffic", done: step2Done },
            { num: "3", title: "Log & Correlate", desc: "File in Incident Center", done: step3Done },
            { num: "4", title: "Verify Drain", desc: "Snapshot & check queue", done: false, action: () => navigate("kill-switch-verification") },
          ].map((s) => (
            <div
              key={s.num}
              className={cn(
                "flex items-start gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-xs",
                s.done && "border-emerald-500/40 bg-emerald-500/5",
              )}
            >
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold",
                  s.done
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-border bg-muted text-foreground",
                )}
              >
                {s.done ? "✓" : s.num}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">{s.title}</p>
                <p className="text-[11px] text-muted-foreground">{s.desc}</p>
                {s.action ? (
                  <Button
                    size="sm"
                    variant="link"
                    className="h-auto p-0 pt-0.5 text-[11px]"
                    onClick={s.action}
                  >
                    Open verifier <ArrowRight className="ms-0.5 h-3 w-3" />
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {/* ══ ZONE 4: Incident Response Composer & Live Impact ══ */}
        <Card className="border-border/80">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <CardTitle className="text-base">Provider Incident Response</CardTitle>
              <CardDescription className="text-xs">
                Log a correlated outage to Incident Center and optionally publish a live status banner.
              </CardDescription>
            </div>
            {selectedProvider ? (
              <Button variant="outline" size="sm" onClick={() => setSelectedProvider(null)}>
                Clear selection
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Provider</Label>
                  <Select
                    value={selectedProvider ?? ""}
                    onValueChange={(v) => setSelectedProvider(v || null)}
                  >
                    <SelectTrigger className="w-full text-xs" aria-label="Provider">
                      <SelectValue placeholder="Select provider…" />
                    </SelectTrigger>
                    <SelectContent>
                      {PROVIDERS.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Incident Type</Label>
                  <Select value={incidentType} onValueChange={setIncidentType}>
                    <SelectTrigger className="w-full text-xs" aria-label="Incident Type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(FAILURE_LABELS).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Severity</Label>
                  <Select
                    value={severity}
                    onValueChange={(v) => setSeverity(v as Exclude<IncidentSeverity, "resolved">)}
                  >
                    <SelectTrigger className="w-full text-xs" aria-label="Severity">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="critical">Critical</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="incident-desc" className="text-xs">
                  Description &amp; observed symptoms
                </Label>
                <Textarea
                  id="incident-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Describe webhook errors, latency spikes, provider status ticket ID, and payout impact…"
                  className="text-xs"
                />
              </div>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="incident-confirm"
                      checked={confirmed}
                      onCheckedChange={(v) => setConfirmed(Boolean(v))}
                    />
                    <Label htmlFor="incident-confirm" className="cursor-pointer text-xs font-normal text-muted-foreground">
                      I confirm this provider incident report is accurate
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="incident-banner"
                      checked={publishBanner}
                      onCheckedChange={(v) => setPublishBanner(Boolean(v))}
                    />
                    <Label htmlFor="incident-banner" className="cursor-pointer text-xs font-normal text-muted-foreground">
                      Also publish customer banner to status.platform.com
                    </Label>
                  </div>
                </div>
                {canExecuteRunbook ? (
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!selectedProvider || !confirmed}
                  >
                    Confirm &amp; Log Incident
                  </Button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock className="h-3.5 w-3.5" /> Read-only role
                  </span>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Live Provider Impact Assessment */}
        {providerImpact ? (
          <Card className={cn("border-border/80", providerImpact.breakerTripped && "border-rose-500/50 bg-rose-500/5")}>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">
                    Impact Assessment — {providerImpact.provider.name}
                  </CardTitle>
                  <StatusBadge tone={providerStatusTone(providerImpact.provider.status)}>
                    {providerImpact.provider.status}
                  </StatusBadge>
                  {providerImpact.breakerTripped ? (
                    <Badge variant="destructive" className="text-[10px]">
                      Breaker Tripped
                    </Badge>
                  ) : null}
                </div>
                <CardDescription className="text-xs">
                  {providerImpact.provider.type} · Capability: {providerImpact.provider.payoutCapability}
                </CardDescription>
              </div>
              {canExecuteRunbook ? (
                <Button
                  size="sm"
                  variant={providerImpact.breakerTripped ? "outline" : "destructive"}
                  onClick={() =>
                    handleToggleCircuitBreaker(
                      providerImpact.provider.id,
                      providerImpact.provider.name,
                      !providerImpact.breakerTripped,
                    )
                  }
                >
                  <Power className="me-1.5 h-3.5 w-3.5" />
                  {providerImpact.breakerTripped ? "Restore Circuit Breaker" : "Trip Circuit Breaker"}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-[11px] text-muted-foreground">Affected Payouts</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {providerImpact.affectedCount}
                  </p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-[11px] text-muted-foreground">Total Exposure</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    ${providerImpact.totalExposure.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-[11px] text-muted-foreground">Tenants Affected</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
                    {providerImpact.tenantIds.length}
                  </p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <p className="text-[11px] text-muted-foreground">Latency / Error Rate</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {providerImpact.provider.latencyMs !== null ? `${providerImpact.provider.latencyMs}ms` : "—"} ·{" "}
                    {providerImpact.provider.errorRatePct !== null ? `${providerImpact.provider.errorRatePct}%` : "—"}
                  </p>
                </div>
              </div>

              {providerImpact.tenantIds.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-muted-foreground">Affected firms:</span>
                  {providerImpact.tenantIds.map((tid) => (
                    <Badge key={tid} variant="outline" className="text-[11px]">
                      {tenantMap.get(tid) ?? tid}
                    </Badge>
                  ))}
                </div>
              ) : null}

              {providerImpact.affectedPayouts.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Top in-flight payouts on this rail ({Math.min(5, providerImpact.affectedPayouts.length)} of {providerImpact.affectedPayouts.length})
                  </p>
                  <div className="divide-y rounded-lg border bg-card">
                    {providerImpact.affectedPayouts.slice(0, 5).map((po) => (
                      <button
                        key={po.id}
                        type="button"
                        onClick={() => navigate("payout-detail", { payoutId: po.id })}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs hover:bg-muted/40"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono">{po.reference}</span>
                          <span className="truncate font-medium">{po.traderName}</span>
                          <span className="hidden text-muted-foreground sm:inline">
                            {tenantMap.get(po.tenantId) ?? po.tenantId}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono tabular-nums">{formatCurrency(po.amount, po.currency)}</span>
                          <StatusBadge tone="warning">{po.status}</StatusBadge>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {/* ══ ZONE 5: Provider Status Directory & Session Log ══ */}
        <Card className="border-border/80">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Provider Status Dashboard</CardTitle>
              <CardDescription className="text-xs">
                Live health telemetry and Master Vault circuit-breaker state.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={providerQuery}
                  onChange={(e) => setProviderQuery(e.target.value)}
                  placeholder="Search providers…"
                  className="h-8 ps-8 pe-8 text-xs"
                />
                {providerQuery ? (
                  <button
                    type="button"
                    aria-label="Clear provider search"
                    onClick={() => setProviderQuery("")}
                    className="absolute end-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setProviderScope("payout")}
                  className={cn(
                    "rounded px-2.5 py-1 transition-colors",
                    providerScope === "payout"
                      ? "bg-background font-medium text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Payout Rails ({payoutProviders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setProviderScope("all")}
                  className={cn(
                    "rounded px-2.5 py-1 transition-colors",
                    providerScope === "all"
                      ? "bg-background font-medium text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  All ({PROVIDERS.length})
                </button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Provider</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-end">Latency</TableHead>
                    <TableHead className="text-end">Error %</TableHead>
                    <TableHead>Circuit Breaker</TableHead>
                    <TableHead className="text-end">Tenants</TableHead>
                    <TableHead>Capability</TableHead>
                    <TableHead className="text-end">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredProviders.map((p) => {
                    const tripped = Boolean(masterVaultMap[p.id]?.circuitBreakerTripped);
                    return (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-medium text-foreground">{p.name}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">{p.id}</div>
                        </TableCell>
                        <TableCell>
                          <StatusBadge tone={providerStatusTone(p.status)}>{p.status}</StatusBadge>
                        </TableCell>
                        <TableCell className="text-end font-mono text-xs tabular-nums">
                          {p.latencyMs !== null ? `${p.latencyMs}ms` : "—"}
                        </TableCell>
                        <TableCell className="text-end font-mono text-xs tabular-nums">
                          {p.errorRatePct !== null ? `${p.errorRatePct}%` : "—"}
                        </TableCell>
                        <TableCell>
                          <StatusBadge tone={tripped ? "danger" : "success"}>
                            {tripped ? "Tripped" : "Closed"}
                          </StatusBadge>
                        </TableCell>
                        <TableCell className="text-end tabular-nums">{p.tenantsUsing}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{p.payoutCapability}</TableCell>
                        <TableCell className="text-end">
                          <Button
                            size="sm"
                            variant={selectedProvider === p.id ? "default" : "outline"}
                            className="h-7 text-xs"
                            onClick={() => setSelectedProvider(p.id)}
                          >
                            {selectedProvider === p.id ? "Selected" : "Assess"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">
                  Incidents logged via runbook ({loggedIncidents.length})
                </p>
                <div className="flex items-center gap-2">
                  {loggedIncidents.length > 0 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-destructive"
                      onClick={() => setLoggedIncidents([])}
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear log
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => navigate("incident-center")}
                  >
                    Open Incident Center <ArrowRight className="ms-1 h-3 w-3" />
                  </Button>
                </div>
              </div>

              {loggedIncidents.length === 0 ? (
                <p className="rounded-md border border-dashed py-4 text-center text-xs text-muted-foreground">
                  No runbook incidents logged in this browser session yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {loggedIncidents.map((inc) => (
                    <div
                      key={inc.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="font-mono font-semibold">{inc.id}</span>
                        <span className="font-medium text-foreground">{inc.providerName}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {inc.incidentType}
                        </Badge>
                        <StatusBadge tone={inc.severity === "critical" ? "danger" : inc.severity === "high" ? "warning" : "info"}>
                          {inc.severity}
                        </StatusBadge>
                        <span className="truncate text-muted-foreground">{inc.description}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[11px] text-muted-foreground">{inc.at}</span>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => navigate("incident-center", { incident: inc.id })}
                        >
                          View
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </PageContent>

      <AlertDialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Provider Incident Report</AlertDialogTitle>
            <AlertDialogDescription>
              {providerImpact
                ? `Logging "${FAILURE_LABELS[incidentType] ?? incidentType}" (${severity}) for ${providerImpact.provider.name} impacts ${providerImpact.affectedCount} in-flight payout(s) across ${providerImpact.tenantIds.length} tenant(s) ($${providerImpact.totalExposure.toLocaleString()} total exposure).${publishBanner ? " A live banner will also publish to status.platform.com." : ""}`
                : "Confirm writing this provider outage incident to the platform audit log."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={executeIncidentLog}>
              Confirm &amp; Log Incident
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
