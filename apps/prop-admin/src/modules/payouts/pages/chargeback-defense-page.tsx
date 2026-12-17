"use client";

import { useMemo, useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  computeChargebackRatios,
  computeSaltedAuditHash,
  evaluatePreCheckoutRisk,
  publishCrossAppEvent,
  readFraudConsortium,
  selectCascadingMid,
  writeFraudConsortium,
  type MidRouteRule,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CreditCard,
  FileArchive,
  RefreshCw,
  Route,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

interface DisputeAlertItem {
  id: string;
  source: "Verifi RDR" | "Ethoca" | "Visa TC40" | "Mastercard Chargeback";
  traderId: string;
  traderName: string;
  traderEmail: string;
  accountId: string;
  orderId: string;
  amountUsd: number;
  reasonCode: string;
  cardBin: string;
  region: string;
  kycDocId: string;
  ipAddress: string;
  signedContractHash: string;
  tradesExecuted: number;
  status: "open_alert" | "rdr_deflected" | "auto_banned" | "evidence_submitted";
  receivedAt: string;
}

const INITIAL_ALERTS: DisputeAlertItem[] = [
  {
    id: "CB-8821",
    source: "Verifi RDR",
    traderId: "TR-4410",
    traderName: "Devon Kowalski",
    traderEmail: "devon.k@fastmail.io",
    accountId: "ACC-88401",
    orderId: "ORD-90211",
    amountUsd: 549,
    reasonCode: "13.1 Merchandise / Services Not Received",
    cardBin: "414720",
    region: "US",
    kycDocId: "PASS-US-771204",
    ipAddress: "172.58.144.22",
    signedContractHash: "sha256:9b2f88c1e74d33a90211",
    tradesExecuted: 14,
    status: "open_alert",
    receivedAt: "18m ago",
  },
  {
    id: "CB-8819",
    source: "Ethoca",
    traderId: "TR-3829",
    traderName: "Soren Lindqvist",
    traderEmail: "soren.l@nordicmail.se",
    accountId: "ACC-87904",
    orderId: "ORD-89942",
    amountUsd: 999,
    reasonCode: "4863 Cardholder Does Not Recognize",
    cardBin: "542418",
    region: "EU",
    kycDocId: "ID-SE-448219",
    ipAddress: "85.228.41.109",
    signedContractHash: "sha256:7c41aa902bd88491003a",
    tradesExecuted: 32,
    status: "open_alert",
    receivedAt: "1h ago",
  },
  {
    id: "CB-8814",
    source: "Verifi RDR",
    traderId: "TR-3201",
    traderName: "Hector Morales",
    traderEmail: "hector.m@traderbox.co",
    accountId: "ACC-86112",
    orderId: "ORD-88210",
    amountUsd: 299,
    reasonCode: "10.4 Other Fraud – Card Absent",
    cardBin: "424631",
    region: "LATAM",
    kycDocId: "ID-MX-881203",
    ipAddress: "189.203.18.77",
    signedContractHash: "sha256:2d8f0041cc330a191b44",
    tradesExecuted: 6,
    status: "rdr_deflected",
    receivedAt: "5h ago",
  },
];

const INITIAL_MIDS: MidRouteRule[] = [
  {
    id: "MID-CKO-EU",
    pspName: "Checkout.com EU Primary",
    priority: 1,
    regions: ["EU", "UK"],
    cardNetworks: ["VISA", "MASTERCARD"],
    approvalRatePct: 91.4,
    vampRatioPct: 0.44,
    enabled: true,
    dailyVolumeUsedUsd: 184_000,
    dailyCapUsd: 350_000,
  },
  {
    id: "MID-NUVEI-US",
    pspName: "Nuvei High-Risk US / Global",
    priority: 2,
    regions: ["US", "GLOBAL"],
    cardNetworks: ["VISA", "MASTERCARD", "AMEX"],
    approvalRatePct: 86.2,
    vampRatioPct: 0.62,
    enabled: true,
    dailyVolumeUsedUsd: 210_500,
    dailyCapUsd: 400_000,
  },
  {
    id: "MID-PAYOP-FAILOVER",
    pspName: "PayOp Cascading Failover",
    priority: 3,
    regions: ["GLOBAL"],
    cardNetworks: ["VISA", "MASTERCARD"],
    approvalRatePct: 81.8,
    vampRatioPct: 0.51,
    enabled: true,
    dailyVolumeUsedUsd: 62_000,
    dailyCapUsd: 250_000,
  },
  {
    id: "MID-M2P-CRYPTO",
    pspName: "Match2Pay Zero-Chargeback Crypto",
    priority: 1,
    regions: ["GLOBAL"],
    cardNetworks: ["CRYPTO"],
    approvalRatePct: 99.1,
    vampRatioPct: 0.0,
    enabled: true,
    dailyVolumeUsedUsd: 148_000,
    dailyCapUsd: 1_000_000,
  },
];

export function ChargebackDefensePage() {
  const { tenant, user } = usePlatform();
  const [alerts, setAlerts] = useState<DisputeAlertItem[]>(INITIAL_ALERTS);
  const [mids, setMids] = useState<MidRouteRule[]>(INITIAL_MIDS);
  const [evidenceTarget, setEvidenceTarget] = useState<DisputeAlertItem | null>(null);

  // Live MID Cascade Simulator
  const [simRegion, setSimRegion] = useState("EU");
  const [simNetwork, setSimNetwork] = useState<"VISA" | "MASTERCARD" | "AMEX" | "CRYPTO">("VISA");
  const [simAmount, setSimAmount] = useState("549");

  // Ethoca / Verifi RDR Descriptor Enrollment & SEON Pre-Checkout Risk State
  const [rdrDescriptor, setRdrDescriptor] = useState("APEXMARKETS*EVAL");
  const [rdrAutoRefundMax, setRdrAutoRefundMax] = useState("250");
  const [rdrAutoClawback, setRdrAutoClawback] = useState(true);
  const [enrolledDescriptors, setEnrolledDescriptors] = useState<string[]>([
    "APEXMARKETS*EVAL",
    "APEXCAPITAL*FUNDED",
  ]);
  const [seonAllowMax, setSeonAllowMax] = useState(40);
  const [seonChallengeMax, setSeonChallengeMax] = useState(75);
  const [seonTestScore, setSeonTestScore] = useState(58);

  const seonDecision = useMemo(
    () => evaluatePreCheckoutRisk(seonTestScore, seonAllowMax, seonChallengeMax),
    [seonTestScore, seonAllowMax, seonChallengeMax],
  );

  const handleEnrollDescriptor = () => {
    const clean = rdrDescriptor.trim().toUpperCase();
    if (!clean) return;
    if (!enrolledDescriptors.includes(clean)) {
      setEnrolledDescriptors((prev) => [clean, ...prev]);
    }
    recordAudit({
      action: "rdr.descriptor.enrolled",
      target: clean,
      detail: `Enrolled billing descriptor ${clean} on Ethoca + Verifi RDR (auto-refund ≤ $${rdrAutoRefundMax}, IB clawback: ${rdrAutoClawback}).`,
    });
    toast({
      title: `Descriptor Enrolled: ${clean}`,
      description: `Verifi RDR & Ethoca alerts bound with ≤ $${rdrAutoRefundMax} auto-refund rule.`,
    });
  };

  const ratios = useMemo(() => {
    const deflected = alerts.filter((a) => a.status === "rdr_deflected").length + 14;
    const openVisa = alerts.filter(
      (a) => a.status === "open_alert" && a.cardBin.startsWith("4"),
    ).length;
    return computeChargebackRatios({
      visaTxCount: 2850,
      visaDisputes: 9 + openVisa,
      visaTc40FraudAlerts: 5,
      mcTxCount: 1920,
      mcDisputes: 8,
      rdrDeflectedCount: deflected,
      avgTicketUsd: 485,
    });
  }, [alerts]);

  const routedMid = useMemo(
    () => selectCascadingMid(mids, simRegion, simNetwork, Math.max(1, Number(simAmount) || 500)),
    [mids, simAmount, simNetwork, simRegion],
  );

  const handleAutoBanAndBlacklist = (item: DisputeAlertItem) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === item.id ? { ...a, status: "auto_banned" } : a)),
    );
    // Publish salted hash to Shared Fraud Consortium
    const consortium = readFraudConsortium();
    const digest = computeSaltedAuditHash(item.traderEmail);
    if (!consortium.signals.some((s) => s.hash === digest)) {
      writeFraudConsortium({
        ...consortium,
        signals: [
          {
            id: `FC-${Date.now().toString(36).toUpperCase().slice(-4)}`,
            hash: digest,
            identifierType: "email",
            category: "chargeback_abuser",
            severity: "critical",
            reportedByTenantId: tenant.id,
            reportedByTenantLabel: tenant.name,
            confirmedIncidents: 1,
            createdAt: new Date().toISOString(),
            notes: `Auto-banned via ${item.source} dispute ${item.id} (${item.reasonCode}) after ${item.tradesExecuted} executed trades.`,
          },
          ...consortium.signals,
        ],
      });
    }
    emitLifecycle({
      entity: { kind: "chargeback", id: item.id },
      name: "chargeback.auto-banned",
      actor: "prop-admin",
      payload: {
        accountId: item.accountId,
        traderName: item.traderName,
        tenantId: tenant.id,
        actorName: user.name,
      },
      key: `autoban:${item.id}`,
    });
    publishCrossAppEvent({
      type: "chargeback.alert",
      source: "prop-admin",
      tenantId: tenant.id,
      actor: user.name,
      severity: "critical",
      title: `Chargeback Auto-Breach · ${item.accountId}`,
      detail: `${item.traderName} (${formatCurrency(item.amountUsd)}) breached, payouts frozen, and blacklisted across consortium.`,
      targetView: "fraud-consortium",
    });
    recordAudit({
      action: "chargeback.auto_ban",
      target: item.accountId,
      detail: `Dispute ${item.id} (${item.source}): auto-breach + payout freeze + consortium hash publish.`,
    });
    toast({
      title: `Auto-Breach & Blacklist Executed (${item.accountId})`,
      description: `Account breached, pending payouts frozen, and salted email hash published to PFaaS Fraud Consortium.`,
    });
  };

  const handleRdrDeflect = (item: DisputeAlertItem) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === item.id ? { ...a, status: "rdr_deflected" } : a)),
    );
    emitLifecycle({
      entity: { kind: "chargeback", id: item.id },
      name: "chargeback.alert-received",
      actor: "prop-admin",
      payload: {
        source: item.source,
        outcome: "rdr-deflected",
        orderId: item.orderId,
        actorName: user.name,
      },
      key: `rdr:${item.id}`,
    });
    toast({
      title: "RDR / Ethoca Deflection Triggered",
      description: `Issued automated pre-dispute refund for ${item.orderId} to protect Visa VAMP ratio.`,
    });
  };

  const handleSubmitEvidence = () => {
    if (!evidenceTarget) return;
    setAlerts((prev) =>
      prev.map((a) =>
        a.id === evidenceTarget.id ? { ...a, status: "evidence_submitted" } : a,
      ),
    );
    emitLifecycle({
      entity: { kind: "chargeback", id: evidenceTarget.id },
      name: "chargeback.representment-generated",
      actor: "prop-admin",
      payload: {
        kycDocId: evidenceTarget.kycDocId,
        tradesExecuted: evidenceTarget.tradesExecuted,
        actorName: user.name,
      },
      key: `evidence:${evidenceTarget.id}`,
    });
    toast({
      title: `Representment Packet Submitted (${evidenceTarget.id})`,
      description: `Bundled Sumsub KYC (${evidenceTarget.kycDocId}), IP ${evidenceTarget.ipAddress}, SHA-256 contract hash, and ${evidenceTarget.tradesExecuted} execution logs.`,
    });
    setEvidenceTarget(null);
  };

  const toggleMid = (midId: string) => {
    setMids((prev) =>
      prev.map((m) => (m.id === midId ? { ...m, enabled: !m.enabled } : m)),
    );
  };

  return (
    <Page>
      <PageHeader
        title="Chargeback Defense & Smart MID Cascading"
        description="Protect merchant acquiring ratios (Visa VAMP / Mastercard ECP), auto-breach friendly fraudsters on Ethoca/Verifi RDR alerts, and configure intelligent PSP failover."
      />
      <PageContent className="space-y-6">
        {/* Acquiring Health KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Visa VAMP Ratio (TC40 + TC15)"
            value={`${ratios.visaVampRatioPct}%`}
            deltaLabel={ratios.visaStatus === "safe" ? "Below 0.90% Visa threshold" : "Approaching Visa cap"}
            tone={ratios.visaStatus === "safe" ? "positive" : "negative"}
            icon={ShieldCheck}
          />
          <MetricCard
            label="Mastercard ECP Ratio"
            value={`${ratios.mastercardEcpRatioPct}%`}
            deltaLabel={ratios.mastercardStatus === "safe" ? "Healthy acquiring standing" : "Review BIN traffic"}
            tone={ratios.mastercardStatus === "safe" ? "positive" : "warning"}
            icon={CreditCard}
          />
          <MetricCard
            label="RDR / Ethoca Deflections (30d)"
            value={String(ratios.rdrDeflectedCount)}
            deltaLabel={`${formatCurrency(ratios.preventedLossUsd)} VAMP volume protected`}
            tone="positive"
            icon={ShieldAlert}
          />
          <MetricCard
            label="Open Pre-Dispute Alerts"
            value={String(alerts.filter((a) => a.status === "open_alert").length)}
            deltaLabel="SLA: Respond within 24h window"
            tone="warning"
            icon={AlertTriangle}
          />
        </div>

        <Tabs defaultValue="alerts" className="space-y-4">
          <TabsList>
            <TabsTrigger value="alerts">Ethoca / Verifi RDR Alert Queue</TabsTrigger>
            <TabsTrigger value="cascading">Smart PSP / MID Cascading Router</TabsTrigger>
            <TabsTrigger value="rdr-seon">RDR Enrollment &amp; SEON Risk Thresholds</TabsTrigger>
          </TabsList>

          {/* TAB 1: DISPUTE ALERTS & 1-CLICK EVIDENCE / AUTO-BAN */}
          <TabsContent value="alerts" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Live Pre-Dispute &amp; Chargeback Queue</CardTitle>
                <CardDescription>
                  1-click auto-breach freezes the trading login, holds payouts, and publishes a salted hash to the PFaaS Fraud Consortium.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5">Alert / Source</th>
                        <th className="px-4 py-2.5">Trader &amp; Account</th>
                        <th className="px-4 py-2.5">Reason / BIN</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Defense Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {alerts.map((item) => (
                        <tr key={item.id} className="hover:bg-muted/20">
                          <td className="px-4 py-3">
                            <div className="font-mono font-semibold text-foreground">{item.id}</div>
                            <Badge variant="outline" className="mt-1 text-[10px]">
                              {item.source} · {item.receivedAt}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-foreground">{item.traderName}</div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {item.accountId} · {item.tradesExecuted} trades executed
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-foreground">{item.reasonCode}</div>
                            <div className="font-mono text-[10.5px] text-muted-foreground">
                              BIN {item.cardBin} · {item.region} · IP {item.ipAddress}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                            {formatCurrency(item.amountUsd)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              variant={
                                item.status === "open_alert"
                                  ? "destructive"
                                  : item.status === "auto_banned"
                                    ? "secondary"
                                    : "default"
                              }
                              className="text-[10px]"
                            >
                              {item.status.replace("_", " ").toUpperCase()}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => setEvidenceTarget(item)}
                              >
                                <FileArchive className="mr-1 h-3 w-3" />
                                Evidence Packet
                              </Button>
                              {item.status === "open_alert" ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    className="h-7 text-[11px]"
                                    onClick={() => handleRdrDeflect(item)}
                                  >
                                    RDR Deflect
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    className="h-7 text-[11px]"
                                    onClick={() => handleAutoBanAndBlacklist(item)}
                                  >
                                    <Ban className="mr-1 h-3 w-3" />
                                    Auto-Breach + Ban
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: SMART PSP / MID CASCADING ROUTER */}
          <TabsContent value="cascading" className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Route className="h-4 w-4 text-primary" />
                  Active Acquirer MIDs &amp; Daily Volume Caps
                </CardTitle>
                <CardDescription>
                  Transactions automatically cascade to the next healthy MID if VAMP exceeds 0.90%, daily cap is reached, or a BIN declines.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5">Priority / PSP MID</th>
                        <th className="px-4 py-2.5">Regions &amp; Rails</th>
                        <th className="px-4 py-2.5 text-right">Auth Rate</th>
                        <th className="px-4 py-2.5 text-right">VAMP %</th>
                        <th className="px-4 py-2.5 text-right">Daily Cap Used</th>
                        <th className="px-4 py-2.5 text-right">State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {mids.map((m) => (
                        <tr key={m.id} className="hover:bg-muted/20">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-foreground">
                              #{m.priority} · {m.pspName}
                            </div>
                            <div className="font-mono text-[10.5px] text-muted-foreground">{m.id}</div>
                          </td>
                          <td className="px-4 py-3 font-mono text-[10.5px]">
                            {m.regions.join(", ")} · {m.cardNetworks.join("/")}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {m.approvalRatePct}%
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            <span
                              className={
                                m.vampRatioPct >= 0.75
                                  ? "font-bold text-destructive"
                                  : "text-emerald-600 dark:text-emerald-400"
                              }
                            >
                              {m.vampRatioPct.toFixed(2)}%
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {formatCurrency(m.dailyVolumeUsedUsd)} / {formatCurrency(m.dailyCapUsd)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              size="sm"
                              variant={m.enabled ? "outline" : "secondary"}
                              className="h-7 text-[11px]"
                              onClick={() => toggleMid(m.id)}
                            >
                              {m.enabled ? "Active" : "Paused"}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <RefreshCw className="h-4 w-4 text-primary" />
                  Live Cascade Route Tester
                </CardTitle>
                <CardDescription>
                  Test which acquirer MID handles a checkout attempt under current caps and VAMP ratios.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label className="text-xs">Cardholder Region</Label>
                  <Select value={simRegion} onValueChange={setSimRegion}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EU">EU</SelectItem>
                      <SelectItem value="UK">UK</SelectItem>
                      <SelectItem value="US">US</SelectItem>
                      <SelectItem value="LATAM">LATAM</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Card / Payment Network</Label>
                  <Select
                    value={simNetwork}
                    onValueChange={(v) =>
                      setSimNetwork(v as "VISA" | "MASTERCARD" | "AMEX" | "CRYPTO")
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="VISA">VISA</SelectItem>
                      <SelectItem value="MASTERCARD">MASTERCARD</SelectItem>
                      <SelectItem value="AMEX">AMEX</SelectItem>
                      <SelectItem value="CRYPTO">CRYPTO (Zero-CB)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sim-amt" className="text-xs">Checkout Ticket (USD)</Label>
                  <Input
                    id="sim-amt"
                    type="number"
                    value={simAmount}
                    onChange={(e) => setSimAmount(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>

                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-[11px] font-medium text-muted-foreground">Selected Primary Route</div>
                  {routedMid ? (
                    <div className="mt-1 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-4 w-4" />
                        {routedMid.pspName}
                      </div>
                      <div className="font-mono text-[10.5px] text-muted-foreground">
                        {routedMid.id} · Auth {routedMid.approvalRatePct}% · VAMP {routedMid.vampRatioPct}%
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 font-semibold text-destructive">
                      No eligible MID available (all matching routes paused, capped, or above VAMP limit).
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: ETHOCA / VERIFI RDR ENROLLMENT & SEON PRE-CHECKOUT RISK */}
          <TabsContent value="rdr-seon" className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Ethoca &amp; Verifi RDR Descriptor Enrollment</span>
                </CardTitle>
                <CardDescription>
                  Register billing descriptors so pre-dispute alerts resolve automatically within 24h before counting against Visa VAMP.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="rdr-desc" className="text-xs">Billing Descriptor</Label>
                    <Input
                      id="rdr-desc"
                      value={rdrDescriptor}
                      onChange={(e) => setRdrDescriptor(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rdr-cap" className="text-xs">Auto-Refund Threshold ($ USD)</Label>
                    <Input
                      id="rdr-cap"
                      type="number"
                      min={25}
                      value={rdrAutoRefundMax}
                      onChange={(e) => setRdrAutoRefundMax(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-md border bg-muted/25 px-3 py-2.5">
                  <div>
                    <p className="font-medium">Auto-Ban Trader + Affiliate Clawback on RDR</p>
                    <p className="text-[11px] text-muted-foreground">
                      Instantly breaches evaluation login and triggers negative Tracknow S2S clawback.
                    </p>
                  </div>
                  <Switch checked={rdrAutoClawback} onCheckedChange={setRdrAutoClawback} />
                </div>
                <Button size="sm" onClick={handleEnrollDescriptor}>
                  Enroll / Update RDR Descriptor
                </Button>
                <div className="space-y-1.5 border-t pt-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Active Enrolled Descriptors ({enrolledDescriptors.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {enrolledDescriptors.map((d) => (
                      <Badge key={d} variant="secondary" className="font-mono text-[10px]">
                        {d} · Auto-Refund ≤ ${rdrAutoRefundMax}
                      </Badge>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                  <span>SEON / Fingerprint Pre-Checkout Risk Thresholds</span>
                </CardTitle>
                <CardDescription>
                  Score checkout sessions before card authorization to block serial chargebackers and multi-account VPN farms.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="seon-allow" className="text-xs">Allow Max (0–N)</Label>
                    <Input
                      id="seon-allow"
                      type="number"
                      min={10}
                      max={65}
                      value={seonAllowMax}
                      onChange={(e) => setSeonAllowMax(Number(e.target.value) || 40)}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="seon-chal" className="text-xs">Force 3DS2 / KYC Max</Label>
                    <Input
                      id="seon-chal"
                      type="number"
                      min={45}
                      max={95}
                      value={seonChallengeMax}
                      onChange={(e) => setSeonChallengeMax(Number(e.target.value) || 75)}
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="seon-slider" className="text-xs font-semibold">
                      Simulate Checkout Risk Score: <span className="font-mono">{seonTestScore} / 100</span>
                    </Label>
                    <Badge
                      variant={
                        seonDecision.action === "allow"
                          ? "default"
                          : seonDecision.action === "force_3ds2_kyc"
                            ? "secondary"
                            : "destructive"
                      }
                      className="text-[10px] uppercase"
                    >
                      {seonDecision.action.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <input
                    id="seon-slider"
                    type="range"
                    min={0}
                    max={100}
                    value={seonTestScore}
                    onChange={(e) => setSeonTestScore(Number(e.target.value))}
                    className="w-full accent-primary"
                  />
                  <p className="text-muted-foreground">{seonDecision.reason}</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Representment Evidence Packet Generator Dialog */}
        <Dialog open={Boolean(evidenceTarget)} onOpenChange={(o) => !o && setEvidenceTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Compelling Evidence 3.0 Representment Packet</DialogTitle>
              <DialogDescription>
                Auto-assembled forensic evidence bundle for dispute {evidenceTarget?.id} ({evidenceTarget?.orderId}).
              </DialogDescription>
            </DialogHeader>
            {evidenceTarget ? (
              <div className="space-y-2.5 text-xs">
                <div className="rounded-lg border border-border bg-muted/25 p-3 space-y-1.5 font-mono text-[11px]">
                  <div>Trader: {evidenceTarget.traderName} ({evidenceTarget.traderEmail})</div>
                  <div>Sumsub Verified ID: {evidenceTarget.kycDocId} (Liveness Match 99.4%)</div>
                  <div>Checkout &amp; Login IP: {evidenceTarget.ipAddress} ({evidenceTarget.region})</div>
                  <div>Signed Contract Seal: {evidenceTarget.signedContractHash}</div>
                  <div>Service Consumption Proof: {evidenceTarget.tradesExecuted} live MT5/cTrader fills on {evidenceTarget.accountId}</div>
                </div>
                <p className="text-muted-foreground">
                  Includes timestamped PDF of signed Funded Trader Agreement, IP session telemetry matching checkout + trading login, and full execution blotter CSV.
                </p>
              </div>
            ) : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEvidenceTarget(null)}>
                Cancel
              </Button>
              <Button onClick={handleSubmitEvidence}>
                Submit Packet to Acquirer
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
