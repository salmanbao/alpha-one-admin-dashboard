"use client";

import { useMemo } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/platform/data-table";
import { usePayouts } from "@/lib/platform/payout-store";
import { tenants as allTenants } from "@/lib/platform/mock-data";
import { formatCurrency } from "@/components/platform/status";
import { Download, AlertTriangle, TrendingUp, DollarSign } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";

export function PayoutAuditorEvidencePackPage() {
  const { user, navigate } = usePlatform();
  const payouts = usePayouts();

  // Filter for auditor-ready entries: those with evidence or notes
  const filtered = useMemo(() => {
    return payouts.filter((p) => {
      const hasEvidence = !!p.evidence?.type;
      const hasNotes = !!p.notes?.length;
      return hasEvidence || hasNotes;
    });
  }, [payouts]);

  const columns: Column<any>[] = useMemo(() => {
    return [
      {
        key: "reference",
        header: "Reference",
        cell: (e) => <span className="font-mono text-xs">{e.reference}</span>,
      },
      {
        key: "status",
        header: "Status",
        cell: (e) => (
          <span className={`font-mono text-sm ${
            e.status === "paid" ? "text-emerald-600 dark:text-emerald-400" : e.status === "failed" ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground"
          }`}>
            {e.status}
          </span>
        ),
        sortValue: (e) => e.status,
      },
      {
        key: "tenants",
        header: "Tenants",
        cell: (e) => <span className="text-sm font-medium">{e.tenantName ?? e.tenantId}</span>,
        sortValue: (e) => e.tenantName ?? e.tenantId,
      },
      {
        key: "notes",
        header: "Notes",
        cell: (e) => (
          <span className="text-sm max-w-[300px] truncate block" title={e.notes ?? ""}>
            {e.notes ?? ""}
          </span>
        ),
        sortValue: (e) => e.notes,
      },
      {
        key: "evidence",
        header: "Evidence",
        cell: (e) => {
          const parts: string[] = [];
          if (e.evidence?.type) parts.push(`Type: ${e.evidence.type}`);
          if (e.evidence?.reference) parts.push(`Ref: ${e.evidence.reference}`);
          if (e.evidence?.attachedAt) parts.push(`Attached: ${new Date(e.evidence.attachedAt).toLocaleString()}`);
          return <span className="text-sm">{parts.join(" | ")}</span>;
        },
        sortValue: (e) => e.evidence?.attachedAt ?? "",
      },
    ];
  }, []);

  const total = payouts.length;
  const withEvidenceNotes = filtered.length;

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "reference", header: "Reference", value: (e) => e.reference },
        { key: "status", header: "Status", value: (e) => e.status },
        { key: "tenant", header: "Tenant", value: (e) => e.tenantName ?? e.tenantId },
        { key: "trader", header: "Trader", value: (e) => e.traderName },
        { key: "amount", header: "Amount", value: (e) => e.amount },
        { key: "currency", header: "Currency", value: (e) => e.currency },
        { key: "evidenceType", header: "Evidence Type", value: (e) => e.evidence?.type ?? "" },
        { key: "evidenceRef", header: "Evidence Ref", value: (e) => e.evidence?.reference ?? "" },
        { key: "notes", header: "Notes", value: (e) => e.notes ?? "" },
      ],
      `auditor-evidence-pack-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.evidence_pack.exported",
      target: "auditor-evidence-pack",
      severity: "info",
      detail: `Exported auditor evidence pack (${filtered.length} payouts).`,
    });
    toast({ title: "Evidence pack exported", description: `Exported ${filtered.length} auditor-ready payout rows.` });
  };

  return (
    <Page>
      <PageHeader
        title="Auditor Evidence Pack"
        description="Filter and export complete payout history with evidence and notes for audit purposes. (R10 PU-03)"
        icon={TrendingUp}
        actions={
          <Button variant="outline" size="sm" onClick={handleExport} disabled={filtered.length === 0}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
        }
      />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-3 mb-6">
          <MetricCard label="Total Payouts" value={total} icon={DollarSign} tone="positive" />
          <MetricCard label="With Evidence / Notes" value={withEvidenceNotes} icon={AlertTriangle} tone={withEvidenceNotes > 0 ? "warning" : "default"} />
          <MetricCard label="Coverage Rate" value={`${total > 0 ? Math.round((withEvidenceNotes / total) * 100) : 0}%`} icon={TrendingUp} />
        </div>

        <Card>
          <CardContent className="p-0">
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(e) => e.id}
              onRowClick={(e) => navigate("payout-detail", { payoutId: e.id })}
              pageSize={25}
              searchableText={(e) => `${e.reference} ${e.traderName} ${e.tenantId}`}
              emptyTitle="No auditor-ready entries"
              emptyDescription="No payout entries with evidence or notes found."
            />
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}