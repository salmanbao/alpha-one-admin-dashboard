"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSignature,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { exportToCsv } from "@/lib/platform/export-utils";
import { evaluateTaxFormCompliance } from "@/lib/platform/trader-desk-logic";
import {
  mark1099BatchExported,
  triggerContractReSign,
  useTraderDeskStore,
} from "@/lib/platform/trader-desk-store";

export function ContractsTaxVaultPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();
  const [filterMode, setFilterMode] = useState<"all" | "1099_nec" | "action_required">("all");

  const evaluated = store.contractTaxRecords.map((rec) => ({
    rec,
    tax: evaluateTaxFormCompliance({
      formType: rec.formType,
      signedAtIso: rec.signedAtIso,
      tinMatched: rec.tinMatched,
      ytdPayoutsUsd: rec.ytdPayoutsUsd,
    }),
  }));

  const filtered = evaluated.filter(({ rec, tax }) => {
    if (filterMode === "1099_nec") return tax.requires1099Nec;
    if (filterMode === "action_required") {
      return rec.reSignRequired || tax.complianceStatus !== "compliant";
    }
    return true;
  });

  const eligible1099 = evaluated.filter(({ tax }) => tax.requires1099Nec);
  const actionRequiredCount = evaluated.filter(
    ({ rec, tax }) => rec.reSignRequired || tax.complianceStatus !== "compliant",
  ).length;

  const handleExport1099Batch = () => {
    if (eligible1099.length === 0) {
      toast({ title: "No 1099-NEC filings eligible", description: "No US W-9 traders exceed the $600 YTD payout threshold." });
      return;
    }
    exportToCsv(
      `irs-1099-nec-2026-${tenant.id}.csv`,
      eligible1099.map(({ rec }) => ({
        accountId: rec.accountId,
        traderName: rec.traderName,
        traderEmail: rec.traderEmail,
        taxForm: rec.formType,
        maskedTin: rec.maskedTin,
        tinVerified: rec.tinMatched ? "YES" : "MISMATCH",
        box1NonemployeeCompensationUsd: rec.ytdPayoutsUsd,
        contractVersion: rec.contractVersion,
        auditHash: rec.auditHash,
      })),
    );
    mark1099BatchExported(eligible1099.map(({ rec }) => rec.id));
  };

  return (
    <Page>
      <PageHeader
        title="Per-Trader Funded Contract & Tax Compliance Vault"
        description="Operational counterpart to Trader Portal /funded-agreement — tracks signed Independent Contractor PDF hashes, IP stamps, mandatory T&C re-signatures, W-9 TIN-match, 3-year W-8BEN expiries, and annual 1099-NEC CSV filing batches."
        icon={FileSignature}
        actions={
          <Button size="sm" onClick={handleExport1099Batch} className="h-8 gap-1.5 text-xs">
            <Download className="h-3.5 w-3.5" />
            Export 1099-NEC Filing Batch ({eligible1099.length})
          </Button>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Signed Funded Contracts"
            value={store.contractTaxRecords.length}
            deltaLabel="Synced live with /funded-agreement"
            tone="positive"
            icon={FileSignature}
          />
          <MetricCard
            label="Action / Expiry Alerts"
            value={actionRequiredCount}
            deltaLabel="TIN mismatch, W-8BEN expiry, or re-sign"
            tone={actionRequiredCount > 0 ? "warning" : "positive"}
            icon={AlertTriangle}
          />
          <MetricCard
            label="1099-NEC Eligible (US &ge;$600)"
            value={eligible1099.length}
            deltaLabel={formatCurrency(
              eligible1099.reduce((s, e) => s + e.rec.ytdPayoutsUsd, 0),
              tenant.currency,
            )}
            tone="default"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Exported 1099 Records"
            value={store.contractTaxRecords.filter((r) => r.filed1099Status === "exported").length}
            deltaLabel="IRS filing batch ready"
            tone="positive"
            icon={CheckCircle2}
          />
        </div>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Funded Trader Agreements &amp; Tax Forms</CardTitle>
              <CardDescription className="text-xs">
                Filter by IRS 1099-NEC obligations or compliance exceptions. Trigger mandatory re-sign when firm T&amp;Cs update.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1 rounded-md border p-0.5 text-xs">
              {(
                [
                  ["all", "All Vault Records"],
                  ["action_required", "Alerts / Re-Sign"],
                  ["1099_nec", "1099-NEC Eligible"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterMode(key)}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    filterMode === key
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Trader &amp; Contract Seal</th>
                    <th className="px-4 py-2.5">Tax Form &amp; TIN</th>
                    <th className="px-4 py-2.5 text-right">YTD Payouts</th>
                    <th className="px-4 py-2.5">Compliance Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.map(({ rec, tax }) => (
                    <tr key={rec.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">
                          {rec.traderName} · <span className="font-mono">{rec.accountId}</span>
                        </div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">
                          {rec.contractVersion} · IP {rec.ipAddress} · SHA {rec.auditHash.slice(0, 12)}…
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {rec.formType}
                          </Badge>
                          <span className="font-mono text-[11px]">{rec.maskedTin}</span>
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                          {rec.country} · {rec.tinMatched ? "TIN Matched" : "TIN Mismatch — Hold Payout"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        <div>{formatCurrency(rec.ytdPayoutsUsd, tenant.currency)}</div>
                        <div className="text-[10px] font-normal text-muted-foreground">
                          {tax.requires1099Nec ? `1099-NEC (${rec.filed1099Status})` : "Non-1099"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge
                            variant="outline"
                            className={
                              tax.complianceStatus === "compliant"
                                ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400 text-[10px]"
                                : tax.complianceStatus === "expiring_soon"
                                  ? "border-amber-500/40 text-amber-700 dark:text-amber-400 text-[10px]"
                                  : "border-rose-500/40 text-rose-700 dark:text-rose-400 text-[10px]"
                            }
                          >
                            {tax.complianceStatus.replace(/_/g, " ")}
                          </Badge>
                          {rec.reSignRequired ? (
                            <Badge variant="destructive" className="text-[10px]">
                              Re-Sign Required
                            </Badge>
                          ) : null}
                          {tax.daysUntilExpiry !== null ? (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {tax.daysUntilExpiry}d to W-8 expiry
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={rec.reSignRequired}
                          className="h-7 gap-1 px-2 text-[11px]"
                          onClick={() => {
                            triggerContractReSign(rec.id);
                            toast({
                              title: `Re-Signature Triggered (${rec.traderName})`,
                              description: "Trader payouts gated until new ICA T&C revision is e-signed.",
                            });
                          }}
                        >
                          <RefreshCw className="h-3 w-3" />
                          {rec.reSignRequired ? "Re-Sign Sent" : "Require Re-Sign"}
                        </Button>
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
