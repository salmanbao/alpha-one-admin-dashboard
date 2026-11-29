"use client";

import { useMemo } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { PayoutLedgerEntry, useLedgerForTenant } from "@/lib/platform/payout-ledger";
import { usePayouts } from "@/lib/platform/payout-store";
import { tenants as allTenants } from "@/lib/platform/mock-data";
import { ArrowLeft, ArrowRight, Building2, DollarSign, Share2, User, Wallet } from "lucide-react";

const entryTone = (type: PayoutLedgerEntry["type"]) =>
  type === "clawback" || type === "fail"
    ? "danger"
    : type === "execute" || type === "release"
      ? "success"
      : type === "hold"
        ? "warning"
        : "info";

const payoutStatusTone = (status: string) =>
  status === "paid" || status === "approved"
    ? "success"
    : status === "failed" || status === "rejected" || status === "cancelled"
      ? "danger"
      : status === "on-hold"
        ? "warning"
        : "info";

export function PayoutDetailPage({ params }: { params: Record<string, string> }) {
  const { navigate } = usePlatform();
  const payoutId = params.payoutId ?? params.id ?? "";
  const payouts = usePayouts();
  const payout = payouts.find((p) => p.id === payoutId);
  const tenantId = payout?.tenantId ?? "";
  const tenant = allTenants.find((t) => t.id === tenantId);
  const tenantName = tenant ? tenant.name : tenantId;

  const ledgerEntries = useLedgerForTenant(tenantId);

  const columns: Column<PayoutLedgerEntry>[] = useMemo(() => {
    return [
      {
        key: "at",
        header: "Time",
        cell: (e) => <span className="font-mono text-xs tabular-nums">{new Date(e.at).toLocaleString()}</span>,
        sortValue: (e) => e.at,
      },
      {
        key: "type",
        header: "Type",
        cell: (e) => <StatusBadge tone={entryTone(e.type)}>{e.type}</StatusBadge>,
        sortValue: (e) => e.type,
      },
      {
        key: "reference",
        header: "Reference",
        cell: (e) => <span className="font-mono text-xs">{e.reference}</span>,
        sortValue: (e) => e.reference,
      },
      {
        key: "tenant",
        header: "Tenant",
        cell: (e) => (
          <span className="text-sm font-medium">
            {allTenants.find((t) => t.id === e.tenantId)?.name ?? e.tenantId}
          </span>
        ),
        sortValue: (e) => allTenants.find((t) => t.id === e.tenantId)?.name ?? e.tenantId,
      },
      {
        key: "trader",
        header: "Trader",
        cell: (e) => <span className="text-sm">{e.traderName}</span>,
        sortValue: (e) => e.traderName,
      },
      {
        key: "currency",
        header: "Currency",
        cell: (e) => <span className="font-mono text-xs">{e.currency}</span>,
      },
      {
        key: "amount",
        header: "Amount",
        numeric: true,
        cell: (e) => (
          <span className={`font-mono text-sm tabular-nums ${e.signedAmount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
            {e.signedAmount >= 0 ? "+" : "-"}{formatCurrency(Math.abs(e.signedAmount), e.currency)}
          </span>
        ),
        sortValue: (e) => e.signedAmount,
      },
      {
        key: "actor",
        header: "Actor",
        cell: (e) => <span className="text-sm">{e.actor}</span>,
      },
      {
        key: "reason",
        header: "Reason",
        cell: (e) => (
          <span className="block max-w-xs truncate text-sm" title={e.reason}>
            {e.reason}
          </span>
        ),
        sortValue: (e) => e.reason,
      },
    ];
  }, []);

  if (!payout) {
    return (
      <Page>
        <PageHeader
          title="Payout Detail"
          description="Select a payout record to inspect its settlement ledger and evidence attachments."
          icon={ArrowRight}
          actions={
            <Button size="sm" variant="outline" onClick={() => navigate("payout-ledger")}>
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to Ledger
            </Button>
          }
        />
        <PageContent>
          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Select a Payout ({payouts.length})</span>
            </CardHeader>
            <CardContent className="space-y-2">
              {payouts.map((p) => {
                const tName = allTenants.find((t) => t.id === p.tenantId)?.name ?? p.tenantId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => navigate("payout-detail", { payoutId: p.id })}
                    className="flex w-full items-center justify-between gap-3 rounded-md border bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold">{p.reference}</span>
                        <Badge variant="outline" className="text-[10px]">{tName}</Badge>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {p.traderName} · {p.method} · {new Date(p.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-sm font-semibold tabular-nums">
                        {formatCurrency(p.amount, p.currency)}
                      </span>
                      <StatusBadge tone={payoutStatusTone(p.status)}>{p.status}</StatusBadge>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>
        </PageContent>
      </Page>
    );
  }

  const evidenceBlock = payout.evidence ? (
    <div className="mt-4 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
      <p className="mb-1 flex items-center gap-1 font-medium text-foreground">
        <Share2 className="h-4 w-4" /> Evidence Attachments
      </p>
      <ul className="list-inside list-disc space-y-1 text-xs">
        <li>
          <strong>{payout.evidence.type}:</strong> <span className="font-mono">{payout.evidence.reference}</span>
        </li>
        <li className="tabular-nums">
          <strong>Attached:</strong> {new Date(payout.evidence.attachedAt).toLocaleString()}
        </li>
      </ul>
    </div>
  ) : null;

  return (
    <Page>
      <PageHeader
        title={`Payout Detail: ${payout.reference}`}
        description={`Complete money-movement ledger and settlement telemetry for ${payout.reference}.`}
        icon={ArrowRight}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge tone={payoutStatusTone(payout.status)}>{payout.status}</StatusBadge>
            <Button size="sm" variant="outline" onClick={() => navigate("payout-ledger")}>
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to Ledger
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Tenant" value={tenantName} icon={Building2} />
          <MetricCard label="Trader" value={payout.traderName} icon={User} />
          <MetricCard label="Amount" value={formatCurrency(payout.amount, payout.currency)} icon={DollarSign} />
          <MetricCard label="Method" value={payout.method} icon={Wallet} />
        </div>

        <Card>
          <CardHeader className="pb-2">
            <span className="text-sm font-medium">Ledger Entries</span>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={ledgerEntries.filter((e) => e.payoutId === payoutId)}
              rowKey={(e) => e.id}
              pageSize={25}
              searchableText={(e) => `${e.reference} ${e.traderName} ${e.tenantId}`}
              emptyTitle={`No ledger entries for ${payout.reference}`}
              emptyDescription="No ledger entries found for this payout."
            />
          </CardContent>
        </Card>
        {evidenceBlock}
      </PageContent>
    </Page>
  );
}