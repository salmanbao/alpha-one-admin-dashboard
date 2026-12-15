"use client";

import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  releaseComplianceHoldWithEvidence,
  usePayouts,
  type PlatformPayout,
} from "@/lib/platform/payout-store";
import { ComplianceHoldCaseDrawer } from "@/components/platform/compliance-hold-case-drawer";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/platform/console-store";
import { formatCurrency, StatusBadge } from "@/components/platform/status";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Download, AlertTriangle, Scale, CheckCircle2, Gavel } from "lucide-react";
import { Button } from "@/components/ui/button";

const DISPUTE_RES_KEY = "pfaas.disputes.resolutions";

interface DisputeResolution {
  outcome: "uphold-trader" | "affirm-firm" | "split-adjustment";
  reason: string;
  resolvedBy: string;
  resolvedAt: string;
}

function ageDays(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export function TraderDisputesPage() {
  const { user } = usePlatform();
  const payouts = usePayouts();
  const [selectedPayout, setSelectedPayout] = useState<PlatformPayout | null>(null);
  const [casePayoutId, setCasePayoutId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<DisputeResolution["outcome"]>("uphold-trader");
  const [releaseHeldOnUphold, setReleaseHeldOnUphold] = useState(true);
  const [disputeReason, setDisputeReason] = useState("");
  const [resolutions, setResolutions] = useState<Record<string, DisputeResolution>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DISPUTE_RES_KEY);
      if (raw) setResolutions(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, []);

  const inFlight = useMemo(
    () => payouts.filter((p) => ["pending", "approved", "processing", "on-hold"].includes(p.status)),
    [payouts],
  );

  const disputeCandidates = useMemo(
    () => inFlight.filter((p) => ageDays(p.createdAt) >= 7),
    [inFlight],
  );

  const openDisputes = disputeCandidates.filter((p) => !resolutions[p.id]).length;
  const resolvedCount = disputeCandidates.filter((p) => Boolean(resolutions[p.id])).length;

  const handleResolve = () => {
    if (!selectedPayout || !disputeReason.trim()) return;
    const resolution: DisputeResolution = {
      outcome,
      reason: disputeReason.trim(),
      resolvedBy: user.name,
      resolvedAt: new Date().toISOString(),
    };
    const next = { ...resolutions, [selectedPayout.id]: resolution };
    setResolutions(next);
    try {
      localStorage.setItem(DISPUTE_RES_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    let releasedHold = false;
    if (outcome === "uphold-trader" && releaseHeldOnUphold && selectedPayout.status === "on-hold") {
      const releaseRes = releaseComplianceHoldWithEvidence(
        selectedPayout.id,
        user.name,
        `Trader dispute upheld: ${resolution.reason}`,
      );
      releasedHold = releaseRes.ok;
    }
    recordAudit({
      actor: user.name,
      action: "dispute.adjudicated",
      target: selectedPayout.reference,
      tenantId: selectedPayout.tenantId,
      severity: "warning",
      detail: `Adjudicated dispute for ${selectedPayout.reference} (${outcome}${releasedHold ? " · linked compliance hold released" : ""}): ${resolution.reason}`,
    });
    toast({
      title: `Dispute adjudicated — ${selectedPayout.reference}`,
      description: releasedHold
        ? `Decision: ${outcome}. Linked compliance hold released back to payout queue.`
        : `Decision: ${outcome}. Recorded in immutable audit log.`,
    });
    setSelectedPayout(null);
    setDisputeReason("");
  };

  const handleExport = () => {
    exportToCsv(
      disputeCandidates,
      [
        { key: "reference", header: "Reference", value: (e) => e.reference },
        { key: "tenant", header: "Tenant", value: (e) => e.tenantName ?? e.tenantId },
        { key: "trader", header: "Trader", value: (e) => e.traderName },
        { key: "amount", header: "Amount", value: (e) => e.amount },
        { key: "currency", header: "Currency", value: (e) => e.currency },
        { key: "ageDays", header: "Age Days", value: (e) => ageDays(e.createdAt) },
        { key: "decision", header: "Adjudication", value: (e) => resolutions[e.id]?.outcome ?? "Open" },
      ],
      `trader-disputes-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "dispute.report_exported",
      target: "trader-disputes",
      severity: "info",
      detail: `Exported ${disputeCandidates.length} cross-tenant trader dispute rows.`,
    });
    toast({ title: "CSV exported", description: `Exported ${disputeCandidates.length} dispute records.` });
  };

  const columns: Column<PlatformPayout>[] = useMemo(() => [
    {
      key: "reference",
      header: "Reference",
      sortValue: (e) => e.reference,
      cell: (e) => <span className="font-mono text-xs">{e.reference}</span>,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (e) => <span className="text-sm font-medium">{e.tenantName ?? e.tenantId}</span>,
      sortValue: (e) => e.tenantName ?? e.tenantId,
    },
    {
      key: "trader",
      header: "Trader",
      cell: (e) => <span className="text-sm">{e.traderName}</span>,
      sortValue: (e) => e.traderName,
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      cell: (e) => <span className="font-mono text-sm tabular-nums">{formatCurrency(e.amount, e.currency)}</span>,
      sortValue: (e) => e.amount,
    },
    {
      key: "ageDays",
      header: "Age (days)",
      numeric: true,
      cell: (e) => (
        <span className={`font-mono text-sm tabular-nums ${ageDays(e.createdAt) >= 14 ? "text-rose-600 font-semibold" : ""}`}>
          {ageDays(e.createdAt)}d
        </span>
      ),
      sortValue: (e) => ageDays(e.createdAt),
    },
    {
      key: "adjudication",
      header: "Decision",
      cell: (e) => {
        const res = resolutions[e.id];
        if (!res) return <StatusBadge tone="warning">Open</StatusBadge>;
        return <StatusBadge tone="success">{res.outcome}</StatusBadge>;
      },
    },
    {
      key: "actions",
      header: "Actions",
      cell: (e) => (
        <div className="flex items-center gap-1" onClick={(ev) => ev.stopPropagation()}>
          {e.status === "on-hold" ? (
            <Button
              size="sm"
              variant="secondary"
              className="h-7 px-2 text-xs"
              onClick={() => setCasePayoutId(e.id)}
            >
              <Gavel className="mr-1 h-3 w-3" /> Hold Case
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => {
              setSelectedPayout(e);
              setOutcome(resolutions[e.id]?.outcome ?? "uphold-trader");
              setDisputeReason(resolutions[e.id]?.reason ?? "");
            }}
          >
            <Scale className="mr-1 h-3 w-3" /> {resolutions[e.id] ? "Review" : "Adjudicate"}
          </Button>
        </div>
      ),
    },
  ], [resolutions]);

  return (
    <Page>
      <PageHeader
        title="Trader Disputes"
        description="Trader disputes a payout (amount, split percentage or non-arrival) and escalates beyond the tenant firm; the platform operator must adjudicate cross-tenant. (R10 PU-01)"
        icon={AlertTriangle}
        actions={
          <Button variant="outline" size="sm" onClick={handleExport} disabled={disputeCandidates.length === 0}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
        }
      />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-3 mb-6">
          <MetricCard label="Stale In-Flight (7d+)" value={disputeCandidates.length} icon={AlertTriangle} tone={disputeCandidates.length > 0 ? "warning" : "default"} />
          <MetricCard label="Open Disputes" value={openDisputes} icon={Scale} tone={openDisputes > 0 ? "negative" : "positive"} />
          <MetricCard label="Adjudicated" value={resolvedCount} icon={CheckCircle2} tone="positive" />
        </div>

        <Card>
          <CardContent className="p-0">
            <DataTable
              columns={columns}
              data={disputeCandidates}
              rowKey={(e) => e.id}
              onRowClick={(e) => {
                setSelectedPayout(e);
                setOutcome(resolutions[e.id]?.outcome ?? "uphold-trader");
                setDisputeReason(resolutions[e.id]?.reason ?? "");
              }}
              pageSize={20}
              searchableText={(e) => `${e.reference} ${e.traderName} ${e.tenantName ?? e.tenantId}`}
              emptyTitle="No dispute candidates"
              emptyDescription="No stale in-flight payouts found."
            />
          </CardContent>
        </Card>
      </PageContent>

      <Sheet
        open={selectedPayout !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedPayout(null);
        }}
      >
        <SheetContent className="sm:max-w-md">
          {selectedPayout && (
            <>
              <SheetHeader>
                <SheetTitle>Adjudicate {selectedPayout.reference}</SheetTitle>
                <SheetDescription>
                  {selectedPayout.tenantName ?? selectedPayout.tenantId} · {selectedPayout.traderName} · {formatCurrency(selectedPayout.amount, selectedPayout.currency)}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-6 space-y-4">
                <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
                  <div className="flex justify-between"><span className="text-muted-foreground">Status</span><span className="font-medium capitalize">{selectedPayout.status}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Age</span><span className="font-mono tabular-nums">{ageDays(selectedPayout.createdAt)} days</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Profit split</span><span className="font-mono tabular-nums">{selectedPayout.profitSplit}%</span></div>
                  {selectedPayout.holdReason && (
                    <div className="pt-1 border-t"><span className="text-muted-foreground">Hold reason: </span><span>{selectedPayout.holdReason}</span></div>
                  )}
                  <div className="pt-2 border-t">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 w-full text-xs"
                      onClick={() => {
                        const targetId = selectedPayout.id;
                        setSelectedPayout(null);
                        setCasePayoutId(targetId);
                      }}
                    >
                      <Gavel className="mr-1.5 h-3.5 w-3.5" />
                      {selectedPayout.status === "on-hold"
                        ? "Open Linked Hold Case & Evidence Drawer"
                        : "Open Compliance Evidence Drawer"}
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Platform adjudication outcome</Label>
                  <Select value={outcome} onValueChange={(v) => setOutcome(v as DisputeResolution["outcome"])}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="uphold-trader">Uphold Trader (Force Release)</SelectItem>
                      <SelectItem value="affirm-firm">Affirm Tenant Hold / Rejection</SelectItem>
                      <SelectItem value="split-adjustment">Split / Fee Recalculation</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {outcome === "uphold-trader" && selectedPayout.status === "on-hold" ? (
                  <label className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-50/30 p-2.5 text-xs dark:bg-emerald-950/20">
                    <Checkbox
                      checked={releaseHeldOnUphold}
                      onCheckedChange={(v) => setReleaseHeldOnUphold(v === true)}
                      className="mt-0.5"
                    />
                    <span>
                      Immediately release linked compliance hold on{" "}
                      <strong className="font-mono">{selectedPayout.reference}</strong> in the
                      payout store when upholding this dispute.
                    </span>
                  </label>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="dispute-reason">Adjudication rationale (required for audit)</Label>
                  <Textarea
                    id="dispute-reason"
                    rows={4}
                    placeholder="Document trade log verification, KYC match, or split audit finding…"
                    value={disputeReason}
                    onChange={(e) => setDisputeReason(e.target.value)}
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <Button className="flex-1" disabled={!disputeReason.trim()} onClick={handleResolve}>
                    Record Decision
                  </Button>
                  <Button variant="outline" onClick={() => setSelectedPayout(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
      <ComplianceHoldCaseDrawer
        payoutId={casePayoutId}
        open={casePayoutId !== null}
        onOpenChange={(open) => {
          if (!open) setCasePayoutId(null);
        }}
        actorName={user.name}
      />
    </Page>
  );
}