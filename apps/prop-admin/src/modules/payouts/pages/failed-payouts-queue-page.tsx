"use client";

import { useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { EmptyState } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { applyPayoutDecision, effectivePayoutStatus, usePayoutVersion } from "@/modules/payouts/payout-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { makeTermResolver } from "@/lib/platform/terminology";
import { getTenantPayouts, type Payout } from "@/lib/platform/mock-data";
import { AlertTriangle, CheckCircle2, Download, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function FailedPayoutsQueuePage() {
  const { runtime, tenant } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  usePayoutVersion();
  const [, tick] = useState(0);

  const pays = (getTenantPayouts(tid) || []).map((p) => ({
    ...p,
    status: effectivePayoutStatus(p),
  }));
  const failed = pays.filter((p) => p.status === "failed");

  const handleExport = () => {
    exportToCsv(
      failed,
      [
        { key: "reference", header: "Reference", value: (p) => p.reference },
        { key: "traderName", header: "Trader", value: (p) => p.traderName },
        { key: "amount", header: "Amount", value: (p) => p.amount },
        { key: "currency", header: "Currency", value: (p) => p.currency ?? currency },
        { key: "method", header: "Method", value: (p) => p.method },
        { key: "status", header: "Status", value: (p) => p.status },
        { key: "createdAt", header: "Requested At", value: (p) => p.createdAt },
      ],
      "failed-payouts-queue.csv",
    );
  };

  const handleRetry = (p: Payout) => {
    const result = applyPayoutDecision(p.reference, "processing", {
      providerTransactionId: `retry-${p.reference}-${Date.now()}`,
    });
    if (result.ok) {
      toast({
        title: "Retry initiated",
        description: `Retry started for ${p.traderName}'s payout ${p.reference}.`,
      });
      tick((n) => n + 1);
    } else {
      toast({
        title: "Retry failed",
        description: `Cannot retry ${p.traderName}'s payout: ${result.reason}`,
        variant: "destructive",
      });
    }
  };

  const columns: Column<Payout>[] = [
    {
      key: "reference",
      header: "Reference",
      sortValue: (p) => p.reference,
      cell: (p) => <span className="font-mono text-xs font-medium">{p.reference}</span>,
    },
    {
      key: "trader",
      header: "Trader",
      sortValue: (p) => p.traderName,
      cell: (p) => <span className="text-sm font-medium">{p.traderName}</span>,
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      sortValue: (p) => p.amount,
      cell: (p) => (
        <span className="text-xs font-semibold tabular-nums">
          {formatCurrency(p.amount, p.currency ?? currency)}
        </span>
      ),
    },
    {
      key: "method",
      header: "Method",
      cell: (p) => <Badge variant="outline" className="text-[10px]">{p.method}</Badge>,
    },
    {
      key: "status",
      header: "Status",
      cell: (p) => <StatusBadge tone="danger">{p.status}</StatusBadge>,
    },
    {
      key: "createdAt",
      header: "Requested",
      sortValue: (p) => p.createdAt,
      cell: (p) => (
        <span className="text-xs text-muted-foreground tabular-nums">
          {new Date(p.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (p) => (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => handleRetry(p)}>
            <RefreshCw className="mr-1 h-3 w-3" />
            Retry
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Failed Payouts Queue"
        description={`${failed.length} ${term("withdrawal")}s require attention`}
        icon={AlertTriangle}
        actions={
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="mr-1 h-4 w-4" />
            Export CSV
          </Button>
        }
      />
      <PageContent>
        <p className="text-xs text-muted-foreground rounded-md border border-dashed px-3 py-2 bg-muted/20">
          Demo data: payout records shown here reflect tenant settlement queue state.
        </p>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard
            label="Failed Payouts"
            value={failed.length}
            icon={AlertTriangle}
            tone={failed.length > 0 ? "negative" : "positive"}
          />
          <MetricCard
            label="At-Risk Volume"
            value={formatCurrency(failed.reduce((s, p) => s + p.amount, 0), currency)}
            tone={failed.length > 0 ? "warning" : "default"}
          />
        </div>

        {failed.length === 0 ? (
          <EmptyState
            title="No failed payouts"
            description="All payouts are currently in good standing."
            icon={CheckCircle2}
          />
        ) : (
          <DataTable
            columns={columns}
            data={failed}
            rowKey={(p) => p.reference}
            searchableText={(p) => `${p.reference} ${p.traderName} ${p.method} ${p.status}`}
            emptyTitle="No failed payouts yet"
            emptyDescription="Failed payouts will appear here once payouts fail or are marked as such."
          />
        )}
      </PageContent>
    </Page>
  );
}

export default FailedPayoutsQueuePage;
