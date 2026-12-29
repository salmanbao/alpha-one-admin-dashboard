"use client";

/**
 * Evaluation Queue — PRD §4.3 / §4.6.2 / §4.17.
 *
 * The admin review step for challenge evaluations that reached a decision
 * point. Mirrors the payout review pattern:
 *   - Approve  → POST /evaluation/:id/approve
 *   - Reject   → POST /evaluation/:id/reject (reason required, §24 friction)
 *   - Override → POST /evaluation/:id/override (force pass/fail, reason
 *                required — manual overrides are audit-logged)
 *
 * Decisions mutate the session evaluation store; the queue table, KPI
 * cards and the sidebar "Evaluation Queue" count badge all re-render from
 * that single source of truth.
 */

import { useState } from "react";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { formatPermissionRequirement } from "@/lib/platform/prop-role-workspace";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantKyc,
  getTenantPositions,
} from "@/lib/platform/mock-data";
import { effectiveBreachStatus } from "@/modules/risk/breach-store";
import { effectiveKycStatus } from "@/modules/kyc/kyc-store";
import {
  decideEvaluation,
  getEvaluations,
  useEvaluationVersion,
  type Evaluation,
} from "@/modules/trading/evaluation-store";
import { computeEvaluationProgressPct } from "@/lib/platform/prop-flow-helpers";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  ExternalLink,
  MoreVertical,
  Scale,
  UserCheck,
  XCircle,
  AlertTriangle,
} from "lucide-react";

type StatusTone = "warning" | "success" | "danger" | "info";

export const statusTone: Record<Evaluation["status"], StatusTone> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
  overridden: "info",
};

export const statusLabel: Record<Evaluation["status"], string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  overridden: "Overridden",
};

/** Compute SLA aging label & tone from evaluation requestedAt timestamp. */
export function getEvaluationSlaBadge(requestedAt: string): {
  label: string;
  toneClass: string;
  isBreached: boolean;
} {
  const hrs = Math.max(0, (Date.now() - new Date(requestedAt).getTime()) / (60 * 60 * 1000));
  if (hrs > 24) {
    const days = Math.floor(hrs / 24);
    return {
      label: `${days}d ${Math.round(hrs % 24)}h · >24h SLA`,
      toneClass: "text-rose-700 dark:text-rose-400",
      isBreached: true,
    };
  }
  if (hrs >= 4) {
    return {
      label: `${Math.round(hrs)}h · 4–24h`,
      toneClass: "text-amber-700 dark:text-amber-400",
      isBreached: false,
    };
  }
  return {
    label: `${Math.max(1, Math.round(hrs))}h · <4h`,
    toneClass: "text-emerald-700 dark:text-emerald-400",
    isBreached: false,
  };
}

/* ------------------------------------------------------------------ */
/* Per-row actions — Approve (Pre-Flight) / Reject / Override          */
/* ------------------------------------------------------------------ */

