"use client";

/**
 * Provider Incident Runbook — R10 PU-02.
 *
 * Rapid response workflow for provider outages affecting payouts.
 * Shows provider inventory, incident response workflow, and verification.
 *
 * Contents:
 *   • Provider pool selection (with in-flight payout count)
 *   • Incident type selection (rail-declined, invalid beneficiary, etc.)
 *   • Description field for incident details
 *   • Confirmation dialog with provider-specific impact
 *   • Audit trail logging to console
 *   • Provider status dashboard
 */
import { useState, useMemo, useEffect } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { toast } from "@/hooks/use-toast";
import { usePayouts } from "@/lib/platform/payout-store";
import { PROVIDERS } from "@/lib/platform/provider-catalog";
import { recordAudit } from "@/lib/platform/console-store";
import { createIncident } from "@/lib/platform/incident-center-store";
import { ArrowRight, CheckCircle2 } from "lucide-react";

const STORAGE_KEY = "pfaas:platform-admin:provider-runbook-incidents";

interface LoggedRunbookIncident {
  id: string;
  providerName: string;
  incidentType: string;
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

export function ProviderIncidentRunbookPage() {
  const { user, router, navigate } = usePlatform();
  const payouts = usePayouts();
  const [selectedProvider, setSelectedProvider] = useState<string | null>(
    () => router.params.provider || null,
  );
  const [incidentType, setIncidentType] = useState<string>("rail-declined");
  const [description, setDescription] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [loggedIncidents, setLoggedIncidents] = useState<LoggedRunbookIncident[]>(loadLoggedIncidents);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(loggedIncidents));
    } catch {
      /* ignore quota */
    }
  }, [loggedIncidents]);

  useEffect(() => {
    if (router.params.provider) {
      setSelectedProvider(router.params.provider);
    }
  }, [router.params.provider]);

  const payoutProviders = PROVIDERS.filter((p) => p.payoutCapability !== "none");
  const providerOptions = payoutProviders.map((p) => p.id);

  const activePayouts = payouts.filter((p) =>
    IN_FLIGHT.includes(p.status),
  );
  const inFlightPayouts = activePayouts.filter(
    (p) => ["pending", "processing"].includes(p.status),
  );
  const stuckPayouts = activePayouts.filter(
    (p) =>
      p.status === "pending" &&
      p.createdAt &&
      new Date(p.createdAt).getTime() < Date.now() - 7 * 24 * 60 * 60 * 1000,
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmed && selectedProvider) {
      setConfirmDialogOpen(true);
    }
  };

  const executeIncidentLog = () => {
    if (!selectedProvider) return;
    const p = PROVIDERS.find((x) => x.id === selectedProvider);
    const providerName = p?.name ?? selectedProvider;
    const created = createIncident(
      {
        title: `${providerName}: ${FAILURE_LABELS[incidentType] ?? incidentType}`,
        severity: "critical",
        affectedTenantIds: Array.from(
          new Set(
            payouts
              .filter((po) => p && po.method === p.payoutCapability && IN_FLIGHT.includes(po.status))
              .map((po) => po.tenantId),
          ),
        ),
        affectedServices: ["payment-processor", providerName],
        currentImpact: description.trim() || `Provider ${providerName} reported ${FAILURE_LABELS[incidentType] ?? incidentType}.`,
        owner: user.name,
        providerId: selectedProvider,
        runbook: "RB-PAY-001",
      },
      user.name,
    );
    recordAudit({
      actor: user.name,
      action: "console.incident_created",
      target: `provider-incident-${selectedProvider}`,
      severity: "critical",
      detail: `Provider incident ${incidentType} (${created.id}): ${description || "No additional details"}. Provider: ${providerName}`,
      tenantId: undefined,
    });
    setLoggedIncidents((prev) => [
      {
        id: created.id,
        providerName,
        incidentType,
        description: description || "No additional details",
        at: new Date().toLocaleTimeString(),
      },
      ...prev,
    ]);
    toast({
      title: `Incident ${created.id} initiated`,
      description: `Provider ${providerName} incident (${incidentType}) logged in Incident Center & audit trail.`,
      variant: "default",
    });
    setConfirmDialogOpen(false);
    setConfirmed(false);
    setDescription("");
    setSelectedProvider(null);
  };

  const providerImpact = useMemo(() => {
    if (!selectedProvider) return null;
    const p = PROVIDERS.find((x) => x.id === selectedProvider);
    if (!p) return null;
    const affectedPayouts = payouts.filter(
      (po) => po.method === p.payoutCapability && IN_FLIGHT.includes(po.status),
    );
    const totalExposure = affectedPayouts.reduce((s, po) => s + po.amount, 0);
    const tenantsAffected = new Set(affectedPayouts.map((po) => po.tenantId)).size;

    return {
      provider: p,
      affectedCount: affectedPayouts.length,
      totalExposure,
      tenantsAffected,
    };
  }, [selectedProvider, payouts]);

  return (
    <Page>
      <PageHeader
        title="Provider Incident Runbook"
        description="Rapid response workflow for provider outages affecting payouts (R10 PU-02)"
        icon={ArrowRight}
      />
      <PageContent>
        <Card className="mb-6">
          <CardHeader className="flex justify-between items-center">
            <CardTitle>Provider Incident Response</CardTitle>
            <Button variant="outline" size="sm" onClick={() => setSelectedProvider(null)}>
              Clear selection
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">
                    Provider
                  </label>
                  <Select
                    value={selectedProvider ?? ""}
                    onValueChange={(v) => setSelectedProvider(v || null)}
                  >
                    <SelectTrigger className="w-full" aria-label="Provider">
                      <SelectValue placeholder="Select Provider" />
                    </SelectTrigger>
                    <SelectContent>
                      {providerOptions.map((id) => (
                        <SelectItem key={id} value={id}>
                          {payoutProviders.find((p) => p.id === id)?.name || id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">
                    Incident Type
                  </label>
                  <Select value={incidentType} onValueChange={setIncidentType}>
                    <SelectTrigger className="w-full" aria-label="Incident Type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="rail-declined">Rail Decline</SelectItem>
                      <SelectItem value="invalid-beneficiary">Invalid Beneficiary</SelectItem>
                      <SelectItem value="insufficient-float">Insufficient Float</SelectItem>
                      <SelectItem value="timeout">Timeout</SelectItem>
                      <SelectItem value="compliance-hold">Compliance Hold</SelectItem>
                      <SelectItem value="fraud-suspected">Fraud Suspected</SelectItem>
                      <SelectItem value="duplicate">Duplicate Transaction</SelectItem>
                      <SelectItem value="cancelled-by-operator">Cancelled by Operator</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="incident-desc" className="block text-xs font-medium text-foreground mb-1.5">
                  Description
                </Label>
                <Textarea
                  id="incident-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Describe the incident, affected providers, and impact on payouts"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Checkbox
                    id="incident-confirm"
                    checked={confirmed}
                    onCheckedChange={(v) => setConfirmed(!!v)}
                  />
                  <Label htmlFor="incident-confirm" className="text-sm font-normal text-muted-foreground cursor-pointer">
                    I confirm this incident report is accurate
                  </Label>
                </div>
                <Button
                  type="submit"
                  variant="default"
                  size="sm"
                  disabled={!selectedProvider || !confirmed}
                >
                  Confirm &amp; Log Incident
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Provider Impact Assessment */}
        {providerImpact && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Provider Impact Assessment</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 mb-4">
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Provider</p>
                  <p className="text-sm font-bold">{providerImpact.provider.name}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Affected Payouts</p>
                  <p className="text-lg font-bold tabular-nums">{providerImpact.affectedCount}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Total Exposure</p>
                  <p className="text-lg font-bold tabular-nums">
                    ${providerImpact.totalExposure.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Tenants Affected</p>
                  <p className="text-lg font-bold tabular-nums">{providerImpact.tenantsAffected}</p>
                </div>
              </div>
              <div className="text-sm text-muted-foreground">
                {providerImpact.provider.name} ({providerImpact.provider.payoutCapability}) —
                status: {providerImpact.provider.status}. Incident type: {FAILURE_LABELS[incidentType] ?? incidentType}.
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="flex flex-row justify-between items-center">
            <CardTitle>Provider Status Dashboard</CardTitle>
            <Badge variant="secondary" className="text-xs tabular-nums">{payoutProviders.length} providers</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border bg-card p-4">
                <h4 className="text-xs font-medium text-muted-foreground mb-1">In-Flight Payouts</h4>
                <div className="text-xl font-bold tabular-nums text-foreground">
                  {inFlightPayouts.length} payouts
                </div>
              </div>
              <div className="rounded-lg border bg-card p-4">
                <h4 className="text-xs font-medium text-muted-foreground mb-1">Stuck Payouts (7d+)</h4>
                <div className="text-xl font-bold tabular-nums text-foreground">
                  {stuckPayouts.length} payouts
                </div>
              </div>
            </div>

            <div className="rounded-lg border bg-card overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b bg-muted/30">
                    <th className="px-4 py-2 text-xs font-medium text-muted-foreground">ID</th>
                    <th className="px-4 py-2 text-xs font-medium text-muted-foreground">Name</th>
                    <th className="px-4 py-2 text-xs font-medium text-muted-foreground">Status</th>
                    <th className="px-4 py-2 text-xs font-medium text-muted-foreground text-right">Tenants</th>
                    <th className="px-4 py-2 text-xs font-medium text-muted-foreground">Capability</th>
                    <th className="px-4 py-2 text-xs font-medium text-muted-foreground text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {payoutProviders.map((p) => (
                    <tr key={p.id} className="border-b last:border-b-0">
                      <td className="px-4 py-2 font-mono text-xs">{p.id}</td>
                      <td className="px-4 py-2 font-medium">{p.name}</td>
                      <td className="px-4 py-2 text-xs">{p.status}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{p.tenantsUsing}</td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">{p.payoutCapability}</td>
                      <td className="px-4 py-2 text-right">
                        <Button
                          size="sm"
                          variant={selectedProvider === p.id ? "default" : "outline"}
                          onClick={() => setSelectedProvider(p.id)}
                        >
                          {selectedProvider === p.id ? "Selected" : "Assess"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {loggedIncidents.length > 0 && (
              <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold">Incidents logged this session ({loggedIncidents.length})</p>
                  <Button size="sm" variant="ghost" onClick={() => navigate("incident-center")}>
                    Open Incident Center
                  </Button>
                </div>
                {loggedIncidents.map((inc) => (
                  <div key={inc.id} className="flex items-center justify-between rounded border bg-background px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="font-medium">{inc.providerName}</span>
                      <Badge variant="outline" className="text-[10px]">{inc.incidentType}</Badge>
                      <span className="text-muted-foreground">{inc.description}</span>
                    </div>
                    <span className="font-mono text-muted-foreground">{inc.at}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </PageContent>

      <AlertDialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Provider Incident Report</AlertDialogTitle>
            <AlertDialogDescription>
              {providerImpact
                ? `Logging "${FAILURE_LABELS[incidentType] ?? incidentType}" for ${providerImpact.provider.name} impacts ${providerImpact.affectedCount} in-flight payout(s) across ${providerImpact.tenantsAffected} tenant(s) ($${providerImpact.totalExposure.toLocaleString()} total exposure).`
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