"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  computeSaltedAuditHash,
  getFraudConsortiumVersion,
  matchFraudConsortiumIdentifier,
  publishCrossAppEvent,
  readFraudConsortium,
  subscribeFraudConsortium,
  writeFraudConsortium,
  type FraudSignalCategory,
} from "@pfaas/platform-core";
import {
  CheckCircle2,
  Fingerprint,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";

const CONSORTIUM_TENANTS = [
  { id: "tenant-alpha", name: "Alpha Capital Markets" },
  { id: "tenant-beta", name: "Beta Funded LLC" },
  { id: "tenant-gamma", name: "Gamma Starter Prop" },
  { id: "tenant-delta", name: "Delta Institutional Futures" },
];

export function FraudConsortiumPage() {
  const { user } = usePlatform();

  const version = useSyncExternalStore(
    subscribeFraudConsortium,
    getFraudConsortiumVersion,
    () => 0,
  );
  const state = useMemo(() => {
    void version;
    return readFraudConsortium();
  }, [version]);

  // Publish new salted hash signal
  const [rawIdentifier, setRawIdentifier] = useState("");
  const [idType, setIdType] = useState<"email" | "wallet" | "kyc_doc" | "device_fp">("email");
  const [category, setCategory] = useState<FraudSignalCategory>("chargeback_abuser");
  const [severity, setSeverity] = useState<"high" | "critical">("critical");
  const [notes, setNotes] = useState("");

  // Live lookup tester
  const [lookupInput, setLookupInput] = useState("chargeback.ring@proton.me");
  const lookupHit = useMemo(
    () => matchFraudConsortiumIdentifier(lookupInput, state),
    [lookupInput, state],
  );

  const toggleTenantOptIn = (tenantId: string) => {
    const opted = state.optedInTenantIds.includes(tenantId);
    const nextIds = opted
      ? state.optedInTenantIds.filter((id) => id !== tenantId)
      : [...state.optedInTenantIds, tenantId];
    writeFraudConsortium({ ...state, optedInTenantIds: nextIds });
    toast({
      title: opted ? "Tenant Opted Out of Consortium" : "Tenant Enrolled in Fraud Consortium",
      description: `Updated cross-tenant privacy-preserving shield governance for ${tenantId}.`,
    });
  };

  const handlePublishSignal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawIdentifier.trim()) {
      toast({
        title: "Identifier required",
        description: "Enter an email, wallet address, KYC document ID, or device fingerprint to hash.",
        variant: "destructive",
      });
      return;
    }
    const digest = computeSaltedAuditHash(rawIdentifier);
    const created = {
      id: `FC-${Date.now().toString(36).toUpperCase().slice(-4)}`,
      hash: digest,
      identifierType: idType,
      category,
      severity,
      reportedByTenantId: "platform",
      reportedByTenantLabel: "PFaaS Fleet Risk Desk",
      confirmedIncidents: 1,
      createdAt: new Date().toISOString(),
      notes: notes.trim() || "Confirmed cross-firm abuse vector sealed via salted SHA-256 hash.",
    };
    writeFraudConsortium({
      ...state,
      signals: [created, ...state.signals.filter((s) => s.hash !== digest)],
    });
    emitLifecycle({
      entity: { kind: "consortium", id: created.id },
      name: "consortium.signal-published",
      actor: "platform-admin",
      payload: {
        idType,
        category,
        optedInCount: state.optedInTenantIds.length,
        actorName: user.name,
      },
      key: created.id,
    });
    publishCrossAppEvent({
      type: "consortium.flagged",
      source: "platform-admin",
      tenantId: "platform",
      actor: user.name,
      severity: "critical",
      title: `Consortium Alert Broadcast · ${created.id}`,
      detail: `New ${severity.toUpperCase()} ${category.replace(/_/g, " ")} hash synced to Prop Admin KYC screens.`,
      targetView: "kyc-overview",
    });
    recordAudit({
      actor: user.name,
      action: "fraud_consortium.publish_signal",
      target: created.id,
      severity: "warning",
      detail: `Hashed ${idType} (${digest.slice(0, 14)}...) and broadcast to opted-in tenants.`,
    });
    setRawIdentifier("");
    setNotes("");
    toast({
      title: `Salted Hash ${created.id} Broadcast`,
      description: `Raw PII discarded; salted digest synced to ${state.optedInTenantIds.length} opted-in Prop Firm Admin KYC desks.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Cross-Tenant Fraud & Abuse Consortium"
        description="Privacy-preserving salted SHA-256 hash intelligence network protecting opted-in prop firms from friendly-fraud rings, KYC forgers, and cross-firm arbitrage clusters."
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Opted-In Prop Firms"
            value={`${state.optedInTenantIds.length} / ${CONSORTIUM_TENANTS.length}`}
            deltaLabel="GDPR/PII-safe salted SHA-256 only"
            tone="positive"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Active Salted Hash Signals"
            value={String(state.signals.length)}
            deltaLabel="Synced live to Prop Admin KYC screening"
            icon={Fingerprint}
          />
          <MetricCard
            label="Critical Chargeback Rings"
            value={String(state.signals.filter((s) => s.severity === "critical").length)}
            deltaLabel="Auto-flagged at KYC & checkout"
            tone="negative"
            icon={ShieldAlert}
          />
          <MetricCard
            label="Raw PII Stored"
            value="0 Bytes"
            deltaLabel="One-way salted cryptographic digests"
            tone="positive"
            icon={CheckCircle2}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Publish Salted Signal Form */}
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Plus className="h-4 w-4 text-primary" />
                Hash &amp; Broadcast Confirmed Fraud Signal
              </CardTitle>
              <CardDescription>
                Raw identifier is hashed locally with the consortium salt and immediately discarded.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePublishSignal} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label htmlFor="fc-raw" className="text-xs">Raw Identifier (Hashed Before Storage)</Label>
                  <Input
                    id="fc-raw"
                    value={rawIdentifier}
                    onChange={(e) => setRawIdentifier(e.target.value)}
                    placeholder="e.g. fraudster@mail.io or TRC-20 wallet"
                    className="h-9 font-mono text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Identifier Type</Label>
                    <Select
                      value={idType}
                      onValueChange={(v) =>
                        setIdType(v as "email" | "wallet" | "kyc_doc" | "device_fp")
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="email">Email Address</SelectItem>
                        <SelectItem value="wallet">Crypto Payout Wallet</SelectItem>
                        <SelectItem value="kyc_doc">KYC Document ID</SelectItem>
                        <SelectItem value="device_fp">Device Fingerprint</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Severity</Label>
                    <Select
                      value={severity}
                      onValueChange={(v) => setSeverity(v as "high" | "critical")}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="critical">Critical</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Abuse Category</Label>
                  <Select
                    value={category}
                    onValueChange={(v) => setCategory(v as FraudSignalCategory)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="chargeback_abuser">Friendly-Fraud Chargeback Ring</SelectItem>
                      <SelectItem value="kyc_forgery">Synthetic / Forged KYC Document</SelectItem>
                      <SelectItem value="hft_latency_arb">HFT / Latency Arbitrage Cluster</SelectItem>
                      <SelectItem value="payout_wallet_cluster">Shared Payout Wallet Cluster</SelectItem>
                      <SelectItem value="multi_account_hedging">Cross-Firm Mirrored Hedging</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fc-notes" className="text-xs">Forensic Summary (Non-PII)</Label>
                  <Input
                    id="fc-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Disputed 3 Visa evaluations after max-DD breach"
                    className="h-9 text-xs"
                  />
                </div>
                <Button type="submit" className="w-full">
                  Seal Salted Hash &amp; Broadcast to Opted-In Firms
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Opt-In Governance & Live Lookup */}
          <div className="space-y-6 lg:col-span-7">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Search className="h-4 w-4 text-primary" />
                  Live Salted Hash Lookup Tester
                </CardTitle>
                <CardDescription>
                  Verify instant cryptographic matching (try <code>chargeback.ring@proton.me</code> or <code>PASS-UK-99812044</code>).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <Input
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
                {lookupHit ? (
                  <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-destructive">
                    <div className="font-semibold">
                      MATCH FOUND · {lookupHit.id} ({lookupHit.category.replace(/_/g, " ").toUpperCase()})
                    </div>
                    <div className="mt-1 font-mono text-[10.5px]">Digest: {lookupHit.hash}</div>
                    <div className="mt-1 text-[11px]">{lookupHit.notes}</div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-3 text-emerald-700 dark:text-emerald-400">
                    Clean — no matching salted hash in consortium registry.
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Tenant Opt-In Consent Governance</CardTitle>
                <CardDescription>
                  Only opted-in firms contribute and receive consortium screening matches.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2.5 sm:grid-cols-2 text-xs">
                {CONSORTIUM_TENANTS.map((t) => {
                  const enabled = state.optedInTenantIds.includes(t.id);
                  return (
                    <div
                      key={t.id}
                      className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-3"
                    >
                      <div>
                        <div className="font-semibold text-foreground">{t.name}</div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">{t.id}</div>
                      </div>
                      <Switch
                        checked={enabled}
                        onCheckedChange={() => toggleTenantOptIn(t.id)}
                      />
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Salted Registry Table */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Salted Cryptographic Signal Registry</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Signal ID &amp; Hash</th>
                    <th className="px-4 py-2.5">Type / Category</th>
                    <th className="px-4 py-2.5">Originating Firm</th>
                    <th className="px-4 py-2.5">Forensic Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {state.signals.map((sig) => (
                    <tr key={sig.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-foreground">{sig.id}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">{sig.hash}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={sig.severity === "critical" ? "destructive" : "secondary"}
                          className="text-[10px]"
                        >
                          {sig.identifierType} · {sig.category.replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{sig.reportedByTenantLabel}</div>
                        <div className="text-[10.5px] text-muted-foreground">
                          {sig.confirmedIncidents} confirmed incident(s)
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{sig.notes}</td>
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
