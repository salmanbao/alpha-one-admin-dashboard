"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  PackageCheck,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  retryFulfillmentBridgeSync,
  useTraderDeskStore,
  type CommercialFulfillmentOrder,
} from "@/lib/platform/trader-desk-store";

const ITEM_LABELS: Record<CommercialFulfillmentOrder["itemType"], string> = {
  account_reset: "Paid Account Reset",
  breach_retry_25off: "Discounted Breach-Recovery Retry (-25%)",
  extension_14d: "14-Day Evaluation Extension",
  split_upgrade_90: "Mid-Account Add-On: 80% -> 90% Split",
};

export function CommercialFulfillmentPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();
  const [statusFilter, setStatusFilter] = useState<"all" | CommercialFulfillmentOrder["bridgeStatus"]>("all");

  const filtered = store.fulfillmentOrders.filter(
    (o) => statusFilter === "all" || o.bridgeStatus === statusFilter,
  );
  const failedCount = store.fulfillmentOrders.filter((o) => o.bridgeStatus === "failed_retry").length;
  const pendingCount = store.fulfillmentOrders.filter((o) => o.bridgeStatus === "pending_verify").length;
  const totalRevenue = store.fulfillmentOrders.reduce((s, o) => s + o.amountPaidUsd, 0);

  return (
    <Page>
      <PageHeader
        title="Reset, Retry & Post-Checkout Add-On Fulfillment Queue"
        description="Track paid resets, discounted breach-recovery retries, 14-day extensions, and mid-account split upgrades — verify broker balance resets and retry failed bridge syncs."
        icon={PackageCheck}
        actions={
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
            <SelectTrigger className="h-8 w-44 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Bridge States</SelectItem>
              <SelectItem value="failed_retry">Failed Sync (Retry)</SelectItem>
              <SelectItem value="pending_verify">Pending Verification</SelectItem>
              <SelectItem value="synced">Synced &amp; Verified</SelectItem>
            </SelectContent>
          </Select>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Failed Bridge Syncs"
            value={failedCount}
            deltaLabel="Requires 1-click retry"
            tone={failedCount > 0 ? "negative" : "positive"}
            icon={AlertTriangle}
          />
          <MetricCard
            label="Pending Broker Verify"
            value={pendingCount}
            deltaLabel="Awaiting balance reset check"
            tone={pendingCount > 0 ? "warning" : "positive"}
            icon={RefreshCw}
          />
          <MetricCard
            label="Fulfilled Orders"
            value={store.fulfillmentOrders.filter((o) => o.bridgeStatus === "synced").length}
            deltaLabel={`${store.fulfillmentOrders.length} total orders`}
            tone="positive"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Post-Checkout Add-On Rev"
            value={formatCurrency(totalRevenue, tenant.currency)}
            deltaLabel="Resets, retries & split upgrades"
            tone="positive"
            icon={Wallet}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Post-Checkout Fulfillment &amp; Bridge Sync Ledger</CardTitle>
            <CardDescription className="text-xs">
              Confirms that every paid reset, retry, extension, or profit-split upgrade has cleanly landed on the trading server.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Order &amp; Trader</th>
                    <th className="px-4 py-2.5">Fulfillment Item</th>
                    <th className="px-4 py-2.5 text-right">Paid</th>
                    <th className="px-4 py-2.5">Bridge Sync State</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.map((order) => (
                    <tr key={order.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">
                          {order.traderName} · <span className="font-mono">{order.orderRef}</span>
                        </div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">
                          {order.accountId} · {order.bridgeServer}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{ITEM_LABELS[order.itemType]}</div>
                        {order.errorDetail ? (
                          <div className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-400">
                            {order.errorDetail}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(order.amountPaidUsd, tenant.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            order.bridgeStatus === "synced"
                              ? "default"
                              : order.bridgeStatus === "failed_retry"
                                ? "destructive"
                                : "secondary"
                          }
                          className="text-[10px] capitalize"
                        >
                          {order.bridgeStatus.replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {order.bridgeStatus !== "synced" ? (
                          <Button
                            size="sm"
                            variant={order.bridgeStatus === "failed_retry" ? "destructive" : "outline"}
                            className="h-7 gap-1 px-2 text-[11px]"
                            onClick={() => {
                              retryFulfillmentBridgeSync(order.id);
                              toast({
                                title: `Bridge Sync Verified (${order.orderRef})`,
                                description: `${ITEM_LABELS[order.itemType]} applied cleanly on ${order.bridgeServer}.`,
                              });
                            }}
                          >
                            <RefreshCw className="h-3 w-3" />
                            {order.bridgeStatus === "failed_retry" ? "Retry Bridge Sync" : "Verify Balance Reset"}
                          </Button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                          </span>
                        )}
                      </td>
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
