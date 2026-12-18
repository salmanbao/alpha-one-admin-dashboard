"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Send,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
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
  flagCmeTenantAuditNotice,
  useEnterpriseFleet,
} from "@/lib/platform/enterprise-fleet-store";
import { reconcileCmeExchangeFees } from "@/lib/platform/enterprise-fleet-logic";

export function ExchangeDataCompliancePage() {
  const { user } = usePlatform();
  const { cmeAudits } = useEnterpriseFleet();

  const rows = useMemo(
    () =>
      cmeAudits.map((row) => ({
        row,
        recon: reconcileCmeExchangeFees(row),
      })),
    [cmeAudits],
  );

  const totals = useMemo(() => {
    const totalNonPro = cmeAudits.reduce((s, r) => s + r.nonProSeats, 0);
    const totalPro = cmeAudits.reduce((s, r) => s + r.proSeats, 0);
    const discrepancies = cmeAudits.reduce((s, r) => s + r.flaggedProDiscrepancies, 0);
    const penaltyExposure = rows.reduce((s, r) => s + r.recon.discrepancyPenaltyExposureUsd, 0);
    return { totalNonPro, totalPro, discrepancies, penaltyExposure };
  }, [cmeAudits, rows]);

  const handleExportMonthlyCmeReport = () => {
    exportToCsv(
      rows,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.row.tenantName },
        { key: "vendor", header: "Feed Vendor", value: (r) => r.row.feedVendor },
        { key: "exchanges", header: "Exchanges", value: (r) => r.row.exchanges.join(" / ") },
        { key: "nonPro", header: "Non-Pro Attested Seats", value: (r) => r.row.nonProSeats },
        { key: "pro", header: "Professional Seats", value: (r) => r.row.proSeats },
        { key: "flagged", header: "Pro Discrepancies", value: (r) => r.row.flaggedProDiscrepancies },
        { key: "expected", header: "Expected CME Fee (USD)", value: (r) => r.recon.expectedExchangeFeeUsd },
        { key: "billed", header: "Billed to Tenant (USD)", value: (r) => r.row.billedToTenantUsd },
        { key: "status", header: "Audit Status", value: (r) => r.recon.status },
      ],
      "cme-monthly-redistribution-audit.csv",
    );
  };

  return (
    <Page>
      <PageHeader
        title="Futures Exchange (CME) Redistribution Audit Console"
        description="Aggregate Non-Professional vs. Professional market-data attestations across CME, CBOT, NYMEX, and COMEX via Rithmic, Tradovate, and CQG to prevent six-figure exchange audit penalties."
        icon={FileSpreadsheet}
        actions={
          <Button size="sm" onClick={handleExportMonthlyCmeReport}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export Monthly CME CSV
          </Button>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Non-Pro Attested Seats"
            value={totals.totalNonPro.toLocaleString()}
            deltaLabel="$12/mo bundle pass-through"
            icon={Building}
          />
          <MetricCard
            label="Professional Seats"
            value={totals.totalPro.toLocaleString()}
            deltaLabel="$135/mo exchange fee"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Pro-Status Discrepancies"
            value={totals.discrepancies}
            deltaLabel="Corporate/registered mismatches"
            icon={AlertTriangle}
            tone={totals.discrepancies > 0 ? "negative" : "positive"}
          />
          <MetricCard
            label="Audit Penalty Exposure"
            value={formatCurrency(totals.penaltyExposure)}
            deltaLabel="Monthly retroactive fee risk"
            icon={FileSpreadsheet}
            tone={totals.penaltyExposure > 0 ? "warning" : "positive"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tenant Exchange Feed Attestation & Fee Reconciliation</CardTitle>
            <CardDescription>
              Reconciles monthly exchange subscriber counts reported to CME Group against metered tenant invoices and flags traders using corporate entities under Non-Pro declarations.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant & Feed Vendor</TableHead>
                  <TableHead>Exchanges</TableHead>
                  <TableHead className="text-right">Non-Pro / Pro</TableHead>
                  <TableHead className="text-right">Flagged Pro</TableHead>
                  <TableHead className="text-right">Expected vs. Billed</TableHead>
                  <TableHead>Audit Status</TableHead>
                  <TableHead className="text-right">Remediation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ row, recon }) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="font-medium">{row.tenantName}</div>
                      <div className="text-xs text-muted-foreground">
                        Vendor: {row.feedVendor} · Synced {new Date(row.lastAttestationSyncAt).toLocaleDateString()}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.exchanges.join(", ")}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {row.nonProSeats.toLocaleString()} / {row.proSeats}
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular-nums">
                      <span className={row.flaggedProDiscrepancies > 0 ? "text-rose-600" : "text-emerald-600"}>
                        {row.flaggedProDiscrepancies}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      <div>Exp: {formatCurrency(recon.expectedExchangeFeeUsd)}</div>
                      <div className="text-muted-foreground">Billed: {formatCurrency(row.billedToTenantUsd)}</div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        tone={
                          recon.status === "reconciled"
                            ? "success"
                            : recon.status === "audit_risk"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {recon.status.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant={row.flaggedProDiscrepancies > 0 ? "default" : "outline"}
                        disabled={row.flaggedProDiscrepancies === 0}
                        onClick={() => {
                          flagCmeTenantAuditNotice(row.id, user.name);
                          toast({
                            title: "CME re-attestation notice dispatched",
                            description: `Sent Pro-status remediation order to ${row.tenantName} and logged compliance audit.`,
                          });
                        }}
                      >
                        <Send className="mr-1.5 h-3.5 w-3.5" />
                        {row.flaggedProDiscrepancies > 0 ? "Issue Pro Notice" : "Compliant"}
                      </Button>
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
