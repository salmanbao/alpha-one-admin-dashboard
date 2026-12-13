"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  usePayouts,
  releasePayout,
  holdPayout,
  type PlatformPayout,
  type PlatformPayoutStatus,
} from "@/lib/platform/payout-store";
import { tenants as allTenants } from "@/lib/platform/mock-data";
import { Download, AlertTriangle, Gavel, PlayCircle, Clock, Search, PauseCircle, ExternalLink } from "lucide-react";
import { PromptDialog } from "@/components/platform/prompt-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const IN_FLIGHT: PlatformPayoutStatus[] = ["pending", "approved", "processing", "on-hold"];

function ageDays(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export function PayoutComplianceHoldPage() {
  const { navigate, user } = usePlatform();
  const payouts = usePayouts();

  const [search, setSearch] = useState("");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [holdTypeFilter, setHoldTypeFilter] = useState("all");
  const [releasing, setReleasing] = useState<PlatformPayout | null>(null);
  const [holding, setHolding] = useState<PlatformPayout | null>(null);

  const onHold = useMemo(
    () => payouts.filter((p) => p.status === "on-hold"),
    [payouts],
  );

  const complianceHolds = useMemo(
    () => payouts.filter((p) => p.holdReason?.toLowerCase().includes("compliance") || p.holdReason?.toLowerCase().includes("kyc") || p.holdReason?.toLowerCase().includes("aml")),
    [payouts],
  );

  const pendingReview = useMemo(
    () => payouts.filter(
      (p) => IN_FLIGHT.includes(p.status) && 
      !p.holdReason && 
      ageDays(p.createdAt) >= 7
    ),
    [payouts],
  );

  const filtered = useMemo(() => {
    let base = onHold;
    if (holdTypeFilter === "compliance") base = complianceHolds;
    if (holdTypeFilter === "review-needed") base = pendingReview;

    return base.filter((p) => {
      if (tenantFilter !== "all" && p.tenantId !== tenantFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const hay = `${p.reference} ${p.traderName} ${p.tenantName ?? p.tenantId} ${p.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [onHold, complianceHolds, pendingReview, tenantFilter, holdTypeFilter, search]);

  const totalOnHold = onHold.length;
  const totalCompliance = complianceHolds.length;
  const totalReview = pendingReview.length;
  const totalAmount = filtered.reduce((s, p) => s + p.amount, 0);
  const byCurrency = filtered.reduce((acc, p) => {
    acc[p.currency] = (acc[p.currency] || 0) + p.amount;
    return acc;
  }, {} as Record<string, number>);

  function release(p: PlatformPayout, reason: string) {
    const res = releasePayout(p.id, user.name, reason);
    if (res.ok) {
      toast({
        title: `Released ${p.reference}`,
        description: `${formatCurrency(p.amount, p.currency)} returned to queue — audited with reason.`,
      });
    } else {
      toast({
        title: "Release blocked",
        description: res.error ?? "Payout is not on hold.",
        variant: "destructive",
      });
    }
  }

  function placeHold(p: PlatformPayout, reason: string) {
    const res = holdPayout(p.id, user.name, reason);
    if (res.ok) {
      toast({
        title: `Held ${p.reference}`,
        description: `${formatCurrency(p.amount, p.currency)} placed on compliance hold — audited with reason.`,
      });
    } else {
      toast({
        title: "Hold blocked",
        description: res.error ?? "Cannot place hold from current payout status.",
        variant: "destructive",
      });
    }
  }

  function exportCsv() {
    exportToCsv(
      filtered,
      [
        { key: "reference", header: "Reference", value: (p) => p.reference },
        { key: "tenant", header: "Tenant", value: (p) => p.tenantName ?? p.tenantId },
        { key: "trader", header: "Trader", value: (p) => p.traderName },
        { key: "amount", header: "Amount", value: (p) => p.amount },
        { key: "currency", header: "Currency", value: (p) => p.currency },
        { key: "method", header: "Method", value: (p) => p.method },
        { key: "holdReason", header: "Hold Reason", value: (p) => p.holdReason ?? "—" },
        { key: "age", header: "Age (days)", value: (p) => ageDays(p.createdAt) },
      ],
      `compliance-holds-${new Date().toISOString().slice(0, 10)}.csv`
    );
  }

  const columns: Column<PlatformPayout>[] = [
    {
      key: "reference",
      header: "Reference",
      cell: (p) => <span className="font-mono text-xs">{p.reference}</span>,
      sortValue: (p) => p.reference,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (p) => <span className="text-sm font-medium">{p.tenantName ?? p.tenantId}</span>,
      sortValue: (p) => p.tenantName ?? p.tenantId,
    },
    {
      key: "trader",
      header: "Trader",
      cell: (p) => <span className="text-sm">{p.traderName}</span>,
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      cell: (p) => <span className="font-mono text-sm font-semibold tabular-nums">{formatCurrency(p.amount, p.currency)}</span>,
      sortValue: (p) => p.amount,
    },
    {
      key: "method",
      header: "Method",
      cell: (p) => <Badge variant="secondary" className="text-[10px]">{p.method}</Badge>,
    },
    {
      key: "status",
      header: "Status",
      cell: (p) => {
        const tone = p.status === "on-hold" ? "warning" : p.status === "pending" ? "info" : "default";
        return <StatusBadge tone={tone}>{p.status}</StatusBadge>;
      },
    },
    {
      key: "holdReason",
      header: "Hold Reason",
      cell: (p) => (
        <span className="text-sm max-w-xs truncate block text-muted-foreground" title={p.holdReason ?? "—"}>
          {p.holdReason ?? "—"}
        </span>
      ),
    },
    {
      key: "age",
      header: "Age",
      cell: (p) => (
        <span className={`font-mono text-xs tabular-nums ${IN_FLIGHT.includes(p.status) && ageDays(p.createdAt) >= 7 ? "text-rose-600 font-semibold" : ""}`}>
          {ageDays(p.createdAt)}d
        </span>
      ),
      sortValue: (p) => ageDays(p.createdAt),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (p) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {p.status === "on-hold" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[10px]"
              onClick={() => setReleasing(p)}
            >
              <PlayCircle className="mr-1 h-3 w-3" /> Release
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[10px]"
              onClick={() => setHolding(p)}
            >
              <PauseCircle className="mr-1 h-3 w-3" /> Hold
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[10px]"
            onClick={() => navigate("payout-detail", { payoutId: p.id })}
          >
            <ExternalLink className="mr-1 h-3 w-3" /> Inspect
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Payout Compliance Hold Queue"
        description="Payouts on hold for compliance, KYC, or AML review — and in-flight payouts exceeding 7 days requiring review. (R10 PS-06)"
        icon={Gavel}
        actions={
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download className="mr-1 h-4 w-4" /> Export CSV
          </Button>
        }
      />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-6">
          <MetricCard label="On Hold" value={totalOnHold} icon={AlertTriangle} tone={totalOnHold > 0 ? "warning" : "default"} />
          <MetricCard label="Compliance Holds" value={totalCompliance} icon={Gavel} tone={totalCompliance > 0 ? "negative" : "default"} />
          <MetricCard label="Review Needed (7d+)" value={totalReview} icon={Clock} tone={totalReview > 0 ? "warning" : "default"} />
          <MetricCard
            label="Total Amount"
            value={Object.keys(byCurrency).length === 0 ? "—" : Object.entries(byCurrency).map(([c, a]) => formatCurrency(a, c)).join(" · ")}
            icon={Clock}
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search reference, trader, tenant…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={tenantFilter} onValueChange={setTenantFilter}>
            <SelectTrigger className="w-[180px]" aria-label="Filter by tenant">
              <SelectValue placeholder="All tenants" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tenants</SelectItem>
              {allTenants.filter((t) => t.id !== "platform").map((t) => (
                <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={holdTypeFilter} onValueChange={setHoldTypeFilter}>
            <SelectTrigger className="w-[190px]" aria-label="Filter by hold type">
              <SelectValue placeholder="All holds" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All holds</SelectItem>
              <SelectItem value="compliance">Compliance/KYC/AML</SelectItem>
              <SelectItem value="review-needed">Review Needed (7d+)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Card>
          <CardContent className="p-0">
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(p) => p.id}
              pageSize={20}
              onRowClick={(p) => navigate("payout-detail", { payoutId: p.id })}
              searchableText={(p) => `${p.reference} ${p.traderName} ${p.tenantName ?? ""}`}
              emptyTitle="No payouts on hold"
              emptyDescription="No payouts match the current filters."
            />
          </CardContent>
        </Card>

        <div className="mt-4 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          <p className="font-medium mb-1 flex items-center gap-1">
            <Gavel className="h-4 w-4" /> Compliance Hold Queue — Scope
          </p>
          <ul className="list-disc list-inside space-y-1">
            <li>Compliance holds: payouts explicitly placed on hold for compliance, KYC, or AML reasons.</li>
            <li>Review needed: in-flight payouts older than 7 days with no hold reason — potential SLA breach (PW-07).</li>
            <li>Release action writes an audit row and returns the payout to its prior queue stage.</li>
            <li>This queue is distinct from R9's legal-hold console, which scopes data/audit artifacts, not money movement.</li>
          </ul>
        </div>
      </PageContent>
      <PromptDialog
        open={releasing !== null}
        onOpenChange={(open) => {
          if (!open) setReleasing(null);
        }}
        title={releasing ? `Release hold on ${releasing.reference}` : "Release compliance hold"}
        description={
          releasing
            ? `Returns ${formatCurrency(releasing.amount, releasing.currency)} for ${releasing.traderName} to the payout queue and logs an audit entry.`
            : undefined
        }
        label="Release reason"
        placeholder="e.g., KYC/AML re-verification passed"
        defaultValue=""
        confirmLabel="Release payout"
        onConfirm={(reason) => {
          if (releasing) release(releasing, reason);
        }}
      />
      <PromptDialog
        open={holding !== null}
        onOpenChange={(open) => {
          if (!open) setHolding(null);
        }}
        title={holding ? `Place compliance hold on ${holding.reference}` : "Place compliance hold"}
        description={
          holding
            ? `Freezes ${formatCurrency(holding.amount, holding.currency)} for ${holding.traderName} pending KYC/AML review.`
            : undefined
        }
        label="Hold reason"
        placeholder="e.g., Pending compliance KYC re-verification"
        defaultValue="Compliance review needed"
        confirmLabel="Place on hold"
        onConfirm={(reason) => {
          if (holding) placeHold(holding, reason);
        }}
      />
    </Page>
  );
}