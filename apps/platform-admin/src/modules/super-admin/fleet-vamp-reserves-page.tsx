"use client";

import { useMemo, useState } from "react";
import {
  AlertOctagon,
  CreditCard,
  Download,
  Lock,
  ShieldAlert,
  Vault,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import {
  adjustTenantRollingReserve,
  toggleVampCardThrottle,
  useEnterpriseFleet,
  type TenantVampRecord,
} from "@/lib/platform/enterprise-fleet-store";
import { evaluateTenantVampHealth } from "@/lib/platform/enterprise-fleet-logic";

export function FleetVampReservesPage() {
  const { user } = usePlatform();
  const { vampRecords } = useEnterpriseFleet();

  const [reserveTarget, setReserveTarget] = useState<TenantVampRecord | null>(null);
  const [deltaUsd, setDeltaUsd] = useState("15000");
  const [nextRatePct, setNextRatePct] = useState("10");

  const evaluated = useMemo(
    () =>
      vampRecords.map((rec) => ({
        rec,
        health: evaluateTenantVampHealth(rec),
      })),
    [vampRecords],
  );

  const summary = useMemo(() => {
    const totalReserveHeld = vampRecords.reduce((s, r) => s + r.reserveHeldUsd, 0);
    const throttledCount = vampRecords.filter((r) => r.cardCheckoutThrottled).length;
    const warningOrBreach = evaluated.filter((x) => x.health.status !== "healthy").length;
    const peakVamp = evaluated.reduce((m, x) => Math.max(m, x.health.vampCombinedRatioPct), 0);
    return { totalReserveHeld, throttledCount, warningOrBreach, peakVamp };
  }, [vampRecords, evaluated]);

  const openReserveModal = (rec: TenantVampRecord, recommendedPct: number) => {
    setReserveTarget(rec);
    setDeltaUsd("15000");
    setNextRatePct(String(recommendedPct));
  };

  const handleReserveSubmit = (direction: "hold" | "release") => {
    if (!reserveTarget) return;
    const amt = Math.abs(Number(deltaUsd) || 0);
    if (amt <= 0) return;
    const signed = direction === "hold" ? amt : -amt;
    const rate = Number(nextRatePct) || reserveTarget.reserveRatePct;
    adjustTenantRollingReserve(reserveTarget.id, signed, rate, user.name);
    toast({
      title: direction === "hold" ? "Rolling reserve held" : "Rolling reserve released",
      description: `${formatCurrency(amt)} ${direction === "hold" ? "added to" : "released from"} ${reserveTarget.tenantName} 90-day security reserve.`,
    });
    setReserveTarget(null);
  };

  const handleExport = () => {
    exportToCsv(
      evaluated,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.rec.tenantName },
        { key: "processor", header: "Processor", value: (r) => r.rec.processor },
        { key: "tx", header: "30d Card Tx", value: (r) => r.rec.cardTxCount30d },
        { key: "cb", header: "Chargeback Ratio (%)", value: (r) => r.health.chargebackRatioPct },
        { key: "vamp", header: "Visa VAMP Combined (%)", value: (r) => r.health.vampCombinedRatioPct },
        { key: "throttled", header: "Card Checkout Throttled", value: (r) => (r.rec.cardCheckoutThrottled ? "Yes" : "No") },
        { key: "reserve", header: "Rolling Reserve Held (USD)", value: (r) => r.rec.reserveHeldUsd },
      ],
      "fleet-vamp-reserves.csv",
    );
  };

  return (
    <Page>
      <PageHeader
        title="Fleet Chargeback (VAMP/ECP) & Rolling Reserve Console"
        description="Monitor cross-tenant Visa VAMP (0.90% combined ceiling) and Mastercard ECP thresholds, enforce automated 0.80% card-checkout throttling, and manage 90-day tenant rolling security reserves."
        icon={Vault}
        actions={
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export VAMP CSV
          </Button>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Fleet Rolling Reserve Pool"
            value={formatCurrency(summary.totalReserveHeld)}
            deltaLabel="90-day chargeback collateral"
            icon={Vault}
          />
          <MetricCard
            label="Peak Tenant VAMP Ratio"
            value={`${summary.peakVamp.toFixed(2)}%`}
            deltaLabel="Visa VAMP breach ceiling: 0.90%"
            icon={AlertOctagon}
            tone={summary.peakVamp >= 0.9 ? "negative" : summary.peakVamp >= 0.8 ? "warning" : "positive"}
          />
          <MetricCard
            label="At-Risk / Breached Firms"
            value={summary.warningOrBreach}
            deltaLabel="Above 0.80% auto-throttle trigger"
            icon={ShieldAlert}
            tone={summary.warningOrBreach > 0 ? "negative" : "positive"}
          />
          <MetricCard
            label="Card Checkouts Throttled"
            value={summary.throttledCount}
            deltaLabel="Rerouted to Crypto / Wire rails"
            icon={CreditCard}
            tone={summary.throttledCount > 0 ? "warning" : "default"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tenant Chargeback Ratio Leaderboard & Rolling Reserve Ledger</CardTitle>
            <CardDescription>
              Any tenant reaching 0.80% Visa VAMP combined ratio (Disputes + TC40 Fraud Alerts / Card Tx) automatically triggers card-rail throttling to protect the shared PayFac master MID.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant & Processor</TableHead>
                  <TableHead className="text-right">30d Card Tx / Vol</TableHead>
                  <TableHead className="text-right">Disputes / TC40</TableHead>
                  <TableHead className="text-right">VAMP Combined</TableHead>
                  <TableHead className="text-right">Rolling Reserve (90d)</TableHead>
                  <TableHead>Card Checkout</TableHead>
                  <TableHead className="text-right">Controls</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {evaluated.map(({ rec, health }) => (
                  <TableRow key={rec.id}>
                    <TableCell>
                      <div className="font-medium">{rec.tenantName}</div>
                      <div className="text-xs text-muted-foreground">MID: {rec.processor}</div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      <div>{rec.cardTxCount30d.toLocaleString()} tx</div>
                      <div className="text-muted-foreground">{formatCurrency(rec.monthlyCardVolumeUsd)}</div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {rec.disputeCount30d} CB / {rec.tc40FraudAlerts30d} TC40
                    </TableCell>
                    <TableCell className="text-right">
                      <StatusBadge
                        tone={
                          health.status === "vamp_breach"
                            ? "danger"
                            : health.status === "throttle_warning"
                              ? "warning"
                              : "success"
                        }
                      >
                        {health.vampCombinedRatioPct.toFixed(2)}%
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      <div className="font-semibold">{formatCurrency(rec.reserveHeldUsd)}</div>
                      <div className="text-muted-foreground">
                        {rec.reserveRatePct}% held · Rec: {health.recommendedReservePct}%
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={rec.cardCheckoutThrottled ? "danger" : "success"}>
                        {rec.cardCheckoutThrottled ? "Throttled (Crypto/Wire)" : "Card Rails Open"}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openReserveModal(rec, health.recommendedReservePct)}
                        >
                          Reserve
                        </Button>
                        <Button
                          size="sm"
                          variant={rec.cardCheckoutThrottled ? "outline" : "destructive"}
                          onClick={() => {
                            toggleVampCardThrottle(rec.id, user.name);
                            toast({
                              title: rec.cardCheckoutThrottled
                                ? `Card rails restored for ${rec.tenantName}`
                                : `Card rails throttled for ${rec.tenantName}`,
                              description: rec.cardCheckoutThrottled
                                ? "Tenant may resume Visa/Mastercard checkout processing."
                                : "Checkout dynamically shifted to Crypto & Wire to protect master MID.",
                            });
                          }}
                        >
                          <Lock className="mr-1 h-3 w-3" />
                          {rec.cardCheckoutThrottled ? "Unthrottle" : "Throttle"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      <Dialog open={!!reserveTarget} onOpenChange={(o) => !o && setReserveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adjust Rolling Reserve — {reserveTarget?.tenantName}</DialogTitle>
            <DialogDescription>
              Hold additional security collateral or release matured 90-day reserve tranches to tenant settlement.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="vr-amt">Tranche Amount (USD)</Label>
              <Input
                id="vr-amt"
                type="number"
                value={deltaUsd}
                onChange={(e) => setDeltaUsd(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="vr-rate">Rolling Reserve Rate (%)</Label>
              <Input
                id="vr-rate"
                type="number"
                value={nextRatePct}
                onChange={(e) => setNextRatePct(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReserveTarget(null)}>Cancel</Button>
            <Button variant="outline" onClick={() => handleReserveSubmit("release")}>
              Release Tranche
            </Button>
            <Button onClick={() => handleReserveSubmit("hold")}>
              Hold Collateral
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
