"use client";

import { useMemo } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable } from "@/components/platform/data-table";
import { usePayouts } from "@/lib/platform/payout-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/platform/console-store";
import { formatCurrency } from "@/components/platform/status";
import { toast } from "@/hooks/use-toast";
import { Download, AlertTriangle, TrendingUp, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";

function ageDays(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export function TimeToFirstPayoutPage() {
  const { user, navigate } = usePlatform();
  const payouts = usePayouts();

  const firstPerTenant = useMemo(() => {
    const byTenant = new Map<string, { tenantId: string; tenantName: string; firstPaidDate: string; payoutCount: number; totalAmount: number }>();

    for (const p of payouts) {
      const entry = byTenant.get(p.tenantId) ?? {
        tenantId: p.tenantId,
        tenantName: p.tenantName ?? p.tenantId,
        firstPaidDate: p.createdAt,
        payoutCount: 0,
        totalAmount: 0,
      };
      if (p.status === "paid" && p.createdAt < entry.firstPaidDate) {
        entry.firstPaidDate = p.createdAt;
      }
      if (p.status === "paid") entry.payoutCount++;
      entry.totalAmount += p.amount;
      byTenant.set(p.tenantId, entry);
    }
    return [...byTenant.values()];
  }, [payouts]);

  const tenantData = firstPerTenant.map((t) => {
    const payoutsForTenant = payouts.filter((p) => p.tenantId === t.tenantId);
    const paidPayouts = payoutsForTenant
      .filter((p) => p.status === "paid")
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    const firstPaid = paidPayouts[0]?.createdAt ?? null;
    const avgTimeToFirst = firstPaid ? ageDays(firstPaid) : null;

    return {
      tenantId: t.tenantId,
      tenantName: t.tenantName ?? t.tenantId,
      firstPaidDate: firstPaid || "—",
      avgTimeToFirstDays: avgTimeToFirst,
      payoutCount: t.payoutCount,
      totalAmount: t.totalAmount,
    };
  }).sort((a, b) => {
    if (a.avgTimeToFirstDays === null && b.avgTimeToFirstDays === null) return 0;
    if (a.avgTimeToFirstDays === null) return 1;
    if (b.avgTimeToFirstDays === null) return -1;
    return a.avgTimeToFirstDays - b.avgTimeToFirstDays;
  });

  const avgTimeToFirst = tenantData.length > 0
    ? tenantData.reduce((s, t) => s + (t.avgTimeToFirstDays ?? 0), 0) / tenantData.length
    : 0;

  const handleExport = () => {
    exportToCsv(
      tenantData,
      [
        { key: "tenantName", header: "Tenant", value: (t) => t.tenantName },
        { key: "firstPaidDate", header: "First Paid Date", value: (t) => t.firstPaidDate },
        { key: "avgTimeToFirstDays", header: "Days to First Payout", value: (t) => t.avgTimeToFirstDays ?? "—" },
        { key: "payoutCount", header: "Paid Payouts", value: (t) => t.payoutCount },
        { key: "totalAmount", header: "Total Amount", value: (t) => t.totalAmount },
      ],
      `time-to-first-payout-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.time_to_first.exported",
      target: "time-to-first-payout",
      severity: "info",
      detail: `Exported time-to-first-payout report (${tenantData.length} tenants).`,
    });
    toast({ title: "CSV exported", description: `Exported ${tenantData.length} tenant velocity rows.` });
  };

  return (
    <Page>
      <PageHeader
        title="Time-to-First-Payout"
        description="Track time-to-first-payout per tenant as a proxy for firm health and trader satisfaction. (R10 PU-05)"
        icon={TrendingUp}
        actions={
          <Button variant="outline" size="sm" onClick={handleExport} disabled={tenantData.length === 0}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
        }
      />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-3 mb-6">
          <MetricCard label="Avg Time-to-First" value={`${avgTimeToFirst.toFixed(1)}d`} icon={Clock} tone="positive" />
          <MetricCard label="Tenants Tracked" value={tenantData.length} icon={TrendingUp} tone="default" />
          <MetricCard
            label="Without Paid Payout"
            value={tenantData.filter((t) => t.avgTimeToFirstDays === null).length}
            icon={AlertTriangle}
            tone={tenantData.filter((t) => t.avgTimeToFirstDays === null).length > 0 ? "warning" : "default"}
          />
        </div>

        <Card>
          <CardContent className="p-0">
            <DataTable
              columns={[{
                key: "tenantName",
                header: "Tenant",
                sortValue: (t) => t.tenantName,
                cell: (t) => <span className="text-sm font-medium">{t.tenantName}</span>,
              }, {
                key: "firstPaidDate",
                header: "First Paid Date",
                sortValue: (t) => t.firstPaidDate,
                cell: (t) => (
                  <span className="font-mono text-xs tabular-nums">
                    {t.firstPaidDate === "—" ? "—" : new Date(t.firstPaidDate).toLocaleString()}
                  </span>
                ),
              }, {
                key: "avgTimeToFirstDays",
                header: "Days to First Payout",
                numeric: true,
                sortValue: (t) => t.avgTimeToFirstDays ?? 9999,
                cell: (t) => (
                  <span className={`font-mono text-sm tabular-nums ${(t.avgTimeToFirstDays ?? 0) > 14 ? "text-rose-600 font-semibold" : "text-emerald-600"}`}>
                    {t.avgTimeToFirstDays === null ? "—" : `${t.avgTimeToFirstDays} days`}
                  </span>
                ),
              }, {
                key: "payoutCount",
                header: "Paid Payouts",
                numeric: true,
                sortValue: (t) => t.payoutCount,
                cell: (t) => <span className="font-mono text-sm tabular-nums">{t.payoutCount}</span>,
              }, {
                key: "totalAmount",
                header: "Total Volume",
                numeric: true,
                sortValue: (t) => t.totalAmount,
                cell: (t) => <span className="font-mono text-sm tabular-nums">{formatCurrency(t.totalAmount, "USD")}</span>,
              }]}
              data={tenantData}
              rowKey={(t) => t.tenantId}
              onRowClick={(t) => navigate("tenant-detail", { id: t.tenantId })}
              pageSize={20}
              emptyTitle="No tenant data"
              emptyDescription="No tenants with payout data found."
            />
          </CardContent>
        </Card>

        <div className="mt-4 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          <p className="font-medium mb-1 flex items-center gap-1 text-foreground">
            <AlertTriangle className="h-4 w-4" /> Methodology
          </p>
          <ul className="list-disc list-inside space-y-1">
            <li>Time-to-first-payout is measured from payout creation date to the first settled payout for each tenant.</li>
            <li>Average time-to-first-payout across all tenants: {avgTimeToFirst.toFixed(1)} days.</li>
            <li>Tenants with no paid payouts are flagged for operational review.</li>
          </ul>
        </div>
      </PageContent>
    </Page>
  );
}