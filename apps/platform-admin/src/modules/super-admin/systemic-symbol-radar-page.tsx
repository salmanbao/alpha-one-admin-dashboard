"use client";

import { useMemo } from "react";
import {
  Activity,
  BellRing,
  Download,
  Radar,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCompact, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
  dispatchFleetSymbolRiskAlert,
  escalateSyndicateCluster,
  useEnterpriseFleet,
} from "@/lib/platform/enterprise-fleet-store";
import { evaluateSymbolConcentration } from "@/lib/platform/enterprise-fleet-logic";

export function SystemicSymbolRadarPage() {
  const { user, navigate } = usePlatform();
  const { symbolExposures, syndicates } = useEnterpriseFleet();

  const evaluatedSymbols = useMemo(
    () =>
      symbolExposures.map((sym) => ({
        sym,
        risk: evaluateSymbolConcentration(sym),
      })),
    [symbolExposures],
  );

  const summary = useMemo(() => {
    const gross = evaluatedSymbols.reduce((s, x) => s + x.risk.grossNotionalUsd, 0);
    const maxNet = evaluatedSymbols.reduce(
      (m, x) => Math.max(m, Math.abs(x.risk.netDirectionalUsd)),
      0,
    );
    const criticalSymbols = evaluatedSymbols.filter((x) => x.risk.riskTier === "critical").length;
    const openSyndicates = syndicates.filter((c) => c.status !== "mitigated").length;
    return { gross, maxNet, criticalSymbols, openSyndicates };
  }, [evaluatedSymbols, syndicates]);

  const handleExport = () => {
    exportToCsv(
      evaluatedSymbols,
      [
        { key: "symbol", header: "Symbol", value: (r) => r.sym.symbol },
        { key: "asset", header: "Asset Class", value: (r) => r.sym.assetClass },
        { key: "long", header: "Long Notional (USD)", value: (r) => r.sym.longNotionalUsd },
        { key: "short", header: "Short Notional (USD)", value: (r) => r.sym.shortNotionalUsd },
        { key: "net", header: "Net Directional (USD)", value: (r) => r.risk.netDirectionalUsd },
        { key: "skew", header: "Directional Skew (%)", value: (r) => r.risk.skewPct },
        { key: "tier", header: "Risk Tier", value: (r) => r.risk.riskTier },
      ],
      "systemic-symbol-concentration.csv",
    );
  };

  return (
    <Page>
      <PageHeader
        title="Cross-Tenant Systemic Symbol & Toxic-Flow Radar"
        description="Real-time net directional concentration across every prop firm ahead of CPI/NFP catalysts, plus sub-500ms cross-tenant syndicate detection."
        icon={Radar}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate("fraud-consortium")}>
              <ShieldAlert className="mr-1.5 h-3.5 w-3.5" />
              Fraud Consortium
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Exposure CSV
            </Button>
          </>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Fleet Gross Open Notional"
            value={`$${formatCompact(summary.gross)}`}
            deltaLabel="Aggregated across 16 firms"
            icon={Activity}
          />
          <MetricCard
            label="Peak Single-Symbol Net"
            value={`$${formatCompact(summary.maxNet)}`}
            deltaLabel="Highest one-sided tail risk"
            icon={TrendingUp}
            tone="warning"
          />
          <MetricCard
            label="Critical Concentration Symbols"
            value={summary.criticalSymbols}
            deltaLabel="Above $50M net or 65% skew"
            icon={Radar}
            tone={summary.criticalSymbols > 0 ? "negative" : "positive"}
          />
          <MetricCard
            label="Active Toxic-Flow Syndicates"
            value={summary.openSyndicates}
            deltaLabel="Synchronized <500ms clusters"
            icon={ShieldAlert}
            tone={summary.openSyndicates > 0 ? "negative" : "positive"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fleet-Wide Symbol Directional Concentration</CardTitle>
            <CardDescription>
              Detects systemic payout-surge exposure when multiple prop firms are stacked on the same side of XAUUSD, NAS100, or FX majors ahead of macro catalysts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol & Catalyst</TableHead>
                  <TableHead className="text-right">Long Notional</TableHead>
                  <TableHead className="text-right">Short Notional</TableHead>
                  <TableHead className="text-right">Net Directional</TableHead>
                  <TableHead className="text-right">Skew / Firms</TableHead>
                  <TableHead>Risk Tier</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {evaluatedSymbols.map(({ sym, risk }) => (
                  <TableRow key={sym.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">{sym.symbol}</span>
                        <StatusBadge tone="muted">{sym.assetClass}</StatusBadge>
                      </div>
                      <div className="text-xs text-muted-foreground">{sym.upcomingCatalyst}</div>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      ${formatCompact(sym.longNotionalUsd)}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      ${formatCompact(sym.shortNotionalUsd)}
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular-nums">
                      {risk.dominantSide} ${formatCompact(Math.abs(risk.netDirectionalUsd))}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      <div>{risk.skewPct}% skew</div>
                      <div className="text-muted-foreground">
                        {sym.activeTenants}/{sym.totalTenants} tenants
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        tone={
                          risk.riskTier === "critical"
                            ? "danger"
                            : risk.riskTier === "elevated"
                              ? "warning"
                              : "success"
                        }
                      >
                        {risk.riskTier}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant={risk.riskTier === "critical" ? "destructive" : "outline"}
                        onClick={() => {
                          dispatchFleetSymbolRiskAlert(sym.id, user.name);
                          toast({
                            title: `Fleet Risk Alert sent for ${sym.symbol}`,
                            description: `Broadcasted directional hedging warning to ${sym.activeTenants} affected prop firms.`,
                          });
                        }}
                      >
                        <BellRing className="mr-1.5 h-3.5 w-3.5" />
                        {sym.alertDispatchedAt ? "Re-Push Alert" : "Push Risk Alert"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Synchronized Cross-Tenant Toxic-Flow Syndicates</CardTitle>
            <CardDescription>
              Flags accounts across 2+ independent prop firms firing identical or inverse-hedged orders within 500ms from shared VPS/ASN fingerprints.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cluster & Fingerprint</TableHead>
                  <TableHead>Affected Prop Firms</TableHead>
                  <TableHead className="text-right">Latency Window</TableHead>
                  <TableHead className="text-right">Exposure</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Escalation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {syndicates.map((syn) => (
                  <TableRow key={syn.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold">{syn.id}</span>
                        <StatusBadge tone="info">{syn.symbol}</StatusBadge>
                        <span className="text-xs text-muted-foreground">{syn.accountCount} accounts</span>
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                        {syn.sharedFingerprint}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {syn.affectedTenantNames.join(", ")}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      {syn.latencyWindowMs}ms
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular-nums">
                      {formatCurrency(syn.estimatedExposureUsd)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        tone={
                          syn.status === "mitigated"
                            ? "success"
                            : syn.status === "escalated_consortium"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {syn.status.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {syn.status !== "escalated_consortium" && syn.status !== "mitigated" && (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => {
                              escalateSyndicateCluster(syn.id, "escalated_consortium", user.name);
                              toast({
                                title: "Escalated to Fraud Consortium",
                                description: `${syn.id} (${syn.accountCount} accounts) published to cross-tenant consortium blacklist.`,
                              });
                            }}
                          >
                            Escalate Consortium
                          </Button>
                        )}
                        {syn.status !== "mitigated" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              escalateSyndicateCluster(syn.id, "mitigated", user.name);
                              toast({
                                title: "Syndicate marked mitigated",
                                description: `${syn.id} risk containment confirmed.`,
                              });
                            }}
                          >
                            Mark Mitigated
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