/** Shared by the queue's actions column and evaluation-detail-page. */
export function EvaluationRowActions({ ev }: { ev: Evaluation }) {
  const { user, runtime } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const canDecide = hasPermission(user, "challenge.update");

  const [approveOpen, setApproveOpen] = useState(false);
  const [checklistAck, setChecklistAck] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideOutcome, setOverrideOutcome] = useState<"pass" | "fail">("pass");

  // Pre-flight promotion checks derived from tenant records
  const acct = getTenantAccounts(tid).find(
    (a) => a.login === ev.accountLogin || a.traderName.toLowerCase() === ev.traderName.toLowerCase(),
  );
  const openPositionsCount = acct
    ? getTenantPositions(tid).filter((p) => p.accountId === acct.id).length
    : 0;
  const kycRecord = getTenantKyc(tid).find(
    (k) =>
      (acct && k.traderId === acct.traderId) ||
      k.traderName.toLowerCase() === ev.traderName.toLowerCase(),
  );
  const kycVerified = kycRecord ? effectiveKycStatus(kycRecord) === "approved" : true;
  const needsFundedKyc =
    ev.phase.toLowerCase().includes("2") ||
    ev.phase.toLowerCase().includes("3") ||
    ev.phase.toLowerCase().includes("funded");
  const openBreachesCount = getTenantBreaches(tid).filter(
    (b) =>
      effectiveBreachStatus(b) === "open" &&
      ((acct && b.traderId === acct.traderId) ||
        b.traderName.toLowerCase() === ev.traderName.toLowerCase()),
  ).length;
  const minDaysMet = ev.daysTraded >= ev.minDays;
  const consistencyOk = ev.drawdownUsedPct <= 6.5;

  const preflightItems = [
    {
      id: "flat",
      label: "0 open positions on account",
      passed: openPositionsCount === 0,
      detail: openPositionsCount === 0 ? "Flat book confirmed" : `${openPositionsCount} open position(s) — flatten before promoting`,
    },
    {
      id: "kyc",
      label: needsFundedKyc ? "KYC verified for Funded promotion" : "KYC status checked",
      passed: !needsFundedKyc || kycVerified,
      detail: kycVerified ? "Identity verified" : "Pending KYC approval before live funding",
    },
    {
      id: "consistency",
      label: "Consistency & drawdown hygiene check",
      passed: consistencyOk,
      detail: `Max DD used ${ev.drawdownUsedPct}% (threshold ≤ 6.5%)`,
    },
    {
      id: "min-days",
      label: "Minimum trading days satisfied",
      passed: minDaysMet,
      detail: `${ev.daysTraded} / ${ev.minDays} required days`,
    },
    {
      id: "breaches",
      label: "0 open risk breaches",
      passed: openBreachesCount === 0,
      detail: openBreachesCount === 0 ? "Clean breach ledger" : `${openBreachesCount} open breach(es) unresolved`,
    },
  ];
  const failedChecks = preflightItems.filter((i) => !i.passed).length;

  return (
    <div className="flex flex-wrap items-center gap-1">
      <AlertDialog
        open={approveOpen}
        onOpenChange={(open) => {
          setApproveOpen(open);
          if (!open) setChecklistAck(false);
        }}
      >
        <AlertDialogTrigger asChild>
          <Button
            size="sm"
            disabled={!canDecide}
            title={canDecide ? "Run pre-flight promotion checklist & approve" : formatPermissionRequirement("challenge.update")}
          >
            Approve
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Pre-Flight Promotion Checklist</AlertDialogTitle>
            <AlertDialogDescription>
              Verify promotion gates for {ev.traderName} ({ev.accountLogin} · {ev.challengeName} {ev.phase}).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 text-xs">
            {preflightItems.map((item) => (
              <div
                key={item.id}
                className={cn(
                  "flex items-start justify-between gap-2 rounded-md border p-2.5",
                  item.passed
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : "border-amber-500/40 bg-amber-500/10",
                )}
              >
                <div>
                  <p className="font-medium text-foreground">{item.label}</p>
                  <p className="text-[11px] text-muted-foreground">{item.detail}</p>
                </div>
                {item.passed ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                )}
              </div>
            ))}
            <label className="flex items-start gap-2 rounded-md border bg-muted/30 p-2.5 text-xs font-medium">
              <Checkbox
                checked={checklistAck}
                onCheckedChange={(v) => setChecklistAck(v === true)}
                className="mt-0.5"
              />
              <span>
                {failedChecks === 0
                  ? "I confirm all 5 pre-flight checks passed and authorize phase promotion."
                  : `I have reviewed the ${failedChecks} warning(s) above and authorize promotion with operator sign-off.`}
              </span>
            </label>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!checklistAck || !canDecide}
              onClick={() => {
                decideEvaluation(
                  ev.id,
                  "approved",
                  failedChecks === 0
                    ? "Pre-flight promotion checklist verified (5/5 passed)."
                    : `Approved with ${failedChecks} pre-flight warning(s) acknowledged by ${user?.name ?? "operator"}.`,
                );
                toast({
                  title: "Evaluation approved",
                  description: `${ev.traderName} — ${ev.challengeName} ${ev.phase} promoted.`,
                });
                setChecklistAck(false);
              }}
            >
              Confirm Promotion
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* §24 Destructive Actions — reject notifies the trader and blocks
          funding; reason is captured for the audit trail. */}
      <AlertDialog
        open={rejectOpen}
        onOpenChange={(open) => {
          setRejectOpen(open);
          if (!open) setRejectReason("");
        }}
      >
        <AlertDialogTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            disabled={!canDecide}
            title={canDecide ? undefined : formatPermissionRequirement("challenge.update")}
            className="text-rose-600 hover:text-rose-700"
          >
            Reject
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reject this evaluation?</AlertDialogTitle>
            <AlertDialogDescription>
              You are about to reject {ev.traderName}&#39;s {ev.challengeName} ({ev.phase})
              evaluation on account {ev.accountLogin}.
            </AlertDialogDescription>
            <div className="rounded-md border border-rose-500/20 bg-rose-50 p-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-400">
              <span className="font-medium">Consequence:</span> The trader will be notified and
              the account will not advance to funding. They can request a re-review. This action
              is logged in the audit trail.
            </div>
          </AlertDialogHeader>
          <div className="space-y-1.5 text-start">
            <Label htmlFor={`reject-reason-${ev.id}`} className="text-xs text-muted-foreground">
              Reason (required)
            </Label>
            <Textarea
              id={`reject-reason-${ev.id}`}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Consistency rule breached — 78% of profit from one position."
              className="min-h-[72px]"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!rejectReason.trim()}
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={() => {
                decideEvaluation(ev.id, "rejected", rejectReason);
                toast({
                  title: "Evaluation rejected",
                  description: `${ev.traderName}'s evaluation was rejected.`,
                  variant: "destructive",
                });
                setRejectReason("");
              }}
            >
              Reject
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Manual override — force pass / force fail with reason (audit-logged) */}
      <AlertDialog
        open={overrideOpen}
        onOpenChange={(open) => {
          setOverrideOpen(open);
          if (!open) {
            setOverrideReason("");
            setOverrideOutcome("pass");
          }
        }}
      >
        <AlertDialogTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            disabled={!canDecide}
            title={canDecide ? undefined : formatPermissionRequirement("challenge.update")}
          >
            <Scale className="me-1 h-3 w-3" /> Override
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Manually override evaluation?</AlertDialogTitle>
            <AlertDialogDescription>
              Bypass the automated rules for {ev.traderName}&#39;s {ev.challengeName} (
              {ev.phase}) evaluation. Use only when the numbers do not tell the full story.
            </AlertDialogDescription>
            <div className="rounded-md border border-amber-500/30 bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              <span className="font-medium">Consequence:</span> The override direction (force
              pass / force fail) and your reason are permanently recorded in the audit trail.
            </div>
          </AlertDialogHeader>
          <div className="space-y-3 text-start">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Outcome</Label>
              <RadioGroup
                value={overrideOutcome}
                onValueChange={(v) => setOverrideOutcome(v as "pass" | "fail")}
                className="flex gap-4"
              >
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="pass" id={`ov-pass-${ev.id}`} />
                  <Label htmlFor={`ov-pass-${ev.id}`} className="text-sm cursor-pointer">
                    Force pass
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="fail" id={`ov-fail-${ev.id}`} />
                  <Label htmlFor={`ov-fail-${ev.id}`} className="text-sm cursor-pointer">
                    Force fail
                  </Label>
                </div>
              </RadioGroup>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`ov-reason-${ev.id}`} className="text-xs text-muted-foreground">
                Reason (required)
              </Label>
              <Textarea
                id={`ov-reason-${ev.id}`}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Drawdown spike caused by broker price gap — reviewed tick data."
                className="min-h-[72px]"
              />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!overrideReason.trim()}
              onClick={() => {
                decideEvaluation(ev.id, "overridden", overrideReason, overrideOutcome);
                toast({
                  title: `Evaluation overridden — force ${overrideOutcome}`,
                  description: `${ev.traderName}'s evaluation was manually overridden (audit logged).`,
                });
                setOverrideReason("");
                setOverrideOutcome("pass");
              }}
            >
              <Scale className="me-1 h-3 w-3" /> Override
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function EvaluationQueuePage() {
  useEvaluationVersion(); // table + KPIs react to decisions
  const { openPanel } = useDetailOverlay();
  const { user } = usePlatform();
  const [tab, setTab] = useState<Evaluation["status"] | "all">("pending");

  const evaluations = getEvaluations();

  // SF-13: bulk decision path — selection via the DataTable API, gated by
  // challenge.update (the existing ID for mutating challenge state; the
  // per-row buttons already inherit queue access via evaluation.read).
  const canDecide = hasPermission(user, "challenge.update");
  const [selected, setSelected] = useState<string[]>([]);
  const [claimedBy, setClaimedBy] = useState<Record<string, string>>({});
  const [bulkRejectOpen, setBulkRejectOpen] = useState(false);
  const [bulkRejectReason, setBulkRejectReason] = useState("");
  const operatorName = user?.name ?? "Operator";

  const toggleClaim = (evalId: string) => {
    setClaimedBy((prev) => {
      const next = { ...prev };
      if (next[evalId] === operatorName) {
        delete next[evalId];
        toast({ title: "Evaluation released", description: `${evalId} returned to the shared desk queue.` });
      } else {
        next[evalId] = operatorName;
        toast({ title: "Evaluation claimed", description: `${evalId} assigned to ${operatorName}.` });
      }
      return next;
    });
  };
  const actionable = selected
    .map((id) => evaluations.find((e) => e.id === id))
    .filter((e): e is Evaluation => !!e && e.status === "pending");

  const runBulkApprove = () => {
    actionable.forEach((e) => decideEvaluation(e.id, "approved"));
    toast({
      title: `${actionable.length} evaluation(s) approved`,
      description: "Traders notified. Decisions recorded in the audit trail.",
    });
    setSelected([]);
  };

  const runBulkReject = () => {
    if (!bulkRejectReason.trim()) return;
    actionable.forEach((e) => decideEvaluation(e.id, "rejected", bulkRejectReason.trim()));
    toast({
      title: `${actionable.length} evaluation(s) rejected`,
      description: "Traders notified and may request a re-review.",
      variant: "destructive",
    });
    setBulkRejectOpen(false);
    setBulkRejectReason("");
    setSelected([]);
  };

  const counts = {
    pending: evaluations.filter((e) => e.status === "pending").length,
    approved: evaluations.filter((e) => e.status === "approved").length,
    rejected: evaluations.filter((e) => e.status === "rejected").length,
    overridden: evaluations.filter((e) => e.status === "overridden").length,
  };
  const rows = tab === "all" ? evaluations : evaluations.filter((e) => e.status === tab);

  const columns: Column<Evaluation>[] = [
    {
      key: "trader",
      header: "Trader",
      cell: (ev) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{ev.traderName}</p>
          <p className="truncate text-xs text-muted-foreground">{ev.traderEmail}</p>
        </div>
      ),
      sortValue: (ev) => ev.traderName,
    },
    {
      key: "account",
      header: "Account",
      cell: (ev) => <span className="font-mono text-xs">{ev.accountLogin}</span>,
      sortValue: (ev) => ev.accountLogin,
    },
    {
      key: "challenge",
      header: "Challenge",
      cell: (ev) => (
        <div className="min-w-0">
          <p className="truncate text-sm">{ev.challengeName}</p>
          <p className="text-xs text-muted-foreground">{ev.phase}</p>
        </div>
      ),
      sortValue: (ev) => ev.challengeName,
    },
    {
      key: "progress",
      header: "Profit vs Target",
      cell: (ev) => {
        const pct = computeEvaluationProgressPct(ev.profitPct, ev.targetPct);
        const met = ev.targetPct > 0 ? ev.profitPct >= ev.targetPct : ev.profitPct > 0;
        return (
          <div className="min-w-[96px]">
            <span className={cn("text-xs font-semibold", met ? "text-emerald-600" : "text-muted-foreground")}>
              {ev.profitPct}% / {ev.targetPct}%
            </span>
            <div className="mt-1 h-1.5 w-full rounded-full bg-muted">
              <div
                className={cn("h-1.5 rounded-full", met ? "bg-emerald-500" : "bg-sky-500")}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      },
      sortValue: (ev) => ev.profitPct,
    },
    {
      key: "days",
      header: "Days",
      cell: (ev) => (
        <span className="text-xs tabular-nums">
          {ev.daysTraded}/{ev.minDays} min
        </span>
      ),
      sortValue: (ev) => ev.daysTraded,
    },
    {
      key: "drawdown",
      header: "Drawdown Used",
      cell: (ev) => <span className="text-xs tabular-nums">{ev.drawdownUsedPct}%</span>,
      sortValue: (ev) => ev.drawdownUsedPct,
      numeric: true,
    },
    {
      key: "requested",
      header: "Requested / SLA",
      cell: (ev) => {
        const sla = getEvaluationSlaBadge(ev.requestedAt);
        return (
          <div className="space-y-1">
            <span className="block text-xs text-muted-foreground">
              {new Date(ev.requestedAt).toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
            {ev.status === "pending" ? (
              <span className={cn("block text-[11px] font-medium tabular-nums", sla.toneClass)}>
                {sla.label}
              </span>
            ) : null}
          </div>
        );
      },
      sortValue: (ev) => ev.requestedAt,
    },
    {
      key: "reviewer",
      header: "Reviewer",
      cell: (ev) => {
        const owner = claimedBy[ev.id];
        return (
          <div onClick={(e) => e.stopPropagation()}>
            {ev.status === "pending" ? (
              <Button
                size="sm"
                variant={owner ? "secondary" : "outline"}
                className="h-7 gap-1 px-2 text-[11px] whitespace-nowrap"
                disabled={!canDecide}
                title={canDecide ? undefined : formatPermissionRequirement("challenge.update")}
                onClick={() => toggleClaim(ev.id)}
              >
                <UserCheck className="h-3 w-3" />
                {owner ? owner.split(" ")[0] : "Claim"}
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">{owner ?? "Reviewed"}</span>
            )}
          </div>
        );
      },
      sortValue: (ev) => claimedBy[ev.id] ?? "",
    },
    {
      key: "status",
      header: "Status",
      cell: (ev) => (
        <StatusBadge tone={statusTone[ev.status]}>{statusLabel[ev.status]}</StatusBadge>
      ),
      sortValue: (ev) => ev.status,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (ev) => (
        // stopPropagation on the whole cell so decision buttons and the
        // row menu never bubble into the row's overlay open.
        <div className="flex items-start gap-1" onClick={(e) => e.stopPropagation()}>
          <div className="min-w-0 flex-1">
            {ev.status === "pending" ? (
              <EvaluationRowActions ev={ev} />
            ) : (
              <div className="max-w-[220px]">
                {ev.reason ? (
                  <p className="truncate text-xs text-muted-foreground" title={ev.reason}>
                    {ev.overrideOutcome ? `Force ${ev.overrideOutcome}: ` : ""}
                    {ev.reason}
                  </p>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
                {ev.decidedAt ? (
                  <p className="text-[11px] text-muted-foreground/70">
                    {new Date(ev.decidedAt).toLocaleString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                ) : null}
              </div>
            )}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 shrink-0 p-0"
                aria-label={`Actions for ${ev.traderName}'s evaluation`}
              >
                <MoreVertical className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Evaluation actions</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => openPanel("evaluation-detail", { id: ev.id })}>
                <Eye className="h-3.5 w-3.5" /> View details
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => openViewInNewTab("evaluation-detail", { id: ev.id })}
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open in new tab
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  const handleExport = () => {
    exportToCsv(
      rows,
      [
        { key: "id", header: "ID", value: (e) => e.id },
        { key: "traderName", header: "Trader", value: (e) => e.traderName },
        { key: "traderEmail", header: "Email", value: (e) => e.traderEmail },
        { key: "accountLogin", header: "Account", value: (e) => e.accountLogin },
        { key: "challengeName", header: "Challenge", value: (e) => e.challengeName },
        { key: "phase", header: "Phase", value: (e) => e.phase },
        { key: "profitPct", header: "Profit %", value: (e) => e.profitPct },
        { key: "targetPct", header: "Target %", value: (e) => e.targetPct },
        { key: "status", header: "Status", value: (e) => e.status },
        { key: "reason", header: "Reason", value: (e) => e.reason ?? "" },
        { key: "requestedAt", header: "Requested", value: (e) => e.requestedAt },
      ],
      `evaluation-queue-${tab}-${Date.now()}.csv`,
    );
    recordAudit({
      action: "Exported evaluation queue CSV",
      entity: "evaluation",
      module: "trading",
      summary: `Exported ${rows.length} evaluation record(s) (tab=${tab})`,
      severity: "info",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Evaluation Queue"
        description="Challenge evaluations awaiting review — approve, reject, or override."
        icon={ClipboardCheck}
        actions={
          <Button size="sm" variant="outline" onClick={handleExport}>
            <Download className="me-1 h-3.5 w-3.5" /> Export
          </Button>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setTab("pending")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tab === "pending" && "ring-2 ring-amber-500/40",
            )}
          >
            <MetricCard label="Pending" value={counts.pending} icon={Clock} tone="warning" />
          </button>
          <button
            type="button"
            onClick={() => setTab("approved")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tab === "approved" && "ring-2 ring-emerald-500/40",
            )}
          >
            <MetricCard label="Approved" value={counts.approved} icon={CheckCircle2} tone="positive" />
          </button>
          <button
            type="button"
            onClick={() => setTab("rejected")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tab === "rejected" && "ring-2 ring-rose-500/40",
            )}
          >
            <MetricCard label="Rejected" value={counts.rejected} icon={XCircle} tone="negative" />
          </button>
          <button
            type="button"
            onClick={() => setTab("overridden")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tab === "overridden" && "ring-2 ring-sky-500/40",
            )}
          >
            <MetricCard label="Overridden" value={counts.overridden} icon={Scale} tone="info" />
          </button>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">Evaluation review queue</p>
            {!canDecide ? (
              <span className="text-xs text-muted-foreground">
                Read-only view — {formatPermissionRequirement("challenge.update").toLowerCase()} to approve, reject, or override.
              </span>
            ) : null}
          </div>
          <DataTable
            columns={columns}
            data={rows}
            rowKey={(ev) => ev.id}
            onRowClick={(ev) => openPanel("evaluation-detail", { id: ev.id })}
            selectable={canDecide}
            selectedIds={selected}
            onSelectionChange={setSelected}
            bulkToolbar={
              canDecide && actionable.length > 0 ? (
                <>
                  <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={runBulkApprove}>
                    <CheckCircle2 className="me-1 h-3 w-3" /> Approve selected ({actionable.length})
                  </Button>
                  <Button size="sm" variant="destructive" className="h-7 text-[11px]" onClick={() => setBulkRejectOpen(true)}>
                    <XCircle className="me-1 h-3 w-3" /> Reject selected
                  </Button>
                </>
              ) : null
            }
            searchableText={(ev) =>
              `${ev.traderName} ${ev.traderEmail} ${ev.accountLogin} ${ev.challengeName} ${ev.phase} ${ev.status}`
            }
            searchPlaceholder="Search evaluations…"
            emptyTitle={tab === "pending" ? "Queue is clear" : "No evaluations found"}
            emptyDescription={
              tab === "pending"
                ? "All submitted evaluations have been reviewed. New submissions appear here automatically."
                : "Adjust the filter or try a different search."
            }
            toolbar={
              <Tabs
                value={tab}
                onValueChange={(v) => setTab(v as Evaluation["status"] | "all")}
              >
                <TabsList>
                  <TabsTrigger value="pending">
                    Pending ({counts.pending})
                  </TabsTrigger>
                  <TabsTrigger value="approved">Approved ({counts.approved})</TabsTrigger>
                  <TabsTrigger value="rejected">Rejected ({counts.rejected})</TabsTrigger>
                  <TabsTrigger value="overridden">Overridden ({counts.overridden})</TabsTrigger>
                  <TabsTrigger value="all">All ({evaluations.length})</TabsTrigger>
                </TabsList>
              </Tabs>
            }
          />
        </div>

        <p className="text-xs text-muted-foreground">
          Decisions are recorded in the audit trail. Manual overrides require a reason and are
          flagged for compliance review.
        </p>
      </PageContent>

      {/* SF-13 bulk reject — reason required, same §24 friction as single reject */}
      <AlertDialog open={bulkRejectOpen} onOpenChange={setBulkRejectOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reject {actionable.length} evaluation(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              The traders will be notified and their accounts will not advance to funding. They
              can request a re-review. This action is logged in the audit trail.
            </AlertDialogDescription>
            <div className="rounded-md border border-rose-500/20 bg-rose-50 p-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-400">
              <span className="font-medium">Consequence:</span> {actionable.length} pending
              evaluation(s) move to Rejected status.
            </div>
          </AlertDialogHeader>
          <div className="space-y-1.5 text-start">
            <Label htmlFor="bulk-reject-reason" className="text-xs text-muted-foreground">
              Reason (required)
            </Label>
            <Textarea
              id="bulk-reject-reason"
              value={bulkRejectReason}
              onChange={(e) => setBulkRejectReason(e.target.value)}
              placeholder="e.g. Consistency rule breached across the batch."
              className="min-h-[72px]"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setBulkRejectReason("")}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!bulkRejectReason.trim()}
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={runBulkReject}
            >
              Reject {actionable.length} evaluation(s)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
