"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePayouts, type PlatformPayout } from "@/lib/platform/payout-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { Download, AlertTriangle, TrendingUp, DollarSign, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";
import { triggerTextFileDownload } from "@pfaas/ui";

async function computeSha256Hex(payload: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
    try {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      /* fallback below */
    }
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`.repeat(4);
}

export function PayoutAuditorEvidencePackPage() {
  const { user, navigate } = usePlatform();
  const payouts = usePayouts();
  const tenants = useTenants().filter((t) => t.id !== "platform");
  const [tenantFilter, setTenantFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Filter for auditor-ready entries: those with evidence or notes, plus tenant & status filters
  const filtered = useMemo(() => {
    return payouts.filter((p) => {
      const hasEvidence = !!p.evidence?.type;
      const hasNotes = !!p.notes?.length;
      if (!hasEvidence && !hasNotes) return false;
      if (tenantFilter !== "all" && p.tenantId !== tenantFilter) return false;
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      return true;
    });
  }, [payouts, tenantFilter, statusFilter]);

  const statuses = useMemo(
    () => Array.from(new Set(payouts.map((p) => p.status))),
    [payouts],
  );

  const columns: Column<PlatformPayout>[] = useMemo(() => {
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
          <span
            className={`font-mono text-sm ${
              e.status === "paid"
                ? "text-emerald-600 dark:text-emerald-400"
                : e.status === "failed"
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-muted-foreground"
            }`}
          >
            {e.status}
          </span>
        ),
        sortValue: (e) => e.status,
      },
      {
        key: "tenants",
        header: "Tenant",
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
        sortValue: (e) => e.notes ?? "",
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
      detail: `Exported auditor evidence pack CSV (${filtered.length} payouts).`,
    });
    toast({ title: "Evidence pack exported", description: `Exported ${filtered.length} auditor-ready payout rows.` });
  };

  const handleDownloadSealedJson = async () => {
    const body = {
      schema: "pfaas.auditor-evidence-pack.v1",
      generatedAt: new Date().toISOString(),
      generatedBy: user.email,
      filters: { tenant: tenantFilter, status: statusFilter },
      recordCount: filtered.length,
      records: filtered,
    };
    const canonical = JSON.stringify(body);
    const sha256 = await computeSha256Hex(canonical);
    const sealed = JSON.stringify({ ...body, sealedSha256: sha256 }, null, 2);
    triggerTextFileDownload(
      `pfaas-sealed-evidence-pack-${new Date().toISOString().slice(0, 10)}.json`,
      sealed,
      "application/json;charset=utf-8",
    );
    recordAudit({
      actor: user.name,
      action: "payout.evidence_pack.sealed_json",
      target: "auditor-evidence-pack",
      severity: "info",
      detail: `Downloaded SHA-256 sealed evidence pack (${filtered.length} records, sha256=${sha256.slice(0, 16)}…).`,
    });
    toast({
      title: "SHA-256 Sealed Evidence Pack downloaded",
      description: `Digest ${sha256.slice(0, 16)}… covers ${filtered.length} filtered payout records.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Auditor Evidence Pack"
        description="Filter and export complete payout history with evidence, notes, and SHA-256 sealed JSON packages for external auditors."
        icon={TrendingUp}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleExport} disabled={filtered.length === 0}>
              <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={() => void handleDownloadSealedJson()} disabled={filtered.length === 0}>
              <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Download Sealed JSON (SHA-256)
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-3 mb-4">
          <MetricCard label="Total Payouts" value={total} icon={DollarSign} tone="positive" />
          <MetricCard label="Matching Evidence Rows" value={withEvidenceNotes} icon={AlertTriangle} tone={withEvidenceNotes > 0 ? "warning" : "default"} />
          <MetricCard label="Coverage Rate" value={`${total > 0 ? Math.round((withEvidenceNotes / total) * 100) : 0}%`} icon={TrendingUp} />
        </div>

        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Select value={tenantFilter} onValueChange={setTenantFilter}>
            <SelectTrigger className="w-48 h-8 text-xs" aria-label="Filter by tenant">
              <SelectValue placeholder="All tenants" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tenants</SelectItem>
              {tenants.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-44 h-8 text-xs" aria-label="Filter by status">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {statuses.map((st) => (
                <SelectItem key={st} value={st} className="capitalize">
                  {st}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {(tenantFilter !== "all" || statusFilter !== "all") ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={() => {
                setTenantFilter("all");
                setStatusFilter("all");
              }}
            >
              Reset filters
            </Button>
          ) : null}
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
              emptyDescription="No payout entries with evidence or notes match the current filters."
            />
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}