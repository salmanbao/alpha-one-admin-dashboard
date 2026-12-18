"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ReceiptText,
  Wallet,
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
  updateVendorPayableStatus,
  useEnterpriseFleet,
} from "@/lib/platform/enterprise-fleet-store";
import { reconcileVendorPayable } from "@/lib/platform/enterprise-fleet-logic";

export function VendorPayablesPage() {
  const { user } = usePlatform();
  const { vendorPayables } = useEnterpriseFleet();

  const rows = useMemo(
    () =>
      vendorPayables.map((bill) => ({
        bill,
        recon: reconcileVendorPayable(bill),
      })),
    [vendorPayables],
  );

  const summary = useMemo(() => {
    const totalWholesale = vendorPayables.reduce((s, b) => s + b.wholesaleInvoiceUsd, 0);
    const totalRecovery = vendorPayables.reduce((s, b) => s + b.meteredTenantRecoveryUsd, 0);
    const netMargin = totalRecovery - totalWholesale;
    const leakageCount = rows.filter((r) => r.recon.leakageFlag).length;
    return { totalWholesale, totalRecovery, netMargin, leakageCount };
  }, [vendorPayables, rows]);

  const handleExport = () => {
    exportToCsv(
      rows,
      [
        { key: "vendor", header: "Vendor", value: (r) => r.bill.vendor },
        { key: "category", header: "Category", value: (r) => r.bill.category },
        { key: "invoice", header: "Invoice #", value: (r) => r.bill.invoiceNumber },
        { key: "wholesale", header: "Wholesale AP (USD)", value: (r) => r.bill.wholesaleInvoiceUsd },
        { key: "recovery", header: "Metered Tenant Recovery (USD)", value: (r) => r.bill.meteredTenantRecoveryUsd },
        { key: "margin", header: "Net Margin (USD)", value: (r) => r.recon.grossMarginUsd },
        { key: "leakage", header: "Leakage Alert", value: (r) => (r.recon.leakageFlag ? "YES" : "No") },
        { key: "status", header: "AP Status", value: (r) => r.bill.status },
      ],
      "wholesale-vendor-payables-cogs.csv",
    );
  };

  return (
    <Page>
      <PageHeader
        title="Wholesale Vendor Payables (AP) & COGS Reconciliation"
        description="Reconcile outbound wholesale invoices from Sumsub, MetaQuotes/TradeLocker, Riseworks, Postmark, and AWS against metered tenant pass-through billing to stop silent COGS leakage."
        icon={ReceiptText}
        actions={
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export AP Ledger CSV
          </Button>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Monthly Wholesale AP"
            value={formatCurrency(summary.totalWholesale)}
            deltaLabel={`${vendorPayables.length} vendor invoices`}
            icon={ReceiptText}
          />
          <MetricCard
            label="Metered Tenant Recovery"
            value={formatCurrency(summary.totalRecovery)}
            deltaLabel="Pass-through + usage overages"
            icon={Wallet}
          />
          <MetricCard
            label="Infrastructure Net Margin"
            value={formatCurrency(summary.netMargin)}
            deltaLabel="Recovery minus wholesale COGS"
            icon={FileSpreadsheet}
            tone={summary.netMargin >= 0 ? "positive" : "negative"}
          />
          <MetricCard
            label="Unbilled Leakage Alerts"
            value={summary.leakageCount}
            deltaLabel="Negative or <10% margin bills"
            icon={AlertTriangle}
            tone={summary.leakageCount > 0 ? "negative" : "positive"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Outbound Vendor AP Ledger vs. Metered Tenant Consumption</CardTitle>
            <CardDescription>
              Highlights wholesale invoices where upstream provider charges exceed tenant consumption recovery so Finance can audit overage metering before approving payment.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendor & Invoice</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Wholesale Cost</TableHead>
                  <TableHead className="text-right">Metered Recovery</TableHead>
                  <TableHead className="text-right">Net COGS Margin</TableHead>
                  <TableHead>AP Status</TableHead>
                  <TableHead className="text-right">Approval</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ bill, recon }) => (
                  <TableRow key={bill.id}>
                    <TableCell>
                      <div className="font-medium">{bill.vendor}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {bill.invoiceNumber} · Due {bill.dueDate}
                      </div>
                      {recon.leakageReason ? (
                        <div className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                          {recon.leakageReason}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone="muted">{bill.category}</StatusBadge>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {formatCurrency(bill.wholesaleInvoiceUsd)}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {formatCurrency(bill.meteredTenantRecoveryUsd)}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      <div className={recon.grossMarginUsd < 0 ? "font-semibold text-rose-600" : "font-semibold text-emerald-600"}>
                        {recon.grossMarginUsd >= 0 ? "+" : ""}
                        {formatCurrency(recon.grossMarginUsd)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{recon.grossMarginPct}%</div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        tone={
                          bill.status === "paid"
                            ? "success"
                            : bill.status === "approved"
                              ? "info"
                              : bill.status === "disputed"
                                ? "danger"
                                : "warning"
                        }
                      >
                        {bill.status.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {bill.status === "pending_review" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                updateVendorPayableStatus(bill.id, "disputed", user.name);
                                toast({
                                  title: "Vendor invoice disputed",
                                  description: `Flagged ${bill.invoiceNumber} for wholesale usage reconciliation.`,
                                });
                              }}
                            >
                              Dispute
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => {
                                updateVendorPayableStatus(bill.id, "approved", user.name);
                                toast({
                                  title: "AP invoice approved",
                                  description: `${bill.vendor} (${bill.invoiceNumber}) queued for wire disbursement.`,
                                });
                              }}
                            >
                              Approve
                            </Button>
                          </>
                        )}
                        {bill.status === "approved" && (
                          <Button
                            size="sm"
                            onClick={() => {
                              updateVendorPayableStatus(bill.id, "paid", user.name);
                              toast({
                                title: "AP bill marked paid",
                                description: `Settled ${formatCurrency(bill.wholesaleInvoiceUsd)} to ${bill.vendor}.`,
                              });
                            }}
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Mark Paid
                          </Button>
                        )}
                        {bill.status === "paid" && (
                          <span className="text-xs text-muted-foreground">Paid {bill.paidAt}</span>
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
