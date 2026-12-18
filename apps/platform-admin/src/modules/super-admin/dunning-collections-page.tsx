"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  CreditCard,
  Lock,
  Mail,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  escalateDunning,
  reinstateTenant,
  sendReminder,
  useDunningRecords,
  type DunningRecord,
} from "@/lib/platform/dunning-store";
import {
  updateDunningSoftLock,
  useEnterpriseFleet,
} from "@/lib/platform/enterprise-fleet-store";
import { toast } from "@/hooks/use-toast";

export function DunningCollectionsPage() {
  const { user, navigate } = usePlatform();
  const records = useDunningRecords();
  const { dunningSoftLocks } = useEnterpriseFleet();

  const [graceTarget, setGraceTarget] = useState<DunningRecord | null>(null);
  const [graceDays, setGraceDays] = useState("7");
  const [graceReason, setGraceReason] = useState("Wire remittance SWIFT receipt verified");

  const summary = useMemo(() => {
    const overdueAmount = records
      .filter((r) => r.status !== "normal")
      .reduce((s, r) => s + r.amount, 0);
    const activeCases = records.filter((r) => r.status !== "normal").length;
    const softLocked = records.filter((r) => dunningSoftLocks[r.id]?.checkoutSoftLocked).length;
    const suspended = records.filter((r) => r.status === "suspended").length;
    return { overdueAmount, activeCases, softLocked, suspended };
  }, [records, dunningSoftLocks]);

  const handleGrantGrace = () => {
    if (!graceTarget) return;
    const days = Math.max(1, Number(graceDays) || 7);
    const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    updateDunningSoftLock(
      graceTarget.id,
      graceTarget.tenantId,
      graceTarget.tenantName,
      {
        graceExtendedUntil: until,
        graceReason: graceReason.trim() || "Executive grace extension",
        checkoutSoftLocked: false,
      },
      user.name,
      `Granted ${days}-day audited dunning grace period until ${until} for ${graceTarget.tenantName}: ${graceReason}`,
    );
    toast({
      title: "Audited grace extension granted",
      description: `${graceTarget.tenantName} soft-lock paused through ${until}.`,
    });
    setGraceTarget(null);
  };

  return (
    <Page>
      <PageHeader
        title="Fleet-Wide Dunning, Collections & Soft-Lock Queue"
        description="Manage Day 1/3/7/14 retry schedules across delinquent B2B SaaS invoices, toggle non-destructive checkout soft-locks (pausing new challenge sales without liquidating active traders), and dispatch 1-click payment links."
        icon={CreditCard}
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate("platform-billing")}>
            Open Billing & Invoices
          </Button>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Delinquent AR Balance"
            value={formatCurrency(summary.overdueAmount)}
            deltaLabel={`${summary.activeCases} active dunning queues`}
            icon={CreditCard}
            tone={summary.overdueAmount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Checkout Soft-Locked"
            value={summary.softLocked}
            deltaLabel="New sales paused · traders safe"
            icon={Lock}
            tone={summary.softLocked > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Full Suspensions"
            value={summary.suspended}
            deltaLabel="Past Day 14 escalation"
            icon={AlertTriangle}
            tone={summary.suspended > 0 ? "negative" : "positive"}
          />
          <MetricCard
            label="Retry Cadence"
            value="D1 / D3 / D7 / D14"
            deltaLabel="Automated Stripe & wire reminders"
            icon={Clock}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Global Collections Workbench</CardTitle>
            <CardDescription>
              Non-destructive checkout soft-locks block new evaluation purchases while keeping open MT5/TradeLocker positions alive until payment settles.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant & Invoice</TableHead>
                  <TableHead className="text-right">Past Due Amount</TableHead>
                  <TableHead>Stage & Cadence</TableHead>
                  <TableHead>Checkout Soft-Lock</TableHead>
                  <TableHead>Grace / Payment Link</TableHead>
                  <TableHead className="text-right">Collections Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((rec) => {
                  const meta = dunningSoftLocks[rec.id] ?? {
                    checkoutSoftLocked: false,
                    retryScheduleStep: rec.daysOverdue >= 14 ? "Day 14" : rec.daysOverdue >= 7 ? "Day 7" : "Day 3",
                  };
                  return (
                    <TableRow key={rec.id}>
                      <TableCell>
                        <div className="font-medium">{rec.tenantName}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {rec.invoiceNumber} · {rec.daysOverdue}d overdue
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(rec.amount)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge
                            tone={
                              rec.status === "normal"
                                ? "success"
                                : rec.status === "suspended"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {rec.status}
                          </StatusBadge>
                          <span className="font-mono text-xs text-muted-foreground">
                            {meta.retryScheduleStep}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={meta.checkoutSoftLocked}
                            onCheckedChange={(checked) => {
                              updateDunningSoftLock(
                                rec.id,
                                rec.tenantId,
                                rec.tenantName,
                                { checkoutSoftLocked: checked },
                                user.name,
                                `${checked ? "Engaged" : "Lifted"} non-destructive checkout soft-lock for ${rec.tenantName}.`,
                              );
                              toast({
                                title: checked ? "Checkout soft-lock engaged" : "Checkout soft-lock lifted",
                                description: checked
                                  ? `${rec.tenantName} new challenge sales paused; live trader positions unaffected.`
                                  : `${rec.tenantName} checkout cashier restored.`,
                              });
                            }}
                          />
                          <span className="text-xs text-muted-foreground">
                            {meta.checkoutSoftLocked ? "Soft-Locked" : "Open"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {meta.graceExtendedUntil ? (
                          <div>Grace until {meta.graceExtendedUntil}</div>
                        ) : (
                          <div>No active grace</div>
                        )}
                        {meta.paymentLinkDispatchedAt ? (
                          <div className="text-emerald-600">
                            Link sent {new Date(meta.paymentLinkDispatchedAt).toLocaleTimeString()}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const res = sendReminder(rec.id);
                              updateDunningSoftLock(
                                rec.id,
                                rec.tenantId,
                                rec.tenantName,
                                { paymentLinkDispatchedAt: new Date().toISOString() },
                                user.name,
                                `Dispatched 1-click Stripe/wire payment link for ${rec.invoiceNumber}.`,
                              );
                              toast({
                                title: "1-click payment link dispatched",
                                description: res.description,
                              });
                            }}
                          >
                            <Mail className="mr-1 h-3 w-3" />
                            Pay Link
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setGraceTarget(rec)}
                          >
                            Grace
                          </Button>
                          {rec.status === "suspended" ? (
                            <Button
                              size="sm"
                              onClick={() => {
                                const res = reinstateTenant(rec.id);
                                toast({ title: res.title, description: res.description });
                              }}
                            >
                              <RotateCcw className="mr-1 h-3 w-3" />
                              Reinstate
                            </Button>
                          ) : rec.status !== "normal" ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => {
                                const res = escalateDunning(rec.id);
                                toast({ title: res.title, description: res.description });
                              }}
                            >
                              Escalate
                            </Button>
                          ) : (
                            <StatusBadge tone="success">
                              <ShieldCheck className="mr-1 h-3 w-3" />
                              Settled
                            </StatusBadge>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      <Dialog open={!!graceTarget} onOpenChange={(o) => !o && setGraceTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Grant Audited Grace Extension — {graceTarget?.tenantName}</DialogTitle>
            <DialogDescription>
              Pauses automated checkout soft-lock and suspension timers while awaiting wire clearance.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="gr-days">Extension Duration (Days)</Label>
              <Input
                id="gr-days"
                type="number"
                value={graceDays}
                onChange={(e) => setGraceDays(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="gr-reason">Audit Justification</Label>
              <Input
                id="gr-reason"
                value={graceReason}
                onChange={(e) => setGraceReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGraceTarget(null)}>Cancel</Button>
            <Button onClick={handleGrantGrace}>Grant Grace Period</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
