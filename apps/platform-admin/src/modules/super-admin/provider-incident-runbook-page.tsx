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
import { useState, useMemo } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { usePayouts } from "@/lib/platform/payout-store";
import { Provider, PROVIDERS } from "@/lib/platform/provider-catalog";
import { recordAudit } from "@/lib/platform/console-store";
import { ArrowRight } from "lucide-react";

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
  const { user } = usePlatform();
  const payouts = usePayouts();
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [incidentType, setIncidentType] = useState<string>("rail-declined");
  const [description, setDescription] = useState("");
  const [confirmed, setConfirmed] = useState(false);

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

  const handleProviderSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedProvider(e.target.value || null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmed && selectedProvider) {
      const p = PROVIDERS.find((x) => x.id === selectedProvider);
      recordAudit({
        actor: user.name,
        action: "console.incident_created",
        target: `provider-incident-${selectedProvider}`,
        severity: "critical",
        detail: `Provider incident ${incidentType}: ${description || "No additional details"}. Provider: ${p?.name ?? selectedProvider}`,
        tenantId: undefined,
      });
      toast({
        title: "Incident initiated",
        description: `Provider ${p?.name ?? selectedProvider} incident (${incidentType}) recorded in audit trail.`,
        variant: "default",
      });
      setConfirmed(false);
      setDescription("");
      setSelectedProvider(null);
    }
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
                  <select
                    value={selectedProvider ?? ""}
                    onChange={handleProviderSelect}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="">Select Provider</option>
                    {providerOptions.map((id) => (
                      <option key={id} value={id}>
                        {payoutProviders.find((p) => p.id === id)?.name || id}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1.5">
                    Incident Type
                  </label>
                  <select
                    value={incidentType}
                    onChange={(e) => setIncidentType(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="rail-declined">Rail Decline</option>
                    <option value="invalid-beneficiary">Invalid Beneficiary</option>
                    <option value="insufficient-float">Insufficient Float</option>
                    <option value="timeout">Timeout</option>
                    <option value="compliance-hold">Compliance Hold</option>
                    <option value="fraud-suspected">Fraud Suspected</option>
                    <option value="duplicate">Duplicate Transaction</option>
                    <option value="cancelled-by-operator">Cancelled by Operator</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  Description
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder="Describe the incident, affected providers, and impact on payouts"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label htmlFor="incident-confirm" className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    id="incident-confirm"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  I confirm this incident report is accurate
                </label>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}