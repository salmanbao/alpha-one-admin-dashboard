"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  CreditCard,
  Download,
  FileText,
  Lock,
  Mail,
  PauseCircle,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { DunningDisputeDrawer } from "@/components/platform/dunning-dispute-drawer";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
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

type DunningFilter = "all" | "active" | "soft_locked" | "paused" | "suspended" | "normal";

export function DunningCollectionsPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const records = useDunningRecords();
  const { dunningSoftLocks } = useEnterpriseFleet();

  const [statusFilter, setStatusFilter] = useState<DunningFilter>("all");
  const [graceTarget, setGraceTarget] = useState<DunningRecord | null>(null);
  const [graceDays, setGraceDays] = useState("7");
  const [graceReason, setGraceReason] = useState("");
  const [escalateTarget, setEscalateTarget] = useState<DunningRecord | null>(null);
  const [softLockTarget, setSoftLockTarget] = useState<DunningRecord | null>(null);
  const [disputeInvoiceId, setDisputeInvoiceId] = useState<string | null>(null);

  const enriched = useMemo(
    () =>
      records.map((rec) => {
        const meta = dunningSoftLocks[rec.id] ?? {
          checkoutSoftLocked: false,
          retryScheduleStep:
            rec.daysOverdue >= 14
              ? ("Day 14" as const)
              : rec.daysOverdue >= 7
                ? ("Day 7" as const)
                : rec.daysOverdue >= 3
                  ? ("Day 3" as const)
                  : ("Day 1" as const),
        };
        const isSettledOrCancelled = rec.status === "normal" || rec.status === "cancelled";
        const isPaused = Boolean(rec.dunningPaused);
        return { rec, meta, isSettledOrCancelled, isPaused };
      }),
    [records, dunningSoftLocks],
  );

  const summary = useMemo(() => {
    const overdueAmount = enriched
      .filter((x) => !x.isSettledOrCancelled)
      .reduce((s, x) => s + x.rec.amount, 0);
    const activeCases = enriched.filter((x) => !x.isSettledOrCancelled).length;
    const softLocked = enriched.filter((x) => x.meta.checkoutSoftLocked).length;
    const paused = enriched.filter((x) => x.isPaused && !x.isSettledOrCancelled).length;
    const suspended = enriched.filter((x) => x.rec.status === "suspended").length;
    return { overdueAmount, activeCases, softLocked, paused, suspended };
  }, [enriched]);

  const filteredRows = useMemo(
    () =>
      enriched.filter(({ rec, meta, isSettledOrCancelled, isPaused }) => {
        if (statusFilter === "active" && isSettledOrCancelled) return false;
        if (statusFilter === "soft_locked" && !meta.checkoutSoftLocked) return false;
        if (statusFilter === "paused" && !isPaused) return false;
        if (statusFilter === "suspended" && rec.status !== "suspended") return false;
        if (statusFilter === "normal" && rec.status !== "normal") return false;
        return true;
      }),
    [enriched, statusFilter],
  );

  const openGraceDialog = (rec: DunningRecord) => {
    setGraceTarget(rec);
    setGraceDays("7");
    setGraceReason("");
  };

  const handleGrantGrace = () => {
    if (!graceTarget || !canManage) return;
    const parsedDays = Number(graceDays);
    if (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 90) {
      toast({
        title: "Invalid grace duration",
        description: "Enter between 1 and 90 days.",
        variant: "destructive",
      });
      return;
    }
    if (graceReason.trim().length < 4) {
      toast({
        title: "Justification required",
        description: "Provide at least 4 characters explaining this grace extension.",
        variant: "destructive",
      });
      return;
    }
    const days = Math.round(parsedDays);
    const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    updateDunningSoftLock(
      graceTarget.id,
      graceTarget.tenantId,
      graceTarget.tenantName,
      {
        graceExtendedUntil: until,
        graceReason: graceReason.trim(),
        checkoutSoftLocked: false,
      },
      user.name,
      `Granted ${days}-day audited dunning grace period until ${until} for ${graceTarget.tenantName}: ${graceReason.trim()}`,
    );
    toast({
      title: "Audited grace extension granted",
      description: `${graceTarget.tenantName} soft-lock paused through ${until}.`,
    });
    setGraceTarget(null);
  };

  const handleReinstate = (rec: DunningRecord) => {
    if (!canManage) return;
    const res = reinstateTenant(rec.id, user.name);
    updateDunningSoftLock(
      rec.id,
      rec.tenantId,
      rec.tenantName,
      {
        checkoutSoftLocked: false,
        graceExtendedUntil: undefined,
        graceReason: undefined,
      },
      user.name,
      `Auto-lifted checkout soft-lock and cleared grace metadata on reinstatement of ${rec.tenantName}.`,
    );
    toast({ title: res.title, description: res.description });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenant", header: "Tenant", value: (x) => x.rec.tenantName },
        { key: "invoice", header: "Invoice #", value: (x) => x.rec.invoiceNumber },
        { key: "amount", header: "Amount (USD)", value: (x) => x.rec.amount },
        { key: "daysOverdue", header: "Days Overdue", value: (x) => x.rec.daysOverdue },
        { key: "status", header: "Stage", value: (x) => x.rec.status },
        { key: "cadence", header: "Retry Step", value: (x) => x.meta.retryScheduleStep },
        { key: "paused", header: "Dunning Paused", value: (x) => (x.isPaused ? "Yes" : "No") },
        {
          key: "softLocked",
          header: "Checkout Soft-Locked",
          value: (x) => (x.meta.checkoutSoftLocked ? "Yes" : "No"),
        },
        { key: "graceUntil", header: "Grace Until", value: (x) => x.meta.graceExtendedUntil ?? "" },
      ],
      `dunning-collections-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredRows.length > 0) {
      recordAudit({
        actor: user.name,
        action: "dunning.csv_exported",
        target: "dunning-collections",
        severity: "info",
        detail: `Exported ${filteredRows.length} dunning record(s) to CSV.`,
      });
    }
  };

  const columns: Column<(typeof enriched)[0]>[] = [
    {
      key: "tenant",
      header: "Tenant & Invoice",
      cell: ({ rec }) => (
        <div className="min-w-0 space-y-0.5">
          <div className="font-medium text-foreground">{rec.tenantName}</div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-muted-foreground tabular-nums">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate("invoice-detail", { id: rec.invoiceId });
              }}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <FileText className="h-3 w-3" />
              {rec.invoiceNumber}
            </button>
            <span>· {rec.daysOverdue}d overdue</span>
          </div>
        </div>
      ),
      sortValue: ({ rec }) => rec.tenantName,
    },
    {
      key: "amount",
      header: "Past Due Amount",
      numeric: true,
      cell: ({ rec }) => (
        <span className="font-mono font-semibold tabular-nums">
          {formatCurrency(rec.amount)}
        </span>
      ),
      sortValue: ({ rec }) => rec.amount,
    },
    {
      key: "stage",
      header: "Stage & Controls",
      cell: ({ rec, meta, isPaused }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge
            tone={
              rec.status === "normal"
                ? "success"
                : rec.status === "suspended"
                  ? "danger"
                  : rec.status === "cancelled"
                    ? "muted"
                    : "warning"
            }
          >
            {rec.status}
          </StatusBadge>
          <span className="font-mono text-xs text-muted-foreground">
            {meta.retryScheduleStep}
          </span>
          {isPaused ? (
            <Badge
              variant="outline"
              className="gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
              title={rec.pauseReason ?? "Dispute review active"}
            >
              <PauseCircle className="h-2.5 w-2.5" /> Dunning Paused
            </Badge>
          ) : null}
        </div>
      ),
      sortValue: ({ rec }) => rec.daysOverdue,
    },
    {
      key: "softLock",
      header: "Checkout Soft-Lock",
      cell: ({ rec, meta, isSettledOrCancelled, isPaused }) => (
        <div className="flex items-center gap-2">
          <Switch
            aria-label={`Toggle checkout soft-lock for ${rec.tenantName}`}
            checked={meta.checkoutSoftLocked}
            disabled={!canManage || isSettledOrCancelled || (!meta.checkoutSoftLocked && isPaused)}
            onCheckedChange={(checked) => {
              if (checked) {
                setSoftLockTarget(rec);
              } else {
                updateDunningSoftLock(
                  rec.id,
                  rec.tenantId,
                  rec.tenantName,
                  { checkoutSoftLocked: false },
                  user.name,
                  `Lifted non-destructive checkout soft-lock for ${rec.tenantName}.`,
                );
                toast({
                  title: "Checkout soft-lock lifted",
                  description: `${rec.tenantName} checkout cashier restored.`,
                });
              }
            }}
          />
          <span className="text-xs text-muted-foreground">
            {meta.checkoutSoftLocked ? "Soft-Locked" : "Open"}
          </span>
        </div>
      ),
    },
    {
      key: "grace",
      header: "Grace / Payment Link",
      cell: ({ meta }) => (
        <div className="space-y-0.5 text-xs text-muted-foreground">
          {meta.graceExtendedUntil ? (
            <div className="font-medium text-amber-700 dark:text-amber-400">
              Grace until {meta.graceExtendedUntil}
            </div>
          ) : (
            <div>No active grace</div>
          )}
          {meta.paymentLinkDispatchedAt ? (
            <div className="text-emerald-700 dark:text-emerald-400">
              Link sent {new Date(meta.paymentLinkDispatchedAt).toLocaleTimeString()}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: ({ rec, isSettledOrCancelled, isPaused }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => setDisputeInvoiceId(rec.invoiceId)}
          >
            <Scale className="me-1 h-3 w-3" /> Dispute
          </Button>
          {canManage ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                disabled={isSettledOrCancelled}
                onClick={() => {
                  const res = sendReminder(rec.id, user.name);
                  updateDunningSoftLock(
                    rec.id,
                    rec.tenantId,
                    rec.tenantName,
                    { paymentLinkDispatchedAt: new Date().toISOString() },
                    user.name,
                    `Dispatched 1-click payment link for ${rec.invoiceNumber}.`,
                  );
                  toast({
                    title: "1-click payment link dispatched",
                    description: res.description,
                  });
                }}
              >
                <Mail className="me-1 h-3 w-3" /> Pay Link
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                disabled={isSettledOrCancelled}
                onClick={() => openGraceDialog(rec)}
              >
                Grace
              </Button>
              {rec.status === "suspended" ? (
                <Button size="sm" className="h-7 px-2 text-xs" onClick={() => handleReinstate(rec)}>
                  <RotateCcw className="me-1 h-3 w-3" /> Reinstate
                </Button>
              ) : !isSettledOrCancelled ? (
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-7 px-2 text-xs"
                  disabled={isPaused}
                  title={isPaused ? "Escalation blocked while dunning is paused" : undefined}
                  onClick={() => setEscalateTarget(rec)}
                >
                  Escalate
                </Button>
              ) : (
                <StatusBadge tone="success">
                  <ShieldCheck className="me-1 h-3 w-3" />
                  {rec.status === "normal" ? "Settled" : "Cancelled"}
                </StatusBadge>
              )}
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  summary.suspended > 0
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : summary.activeCases > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.suspended > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : summary.activeCases > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.activeCases} active queue{summary.activeCases === 1 ? "" : "s"}
                {summary.paused > 0 ? ` · ${summary.paused} paused` : ""}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Dunning, Collections &amp; Soft-Locks
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage Day 1/3/7/14 retry schedules across past-due tenant invoices, gate non-destructive checkout soft-locks, and dispatch 1-click payment links.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("platform-billing")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <CreditCard className="h-3.5 w-3.5" /> Billing &amp; Invoices
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Dunning collections metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === "active" ? "all" : "active"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "active" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Delinquent AR Balance</span>
              <CreditCard
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.overdueAmount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.overdueAmount)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {summary.activeCases} active dunning case{summary.activeCases === 1 ? "" : "s"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === "soft_locked" ? "all" : "soft_locked"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "soft_locked" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Checkout Soft-Locked</span>
              <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.softLocked}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              New sales paused · traders safe
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === "suspended" ? "all" : "suspended"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "suspended" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Full Suspensions</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.suspended > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.suspended}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Past Day 14 escalation
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === "paused" ? "all" : "paused"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
              statusFilter === "paused" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Retry Cadence</span>
              <Clock className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              D1/3/7/14
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {summary.paused > 0 ? `${summary.paused} paused for dispute` : "Automated reminders active"}
            </p>
          </button>
        </section>

        <Card className="border-border/80">
          <CardHeader className="space-y-3 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Global Collections Workbench</CardTitle>
                <CardDescription>
                  Non-destructive checkout soft-locks pause new challenge sales while keeping active trader positions intact. Escalations to suspension require peer approval.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "active", label: "Active Queue" },
                    { id: "soft_locked", label: "Soft-Locked" },
                    { id: "paused", label: "Paused" },
                    { id: "suspended", label: "Suspended" },
                    { id: "normal", label: "Settled" },
                  ] as const
                ).map((tab) => (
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
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(x) => x.rec.id}
              searchableText={(x) =>
                `${x.rec.tenantName} ${x.rec.invoiceNumber} ${x.rec.status}`
              }
              searchPlaceholder="Search tenant or invoice number…"
              pageSize={10}
              emptyTitle="No matching dunning records"
              emptyDescription="Try clearing the active filter or search term."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Grace Extension Modal */}
      <Dialog open={!!graceTarget} onOpenChange={(o) => !o && setGraceTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Grant Audited Grace Extension — {graceTarget?.tenantName}</DialogTitle>
            <DialogDescription>
              Pauses automated checkout soft-lock and suspension timers while awaiting wire clearance (1–90 days).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="gr-days" className="text-xs">Extension Duration (Days)</Label>
              <Input
                id="gr-days"
                type="number"
                min={1}
                max={90}
                value={graceDays}
                onChange={(e) => setGraceDays(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gr-reason" className="text-xs">Audit Justification (required)</Label>
              <Input
                id="gr-reason"
                value={graceReason}
                placeholder="e.g. Wire remittance SWIFT receipt verified"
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

      {/* Soft-Lock Engagement gated behind SensitiveActionDialog */}
      <SensitiveActionDialog
        open={softLockTarget !== null}
        onOpenChange={(o) => !o && setSoftLockTarget(null)}
        actionKey="dunning.soft_lock"
        requireReason
        tenantId={softLockTarget?.tenantId}
        title={softLockTarget ? `Engage checkout soft-lock — ${softLockTarget.tenantName}` : "Checkout soft-lock"}
        consequence={
          softLockTarget
            ? `Blocks new evaluation purchases on ${softLockTarget.tenantName} for unpaid invoice ${softLockTarget.invoiceNumber} (${formatCurrency(softLockTarget.amount)}). Live trader positions remain unaffected.`
            : ""
        }
        onExecute={(reason) => {
          if (!softLockTarget) return;
          updateDunningSoftLock(
            softLockTarget.id,
            softLockTarget.tenantId,
            softLockTarget.tenantName,
            { checkoutSoftLocked: true },
            user.name,
            `Engaged non-destructive checkout soft-lock for ${softLockTarget.tenantName}: ${reason}`,
          );
          toast({
            title: "Checkout soft-lock engaged",
            description: `${softLockTarget.tenantName} new challenge sales paused; live trader positions unaffected.`,
          });
          setSoftLockTarget(null);
        }}
      />

      {/* Escalation gated behind SensitiveActionDialog (twoOperator when escalating overdue -> suspended) */}
      <SensitiveActionDialog
        open={escalateTarget !== null}
        onOpenChange={(o) => !o && setEscalateTarget(null)}
        actionKey="dunning.escalate"
        twoOperator={escalateTarget?.status === "overdue"}
        requireReason
        tenantId={escalateTarget?.tenantId}
        title={escalateTarget ? `Escalate dunning — ${escalateTarget.tenantName}` : "Escalate dunning"}
        consequence={
          escalateTarget
            ? escalateTarget.status === "overdue"
              ? `Advances ${escalateTarget.invoiceNumber} (${formatCurrency(escalateTarget.amount)}) from overdue to FULL SUSPENSION. Requires peer Finance sign-off.`
              : `Advances ${escalateTarget.invoiceNumber} (${formatCurrency(escalateTarget.amount)}) from ${escalateTarget.status} to the next collections stage.`
            : ""
        }
        blastRadius={
          escalateTarget
            ? [
                `Invoice: ${escalateTarget.invoiceNumber} (${formatCurrency(escalateTarget.amount)})`,
                `Current stage: ${escalateTarget.status} (${escalateTarget.daysOverdue}d overdue)`,
              ]
            : []
        }
        approvalPayload={escalateTarget ? { recordId: escalateTarget.id } : undefined}
        onExecute={() => {
          if (!escalateTarget) return;
          const res = escalateDunning(escalateTarget.id, user.name);
          toast({
            title: res.title,
            description: res.description,
            variant: res.blocked ? "destructive" : "default",
          });
          setEscalateTarget(null);
        }}
      />

      <DunningDisputeDrawer
        invoiceId={disputeInvoiceId}
        open={disputeInvoiceId !== null}
        readOnly={!canManage}
        onOpenChange={(open) => {
          if (!open) setDisputeInvoiceId(null);
        }}
      />
    </Page>
  );
}
