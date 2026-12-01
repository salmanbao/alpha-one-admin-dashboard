"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTenantBreaches,
  getTenantKyc,
  getTenantPayouts,
  type KycRecord,
  type Payout,
} from "@/lib/platform/mock-data";
import {
  effectivePayoutStatus,
  payoutAmlBlock,
  usePayoutVersion,
} from "@/modules/payouts/payout-store";
import { payoutFraudBlock } from "@/lib/payout-fraud-store";
import {
  getComplianceSignoff,
  recordComplianceSignoff,
  usePayoutComplianceVersion,
  type ComplianceSignoff,
} from "@/modules/payouts/payout-compliance-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  ShieldCheck,
  ShieldAlert,
  FileCheck2,
  Download,
  Undo2,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from "lucide-react";

interface ComplianceAuditRow {
  id: string;
  payout: Payout;
  effectiveStatus: Payout["status"];
  kyc?: KycRecord;
  kycStatus: string;
  amlCaseId?: string;
  fraudFlagId?: string;
  openBreaches: number;
  gateStatus: "ready" | "blocked" | "signed-off" | "flagged";
  signoff?: ComplianceSignoff;
}

export function PayoutCompliancePage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const operatorName = runtime.user?.name ?? "compliance-officer";

  const payoutV = usePayoutVersion();
  const complianceV = usePayoutComplianceVersion();

  const [filter, setFilter] = useState<"all" | "needs-review" | "blocked" | "signed-off">("all");
  const [inspectRow, setInspectRow] = useState<ComplianceAuditRow | null>(null);
  const [attestationNote, setAttestationNote] = useState("");

  const rows: ComplianceAuditRow[] = useMemo(() => {
    void payoutV;
    void complianceV;
    const payouts = getTenantPayouts(tid);
    const kycByTrader = new Map<string, KycRecord>();
    for (const k of getTenantKyc(tid)) {
      kycByTrader.set(k.traderId, k);
    }
    const openBreachesByTrader = new Map<string, number>();
    for (const b of getTenantBreaches(tid)) {
      if (b.status === "open") {
        openBreachesByTrader.set(b.traderId, (openBreachesByTrader.get(b.traderId) ?? 0) + 1);
      }
    }

    return payouts.map((p) => {
      const effectiveStatus = effectivePayoutStatus(p);
      const kyc = kycByTrader.get(p.traderId);
      const kycStatus = kyc?.status ?? "missing";
      const aml = payoutAmlBlock(p.reference);
      const fraud = payoutFraudBlock(p.reference);
      const openBreaches = openBreachesByTrader.get(p.traderId) ?? 0;
      const signoff = getComplianceSignoff(p.reference);

      const hasBlocker =
        kycStatus !== "approved" || !!aml || !!fraud || openBreaches > 0;

      let gateStatus: ComplianceAuditRow["gateStatus"] = hasBlocker ? "blocked" : "ready";
      if (signoff?.status === "approved" && !hasBlocker) gateStatus = "signed-off";
      if (signoff?.status === "flagged") gateStatus = "flagged";

      return {
        id: p.id,
        payout: p,
        effectiveStatus,
        kyc,
        kycStatus,
        amlCaseId: aml?.caseId,
        fraudFlagId: fraud?.flagId,
        openBreaches,
        gateStatus,
        signoff,
      };
    });
  }, [tid, payoutV, complianceV]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filter === "needs-review") return r.gateStatus === "ready" || r.gateStatus === "flagged";
      if (filter === "blocked") return r.gateStatus === "blocked" || r.gateStatus === "flagged";
      if (filter === "signed-off") return r.gateStatus === "signed-off";
      return true;
    });
  }, [rows, filter]);

  const readyCount = rows.filter((r) => r.gateStatus === "ready" || r.gateStatus === "signed-off").length;
  const blockedCount = rows.filter((r) => r.gateStatus === "blocked" || r.gateStatus === "flagged").length;
  const signedOffCount = rows.filter((r) => r.gateStatus === "signed-off").length;

  const handleExportPacket = (subset: ComplianceAuditRow[]) => {
    exportToCsv(
      subset,
      [
        { key: "reference", header: "Payout Ref", value: (r) => r.payout.reference },
        { key: "trader", header: "Trader", value: (r) => r.payout.traderName },
        { key: "amount", header: "Amount", value: (r) => r.payout.amount },
        { key: "currency", header: "Currency", value: (r) => r.payout.currency },
        { key: "method", header: "Rail", value: (r) => r.payout.method },
        { key: "kyc", header: "KYC Status", value: (r) => r.kycStatus },
        { key: "aml", header: "AML Case", value: (r) => r.amlCaseId ?? "Clear" },
        { key: "fraud", header: "Fraud Flag", value: (r) => r.fraudFlagId ?? "Clear" },
        { key: "breaches", header: "Open Breaches", value: (r) => r.openBreaches },
        { key: "gate", header: "SOX-404 Gate", value: (r) => r.gateStatus },
        { key: "packet", header: "Attestation Ref", value: (r) => r.signoff?.packetRef ?? "Pending" },
        { key: "officer", header: "Compliance Officer", value: (r) => r.signoff?.officer ?? "" },
      ],
      `sox-payout-compliance-${tid}-${Date.now()}.csv`,
    );
  };

  const openInspector = (row: ComplianceAuditRow) => {
    setInspectRow(row);
    setAttestationNote(row.signoff?.note ?? "");
  };

  const submitSignoff = (status: "approved" | "flagged") => {
    if (!inspectRow) return;
    if (status === "flagged" && !attestationNote.trim()) {
      toast({
        title: "Compliance note required",
        description: "Provide an audit finding note before placing a compliance flag.",
        variant: "destructive",
      });
      return;
    }
    const entry = recordComplianceSignoff(inspectRow.payout.reference, {
      status,
      officer: operatorName,
      note: attestationNote || "KYC, AML, and rule-compliance checks verified.",
      traderName: inspectRow.payout.traderName,
      amount: inspectRow.payout.amount,
      currency: inspectRow.payout.currency,
    });
    toast({
      title: status === "approved" ? "SOX-404 sign-off recorded" : "Payout flagged for hold",
      description: `${inspectRow.payout.reference} · ${entry.packetRef}`,
      variant: status === "flagged" ? "destructive" : "default",
    });
    setInspectRow(null);
  };

  const columns: Column<ComplianceAuditRow>[] = [
    {
      key: "reference",
      header: "Payout Ref",
      cell: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.payout.reference}</p>
          <p className="text-[11px] text-muted-foreground">{r.effectiveStatus}</p>
        </div>
      ),
      sortValue: (r) => r.payout.reference,
    },
    {
      key: "trader",
      header: "Trader",
      cell: (r) => (
        <div>
          <p className="font-medium">{r.payout.traderName}</p>
          <p className="text-[11px] text-muted-foreground">{r.payout.accountName ?? r.payout.traderId}</p>
        </div>
      ),
      sortValue: (r) => r.payout.traderName,
    },
    {
      key: "amount",
      header: "Disbursement",
      cell: (r) => (
        <div>
          <p className="font-semibold tabular-nums">
            {formatCurrency(r.payout.amount, r.payout.currency)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {r.payout.method} · {r.payout.profitSplit}% split
          </p>
        </div>
      ),
      sortValue: (r) => r.payout.amount,
    },
    {
      key: "kyc",
      header: "KYC & Sanctions",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge
            tone={r.kycStatus === "approved" ? "success" : "warning"}
          >
            {r.kycStatus === "approved" ? "KYC Verified" : `KYC ${r.kycStatus}`}
          </StatusBadge>
          {r.kyc?.country ? (
            <span className="text-[11px] text-muted-foreground">{r.kyc.country}</span>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.kycStatus,
    },
    {
      key: "riskChecks",
      header: "AML / Fraud / Breaches",
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.amlCaseId ? (
            <Badge variant="destructive" className="text-[10px]">
              AML {r.amlCaseId}
            </Badge>
          ) : null}
          {r.fraudFlagId ? (
            <Badge variant="destructive" className="text-[10px]">
              Fraud {r.fraudFlagId}
            </Badge>
          ) : null}
          {r.openBreaches > 0 ? (
            <Badge variant="outline" className="border-amber-500/40 text-[10px] text-amber-700">
              {r.openBreaches} open breach
            </Badge>
          ) : null}
          {!r.amlCaseId && !r.fraudFlagId && r.openBreaches === 0 ? (
            <span className="text-xs text-emerald-700 dark:text-emerald-400">All clear</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "gate",
      header: "SOX-404 Gate",
      cell: (r) => {
        const tone =
          r.gateStatus === "signed-off"
            ? "success"
            : r.gateStatus === "ready"
              ? "info"
              : r.gateStatus === "flagged"
                ? "danger"
                : "warning";
        const label =
          r.gateStatus === "signed-off"
            ? `Signed (${r.signoff?.packetRef ?? "OK"})`
            : r.gateStatus === "ready"
              ? "Ready for Sign-off"
              : r.gateStatus === "flagged"
                ? "Compliance Flag"
                : "Gate Blocked";
        return <StatusBadge tone={tone}>{label}</StatusBadge>;
      },
      sortValue: (r) => r.gateStatus,
    },
    {
      key: "actions",
      header: "Audit",
      cell: (r) => (
        <Button
          size="sm"
          variant={r.gateStatus === "signed-off" ? "outline" : "default"}
          className="h-7 px-2.5 text-xs"
          onClick={(e) => {
            e.stopPropagation();
            openInspector(r);
          }}
        >
          {r.gateStatus === "signed-off" ? "View Packet" : "Inspect & Sign Off"}
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Payout Compliance & SOX-404 Audit"
        description="Pre-disbursement KYC, AML/sanctions verification, breach clearance, and dual-signoff audit packets."
        icon={ShieldCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("payout-reversal")}
            >
              <Undo2 className="mr-1.5 h-3.5 w-3.5" />
              Reversals &amp; Clawbacks
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleExportPacket(filtered)}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Audit Packet
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Audited Payouts" value={rows.length} icon={FileCheck2} />
          <MetricCard
            label="Compliance Clear"
            value={readyCount}
            icon={CheckCircle2}
            tone="positive"
            deltaLabel="KYC + AML + Risk clear"
          />
          <MetricCard
            label="Blocked / Flagged"
            value={blockedCount}
            icon={ShieldAlert}
            tone={blockedCount > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="SOX-404 Signed Off"
            value={signedOffCount}
            icon={Clock}
            tone="info"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${rows.length})` },
                {
                  id: "needs-review",
                  label: `Needs Sign-off (${rows.filter((r) => r.gateStatus === "ready" || r.gateStatus === "flagged").length})`,
                },
                { id: "blocked", label: `Blocked / Flagged (${blockedCount})` },
                { id: "signed-off", label: `Signed Off (${signedOffCount})` },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.id}
                size="sm"
                variant={filter === tab.id ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => navigate("aml-alerts")}
            >
              AML Alerts
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => navigate("payouts-pending")}
            >
              Pending Queue
            </Button>
          </div>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(r) => r.id}
            onRowClick={openInspector}
            searchableText={(r) =>
              `${r.payout.reference} ${r.payout.traderName} ${r.kycStatus} ${r.gateStatus}`
            }
            searchPlaceholder="Search by payout reference, trader, or gate status..."
            emptyTitle="No payouts match this compliance filter"
            emptyDescription="Adjust the compliance filter tabs or wait for new withdrawal requests."
          />
        </div>

        <Dialog open={!!inspectRow} onOpenChange={(o) => !o && setInspectRow(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>
                Compliance Packet · {inspectRow?.payout.reference}
              </DialogTitle>
              <DialogDescription>
                {inspectRow
                  ? `${inspectRow.payout.traderName} — ${formatCurrency(inspectRow.payout.amount, inspectRow.payout.currency)} via ${inspectRow.payout.method}`
                  : ""}
              </DialogDescription>
            </DialogHeader>
            {inspectRow ? (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2.5 rounded-md border bg-muted/30 p-3">
                  <div>
                    <p className="text-muted-foreground">KYC Verification</p>
                    <p className="mt-0.5 font-semibold capitalize">
                      {inspectRow.kycStatus}
                      {inspectRow.kyc ? ` (${inspectRow.kyc.documentType}, ${inspectRow.kyc.country})` : ""}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">AML / Sanctions Screening</p>
                    <p className="mt-0.5 font-semibold">
                      {inspectRow.amlCaseId ? `Held (${inspectRow.amlCaseId})` : "Sanctions & PEP Clear"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Fraud Telemetry</p>
                    <p className="mt-0.5 font-semibold">
                      {inspectRow.fraudFlagId ? `Blocked (${inspectRow.fraudFlagId})` : "No open flags"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Open Account Breaches</p>
                    <p className="mt-0.5 font-semibold">
                      {inspectRow.openBreaches === 0
                        ? "0 open breaches"
                        : `${inspectRow.openBreaches} open breach(es)`}
                    </p>
                  </div>
                </div>

                {(inspectRow.kycStatus !== "approved" ||
                  inspectRow.amlCaseId ||
                  inspectRow.fraudFlagId ||
                  inspectRow.openBreaches > 0) && (
                  <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      One or more pre-disbursement gates are not clear. Resolve KYC/AML holds before releasing settlement funds, or place a compliance flag below.
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="compliance-note">Attestation / Audit Finding Note</Label>
                  <Textarea
                    id="compliance-note"
                    value={attestationNote}
                    onChange={(e) => setAttestationNote(e.target.value)}
                    placeholder="Document verification checks, source-of-funds review, or compliance hold reason..."
                    rows={3}
                  />
                </div>

                {inspectRow.signoff ? (
                  <div className="rounded-md border bg-muted/20 p-2.5 text-[11px] text-muted-foreground">
                    Last recorded: <span className="font-medium text-foreground">{inspectRow.signoff.packetRef}</span> by{" "}
                    {inspectRow.signoff.officer} on{" "}
                    {new Date(inspectRow.signoff.signedAt).toLocaleString("en-US")}
                  </div>
                ) : null}
              </div>
            ) : null}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setInspectRow(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => submitSignoff("flagged")}
              >
                Flag Hold
              </Button>
              <Button
                disabled={
                  !inspectRow ||
                  inspectRow.kycStatus !== "approved" ||
                  !!inspectRow.amlCaseId ||
                  !!inspectRow.fraudFlagId
                }
                onClick={() => submitSignoff("approved")}
              >
                Approve SOX-404 Sign-off
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
