"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DataTable } from "@/components/platform/data-table";
import { usePayouts } from "@/lib/platform/payout-store";
import { tenants as allTenants } from "@/lib/platform/mock-data";
import { formatCurrency } from "@/components/platform/status";
import { DollarSign, AlertTriangle, Globe, Download, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";

export function PayoutCurrencyExposurePage() {
  const { user, navigate } = usePlatform();
  const payouts = usePayouts();
  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null);

  const allPayouts = useMemo(() => payouts, [payouts]);

  const byCurrency = useMemo(() => {
    const map = new Map<string, {
      currency: string;
      paidCount: number;
      paidAmount: number;
      pendingCount: number;
      pendingAmount: number;
      processingCount: number;
      processingAmount: number;
      rejectedCount: number;
      rejectedAmount: number;
      totalAmount: number;
      tenants: Set<string>;
    }>();
    for (const p of allPayouts) {
      const entry = map.get(p.currency) ?? {
        currency: p.currency,
        paidCount: 0,
        paidAmount: 0,
        pendingCount: 0,
        pendingAmount: 0,
        processingCount: 0,
        processingAmount: 0,
        rejectedCount: 0,
        rejectedAmount: 0,
        totalAmount: 0,
        tenants: new Set<string>(),
      };
      entry.totalAmount += p.amount;
      entry.tenants.add(p.tenantId);
      if (p.status === "paid") {
        entry.paidCount++;
        entry.paidAmount += p.amount;
      } else if (p.status === "pending") {
        entry.pendingCount++;
        entry.pendingAmount += p.amount;
      } else if (p.status === "processing" || p.status === "approved") {
        entry.processingCount++;
        entry.processingAmount += p.amount;
      } else if (p.status === "rejected") {
        entry.rejectedCount++;
        entry.rejectedAmount += p.amount;
      }
      map.set(p.currency, entry);
    }
    return [...map.values()].sort((a, b) => b.totalAmount - a.totalAmount);
  }, [allPayouts]);

  const byTenantCurrency = useMemo(() => {
    const map = new Map<string, {
      tenantId: string;
      tenantName: string;
      currency: string;
      count: number;
      amount: number;
    }>();
    for (const p of allPayouts) {
      const key = `${p.tenantId}:${p.currency}`;
      const entry = map.get(key) ?? {
        tenantId: p.tenantId,
        tenantName: p.tenantName ?? p.tenantId,
        currency: p.currency,
        count: 0,
        amount: 0,
      };
      entry.count++;
      entry.amount += p.amount;
      map.set(key, entry);
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }, [allPayouts]);

  const totalExposure = byCurrency.reduce((s, c) => s + c.totalAmount, 0);
  const currenciesCount = byCurrency.length;

  const handleExport = () => {
    exportToCsv(
      byCurrency,
      [
        { key: "currency", header: "Currency", value: (c) => c.currency },
        { key: "tenants", header: "Tenants", value: (c) => c.tenants.size },
        { key: "totalAmount", header: "Total Amount", value: (c) => c.totalAmount },
        { key: "paidAmount", header: "Paid Amount", value: (c) => c.paidAmount },
        { key: "paidCount", header: "Paid Count", value: (c) => c.paidCount },
        { key: "pendingAmount", header: "Pending Amount", value: (c) => c.pendingAmount },
        { key: "processingAmount", header: "Processing Amount", value: (c) => c.processingAmount },
        { key: "rejectedAmount", header: "Rejected Amount", value: (c) => c.rejectedAmount },
      ],
      `payout-currency-exposure-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.currency_exposure.exported",
      target: "currency-exposure",
      severity: "info",
      detail: `Exported currency exposure report (${byCurrency.length} currencies).`,
    });
    toast({ title: "CSV exported", description: `Exported ${byCurrency.length} currency breakdown rows.` });
  };

  return (
    <Page>
      <PageHeader
        title="Payout Currency Exposure"
        description="Aggregate payout obligations by native currency across all tenants without synthetic FX conversion."
        icon={Globe}
        actions={
          <Button variant="outline" size="sm" onClick={handleExport} disabled={byCurrency.length === 0}>
            <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
        }
      />
      <PageContent className="p-4">
        <div className="grid gap-3 sm:grid-cols-4 mb-6">
          <MetricCard label="Total Exposure" value={`${currenciesCount} currencies`} icon={Globe} tone="positive" />
          <MetricCard label="Total Amount" value={`${totalExposure.toLocaleString()} (mixed)`} icon={DollarSign} tone="positive" />
          <MetricCard label="Currencies" value={currenciesCount} icon={Globe} tone="default" />
          <MetricCard label="Tenants" value={allTenants.filter(t => t.id !== "platform").length} icon={Globe} tone="default" />
        </div>

        {byCurrency.length > 0 ? (
          <Card className="mb-6">
            <CardHeader className="pb-2">
              <h2 className="text-sm font-semibold">Aggregate Payout Obligations by Native Currency</h2>
              <p className="text-xs text-muted-foreground">Gross scheduled &amp; settled volume per payout currency rail</p>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={byCurrency.map((c) => ({ currency: c.currency, totalAmount: c.totalAmount }))}
                xKey="currency"
                yKey="totalAmount"
                color="#16a34a"
                height={200}
                formatValue={(v) => v.toLocaleString()}
              />
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardContent className="p-0">
            <DataTable
              columns={[{
                key: "currency",
                header: "Currency",
                cell: (c) => <span className="text-sm font-medium">{c.currency}</span>,
              }, {
                key: "tenants",
                header: "Tenants",
                cell: (c) => <span className="font-mono text-sm">{c.tenants.size}</span>,
                numeric: true,
              }, {
                key: "totalAmount",
                header: "Total Amount",
                numeric: true,
                cell: (c) => <span className="font-mono text-sm tabular-nums">{formatCurrency(c.totalAmount, c.currency)}</span>,
              }, {
                key: "paidAmount",
                header: "Paid",
                numeric: true,
                cell: (c) => <span className="font-mono text-sm text-emerald-600">{formatCurrency(c.paidAmount, c.currency)}</span>,
              }, {
                key: "paidCount",
                header: "Paid Count",
                numeric: true,
                cell: (c) => <span className="font-mono text-sm">{c.paidCount}</span>,
              }, {
                key: "pendingAmount",
                header: "Pending",
                numeric: true,
                cell: (c) => <span className="font-mono text-sm text-amber-600">{formatCurrency(c.pendingAmount, c.currency)}</span>,
              }, {
                key: "pendingCount",
                header: "Pending Count",
                numeric: true,
                cell: (c) => <span className="font-mono text-sm">{c.pendingCount}</span>,
              }, {
                key: "processingAmount",
                header: "Processing",
                numeric: true,
                cell: (c) => <span className="font-mono text-sm text-blue-600">{formatCurrency(c.processingAmount, c.currency)}</span>,
              }, {
                key: "rejectedAmount",
                header: "Rejected",
                numeric: true,
                cell: (c) => <span className="font-mono text-sm text-rose-600">{formatCurrency(c.rejectedAmount, c.currency)}</span>,
              }]}
              data={byCurrency}
              rowKey={(c) => c.currency}
              onRowClick={(c) => setSelectedCurrency(c.currency)}
              pageSize={20}
              emptyTitle="No payout data"
              emptyDescription="No payouts available to analyze."
            />
          </CardContent>
        </Card>

        <div className="mt-8">
          <Card>
            <CardContent className="p-4">
              <h3 className="text-lg font-semibold mb-4">Per-Tenant Currency Breakdown</h3>
              <DataTable
                columns={[{
                  key: "tenant",
                  header: "Tenant",
                  cell: (c) => <span className="text-sm font-medium">{c.tenantName}</span>,
                }, {
                  key: "currency",
                  header: "Currency",
                  cell: (c) => <span className="font-mono text-sm">{c.currency}</span>,
                }, {
                  key: "count",
                  header: "Count",
                  numeric: true,
                  cell: (c) => <span className="font-mono text-sm">{c.count}</span>,
                }, {
                  key: "amount",
                  header: "Amount",
                  numeric: true,
                  cell: (c) => <span className="font-mono text-sm tabular-nums">{formatCurrency(c.amount, c.currency)}</span>,
                }]}
                data={byTenantCurrency}
                rowKey={(c) => `${c.tenantId}:${c.currency}`}
                onRowClick={(c) => navigate("tenant-detail", { id: c.tenantId })}
                pageSize={25}
                emptyTitle="No data"
                emptyDescription="No tenant-currency data available."
              />
            </CardContent>
          </Card>
        </div>

        <div className="mt-4 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          <p className="font-medium text-foreground mb-1 flex items-center gap-1">
            <AlertTriangle className="h-4 w-4" /> Methodology
          </p>
          <ul className="list-disc list-inside space-y-1">
            <li>Currency exposure is reported in each payout&apos;s native settlement currency without synthetic FX conversion.</li>
            <li>Cross-currency liquidity netting requires live treasury FX feeds configured in Settlement Integrations.</li>
            <li>Click any currency row to inspect per-tenant exposure and open individual firm ledgers.</li>
          </ul>
        </div>
      </PageContent>

      <Sheet
        open={selectedCurrency !== null}
        onOpenChange={(open) => !open && setSelectedCurrency(null)}
      >
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          {selectedCurrency && (() => {
            const entry = byCurrency.find((c) => c.currency === selectedCurrency);
            if (!entry) return null;
            const tenantRows = byTenantCurrency.filter((t) => t.currency === selectedCurrency);
            return (
              <>
                <SheetHeader>
                  <SheetTitle>{entry.currency} Exposure Breakdown</SheetTitle>
                  <SheetDescription>
                    {entry.tenants.size} tenants · Total {formatCurrency(entry.totalAmount, entry.currency)}
                  </SheetDescription>
                </SheetHeader>
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Paid ({entry.paidCount})</p>
                      <p className="font-mono font-semibold text-emerald-600">{formatCurrency(entry.paidAmount, entry.currency)}</p>
                    </div>
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Pending ({entry.pendingCount})</p>
                      <p className="font-mono font-semibold text-amber-600">{formatCurrency(entry.pendingAmount, entry.currency)}</p>
                    </div>
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Processing ({entry.processingCount})</p>
                      <p className="font-mono font-semibold text-blue-600">{formatCurrency(entry.processingAmount, entry.currency)}</p>
                    </div>
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Rejected ({entry.rejectedCount})</p>
                      <p className="font-mono font-semibold text-rose-600">{formatCurrency(entry.rejectedAmount, entry.currency)}</p>
                    </div>
                  </div>
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tenants in {entry.currency}</h4>
                    <div className="space-y-1.5">
                      {tenantRows.map((tr) => (
                        <div key={tr.tenantId} className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                          <div>
                            <p className="font-medium">{tr.tenantName}</p>
                            <p className="text-muted-foreground">{tr.count} payouts</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-medium">{formatCurrency(tr.amount, tr.currency)}</span>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedCurrency(null);
                                navigate("tenant-detail", { id: tr.tenantId });
                              }}
                            >
                              Tenant
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <Button
                    className="w-full"
                    onClick={() => {
                      setSelectedCurrency(null);
                      navigate("payout-operations");
                    }}
                  >
                    <ExternalLink className="me-1.5 h-3.5 w-3.5" />
                    Open Payout Operations
                  </Button>
                </div>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>
    </Page>
  );
}