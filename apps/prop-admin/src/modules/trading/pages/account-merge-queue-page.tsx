"use client";

import { useState } from "react";
import { validateAccountMerge } from "@pfaas/platform-core";
import {
  AlertTriangle,
  CheckCircle2,
  GitMerge,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  decideAccountMerge,
  useTraderDeskStore,
  type AccountMergeRequest,
} from "@/lib/platform/trader-desk-store";

export function AccountMergeQueuePage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();
  const [rejecting, setRejecting] = useState<AccountMergeRequest | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const pendingCount = store.mergeRequests.filter((m) => m.status === "pending").length;
  const mergedCount = store.mergeRequests.filter((m) => m.status === "merged").length;
  const pendingVolume = store.mergeRequests
    .filter((m) => m.status === "pending")
    .reduce((s, m) => s + m.sources.reduce((a, x) => a + x.startingBalance, 0), 0);

  const handleApprove = (req: AccountMergeRequest) => {
    const check = validateAccountMerge(req.sources, req.maxAllocationCapUsd);
    if (!check.eligible) {
      toast({
        title: "Merge Blocked by Policy Guard",
        description: check.reasons[0],
        variant: "destructive",
      });
      return;
    }
    decideAccountMerge(
      req.id,
      "merged",
      `Archived ${req.sources.map((s) => s.id).join(" + ")} and provisioned ${formatCurrency(check.combinedCapitalUsd, tenant.currency)} combined funded login with recalculated drawdown.`,
    );
    toast({
      title: `Accounts Merged (${req.traderName})`,
      description: `Combined ${req.sources.length} accounts into ${formatCurrency(check.combinedCapitalUsd, tenant.currency)} funded login.`,
    });
  };

  const handleRejectConfirm = () => {
    if (!rejecting) return;
    const reason = rejectReason.trim() || "Failed pre-merge flat-position or $400K capital cap check.";
    decideAccountMerge(rejecting.id, "rejected", reason);
    toast({
      title: `Merge Request Rejected (${rejecting.id})`,
      description: reason,
    });
    setRejectReason("");
    setRejecting(null);
  };

  return (
    <Page>
      <PageHeader
        title="Account Merge & Split Execution Queue"
        description="Operational counterpart to Trader Portal /account-merge — validates flat positions, matching program family, and $400K aggregate capital cap before provisioning a combined funded login."
        icon={GitMerge}
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard
            label="Pending Merge Requests"
            value={pendingCount}
            deltaLabel={`${store.mergeRequests.length} total requests`}
            tone={pendingCount > 0 ? "warning" : "positive"}
            icon={GitMerge}
          />
          <MetricCard
            label="Pending Combined Capital"
            value={formatCurrency(pendingVolume, tenant.currency)}
            deltaLabel="Max single-trader cap: $400,000"
            tone="default"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Completed Merges"
            value={mergedCount}
            deltaLabel="Source logins auto-archived"
            tone="positive"
            icon={CheckCircle2}
          />
        </div>

        <div className="space-y-4">
          {store.mergeRequests.map((req) => {
            const validation = validateAccountMerge(req.sources, req.maxAllocationCapUsd);
            return (
              <Card key={req.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <span>{req.traderName}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {req.id}
                        </Badge>
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {req.traderEmail} · Requested {new Date(req.requestedAt).toLocaleString()} · Target Combined Capital{" "}
                        <span className="font-mono font-semibold text-foreground">
                          {formatCurrency(validation.combinedCapitalUsd, tenant.currency)}
                        </span>
                      </CardDescription>
                    </div>
                    <Badge
                      variant={req.status === "merged" ? "default" : req.status === "rejected" ? "destructive" : "secondary"}
                      className="capitalize"
                    >
                      {req.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    {req.sources.map((src) => (
                      <div key={src.id} className="rounded-md border bg-muted/20 p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-foreground">{src.id}</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {formatCurrency(src.startingBalance, tenant.currency)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>{src.programName}</span>
                          <span className={src.openPositionCount > 0 ? "font-semibold text-rose-600" : "text-emerald-600"}>
                            {src.openPositionCount} open pos
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Automated Policy Verification Banner */}
                  <div
                    className={`rounded-md border p-3 text-xs ${
                      validation.eligible
                        ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300"
                        : "border-rose-500/30 bg-rose-500/5 text-rose-800 dark:text-rose-300"
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      {validation.eligible ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          All @pfaas/platform-core Merge Pre-Checks Passed (Flat · Same Program · &le; $400K Cap)
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          Automated Policy Guard Blocked Merge ({validation.reasons.length} blocker)
                        </>
                      )}
                    </div>
                    {!validation.eligible ? (
                      <ul className="mt-1.5 list-disc ps-5 text-[11px]">
                        {validation.reasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>

                  {req.mergedAccountId ? (
                    <div className="rounded-md border bg-muted/40 p-2.5 font-mono text-xs text-foreground">
                      Provisioned Combined Login: <span className="font-bold text-primary">{req.mergedAccountId}</span> ·{" "}
                      {req.decisionNote}
                    </div>
                  ) : req.decisionNote ? (
                    <div className="rounded-md border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                      {req.decisionNote}
                    </div>
                  ) : null}

                  {req.status === "pending" ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={!validation.eligible}
                        onClick={() => handleApprove(req)}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <GitMerge className="h-3.5 w-3.5" />
                        Approve Merge &amp; Provision Combined Login
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setRejecting(req)}
                        className="h-8 gap-1.5 text-xs"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject with Reason
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Dialog open={Boolean(rejecting)} onOpenChange={(o) => !o && setRejecting(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reject Merge Request · {rejecting?.id}</DialogTitle>
              <DialogDescription>
                Provide a clear remediation message sent to {rejecting?.traderName}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 text-xs">
              <Label htmlFor="merge-reject-reason" className="text-xs">Rejection Reason</Label>
              <Input
                id="merge-reject-reason"
                placeholder="e.g., Close open position on ACC-88412 and reduce combined size below $400K."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRejecting(null)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleRejectConfirm}>
                Reject Merge Request
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
