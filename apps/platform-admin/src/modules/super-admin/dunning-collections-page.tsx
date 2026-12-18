"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  CreditCard,
  Lock,
  Mail,
  RotateCcw,
  Search,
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

type DunningFilter = "all" | "active" | "soft_locked" | "suspended" | "normal";

export function DunningCollectionsPage() {
  const { user, navigate } = usePlatform();
  const records = useDunningRecords();
  const { dunningSoftLocks } = useEnterpriseFleet();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<DunningFilter>("all");
  const [graceTarget, setGraceTarget] = useState<DunningRecord | null>(null);
  const [escalateTarget, setEscalateTarget] = useState<DunningRecord | null>(null);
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

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((rec) => {
      const isSoftLocked = Boolean(dunningSoftLocks[rec.id]?.checkoutSoftLocked);
      if (statusFilter === "active" && rec.status === "normal") return false;
      if (statusFilter === "soft_locked" && !isSoftLocked) return false;
      if (statusFilter === "suspended" && rec.status !== "suspended") return false;
      if (statusFilter === "normal" && rec.status !== "normal") return false;
      if (!q) return true;
      return (
        rec.tenantName.toLowerCase().includes(q) ||
        rec.invoiceNumber.toLowerCase().includes(q) ||
        rec.status.toLowerCase().includes(q)
      );
    });
  }, [records, dunningSoftLocks, search, statusFilter]);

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

  const handleConfirmEscalate = () => {
    if (!escalateTarget) return;
    const res = escalateDunning(escalateTarget.id);
    toast({ title: res.title, description: res.description });
    setEscalateTarget(null);
  };

  return (
    <Page>
      <PageHeader
        title="Dunning, Collections & Soft-Locks"
        description="Manage Day 1/3/7/14 retry schedules across past-due tenant invoices, toggle non-destructive checkout soft-locks, and dispatch 1-click payment links."
        icon={CreditCard}
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate("platform-billing")}>
            Open Billing &amp; Invoices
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
            onClick={() => setStatusFilter((prev) => (prev === "active" ? "all" : "active"))}
            className={cn(statusFilter === "active" && "ring-1 ring-primary/60")}
          />
          <MetricCard
            label="Checkout Soft-Locked"
            value={summary.softLocked}
            deltaLabel="New sales paused · traders safe"
            icon={Lock}
            tone={summary.softLocked > 0 ? "warning" : "default"}
            onClick={() => setStatusFilter((prev) => (prev === "soft_locked" ? "all" : "soft_locked"))}
            className={cn(statusFilter === "soft_locked" && "ring-1 ring-primary/60")}
          />
          <MetricCard
            label="Full Suspensions"
            value={summary.suspended}
            deltaLabel="Past Day 14 escalation"
            icon={AlertTriangle}
            tone={summary.suspended > 0 ? "negative" : "positive"}
            onClick={() => setStatusFilter((prev) => (prev === "suspended" ? "all" : "suspended"))}
            className={cn(statusFilter === "suspended" && "ring-1 ring-primary/60")}
          />
          <MetricCard
            label="Retry Cadence"
            value="D1 / D3 / D7 / D14"
            deltaLabel="Automated Stripe & wire reminders"
            icon={Clock}
            onClick={() => setStatusFilter("all")}
            className={cn(statusFilter === "all" && "ring-1 ring-primary/30")}
          />
        </div>

        <Card>
          <CardHeader className="space-y-3">
            <div>
              <CardTitle className="text-base">Global Collections Workbench</CardTitle>
              <CardDescription>
                Non-destructive checkout soft-locks block new evaluation purchases while keeping open trading positions alive until payment settles.
              </CardDescription>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tenant or invoice number…"
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {([
                  { id: "all", label: "All" },
                  { id: "active", label: "Active Queue" },
                  { id: "soft_locked", label: "Soft-Locked" },
                  { id: "suspended", label: "Suspended" },
                  { id: "normal", label: "Settled" },
                ] as const).map((tab) => (
                  <Button
                    key={tab.id}
                    size="sm"
                    variant={statusFilter === tab.id ? "default" : "outline"}
                    onClick={() => setStatusFilter(tab.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tenant &amp; Invoice</TableHead>
                    <TableHead className="text-right">Past Due Amount</TableHead>
                    <TableHead>Stage &amp; Cadence</TableHead>
                    <TableHead>Checkout Soft-Lock</TableHead>
                    <TableHead>Grace / Payment Link</TableHead>
                    <TableHead className="text-right">Collections Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRecords.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-xs text-muted-foreground">
                        No dunning records match the current filter.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredRecords.map((rec) => {
                      const meta = dunningSoftLocks[rec.id] ?? {
                        checkoutSoftLocked: false,
                        retryScheduleStep: rec.daysOverdue >= 14 ? "Day 14" : rec.daysOverdue >= 7 ? "Day 7" : "Day 3",
                      };
                      return (
                        <TableRow key={rec.id}>
                          <TableCell>
                            <div className="font-medium">{rec.tenantName}</div>
                            <div className="font-mono text-xs text-muted-foreground tabular-nums">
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
                                  onClick={() => setEscalateTarget(rec)}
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
                    })
                  )}
                </TableBody>
              </Table>
            </div>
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

      <AlertDialog open={!!escalateTarget} onOpenChange={(o) => !o && setEscalateTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Escalate dunning for {escalateTarget?.tenantName}?</AlertDialogTitle>
            <AlertDialogDescription>
              Advancing {escalateTarget?.invoiceNumber} ({escalateTarget ? formatCurrency(escalateTarget.amount) : "$0"}) moves this tenant to the next collections stage and may restrict checkout or suspend tenant access. Every escalation is recorded in the audit trail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmEscalate}>
              Confirm Escalation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
