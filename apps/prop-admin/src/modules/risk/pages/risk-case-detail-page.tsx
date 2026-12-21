"use client";

/**
 * Risk Case Detail — investigation workspace for a single risk case.
 *
 * Extracted from the Risk Cases queue (master-detail right pane) into the
 * detail-overlay pattern: a queue row opens this screen as a sheet
 * (?panel=risk-case-detail&id=RC-…) while the same component renders
 * full-page from ?view=risk-case-detail&id=RC-… (new tab).
 *
 * Contains everything that used to live inline in the queue's right pane:
 * severity/status badges, reviewer assignment, trader link, signal +
 * evidence, resolution/dismissal record, internal notes, and the
 * Investigate / Escalate / Mark action required / Resolve / Dismiss
 * workflow actions with their dialogs (PRD §4.11 / §4.17).
 *
 * The case is resolved by `router.params.id` from the session
 * risk-case-store; useRiskCaseVersion() re-renders after every mutation.
 */

import { useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRiskRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/platform/status";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Eye,
  FileText,
  ShieldAlert,
  User,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { explainSignal } from "@/modules/risk/risk-explanations";
import { toast } from "@/hooks/use-toast";
import {
  addRiskCaseNote,
  assignRiskCase,
  dismissRiskCase,
  getRiskCases,
  resolveRiskCase,
  setRiskCaseStatus,
  useRiskCaseVersion,
  type RiskActionTaken,
  type RiskCase,
} from "@/modules/risk/risk-case-store";
import { sevTone, statusTone } from "@/modules/risk/pages/risk-cases-page";

const actionTakenLabel: Record<RiskActionTaken, string> = {
  warned: "Warned trader",
  account_closed: "Account closed",
  payout_blocked: "Payout blocked",
  none: "No action needed",
};

const REVIEWERS = ["Unassigned", "Sarah Chen", "Marcus Webb"];

/**
 * Resolution templates by breach/signal type (audit fix #5). Picking a
 * template prefills the resolution text and the action taken, so an
 * investigator writes a specific, consistent outcome instead of a
 * generic one-liner. Free editing stays available after prefill.
 */
type ResolutionTemplate = { label: string; text: string; action: RiskActionTaken };

const RESOLUTION_TEMPLATES: Record<string, ResolutionTemplate[]> = {
  "Drawdown anomaly": [
    {
      label: "Drawdown confirmed — within rules",
      text: "Reviewed the equity curve and trade log for the flagged window: the drawdown stayed within the program's max drawdown limit. No rule breach — case closed after verification.",
      action: "none",
    },
    {
      label: "Drawdown breach — trader warned",
      text: "Confirmed the daily loss limit was exceeded on the flagged date. Trader notified of the breach and reminded of the daily stop-loss rule. Account remains active with a payout hold until the next review.",
      action: "warned",
    },
    {
      label: "Drawdown breach — payout blocked",
      text: "Confirmed a max-drawdown breach during the payout window. Payout blocked for this cycle; trader informed and may re-request after the next clean trading period.",
      action: "payout_blocked",
    },
  ],
  "Trading pattern anomaly": [
    {
      label: "Pattern explained — legit strategy",
      text: "Trade timing and lot-size pattern matches the trader's declared strategy. No copy-trading or martingale indicators found. Case closed as explained behavior.",
      action: "none",
    },
    {
      label: "Pattern risky — warned",
      text: "Pattern indicates over-concentration in one symbol/session. Trader warned about concentration risk; monitoring for recurrence over the next 5 trading days.",
      action: "warned",
    },
  ],
  "Multiple account behavior": [
    {
      label: "Related accounts — no violation",
      text: "Multiple accounts share a device/IP but operate with different strategies. No hedging or mirror trading detected. Closest accounts flagged for monitoring only.",
      action: "none",
    },
    {
      label: "Mirror trading — account closed",
      text: "Confirmed mirror trading across accounts in breach of the one-account rule. Secondary account closed; trader notified with the evidence summary.",
      action: "account_closed",
    },
  ],
  "Suspicious payout pattern": [
    {
      label: "Payout pattern verified",
      text: "Payout requests match the trader's profit curve and payout schedule. Withdrawal method ownership verified. Release hold and continue processing.",
      action: "none",
    },
    {
      label: "Payout held — additional checks",
      text: "Payout pattern inconsistent with trading history. Hold extended pending source-of-funds documentation; trader requested via support ticket.",
      action: "payout_blocked",
    },
  ],
  "False positive — device cluster": [
    {
      label: "False positive confirmed",
      text: "Device cluster explained by shared office NAT / family household. Trader history clean across all checks. Case closed without action.",
      action: "none",
    },
  ],
};

const DEFAULT_TEMPLATES: ResolutionTemplate[] = [
  {
    label: "No violation found",
    text: "Investigation completed — evidence reviewed, no rule violation confirmed. Case closed.",
    action: "none",
  },
  {
    label: "Violation confirmed — warned",
    text: "Investigation confirmed a rule violation. Trader warned with the specific rule and dates. Monitoring continues.",
    action: "warned",
  },
];

/** Workflow progress strip — case lifecycle stages (audit fix #5). */
const WORKFLOW_STAGES = ["Open", "Investigating", "Resolved"] as const;

function workflowStageIndex(status: RiskCase["status"]): number {
  if (status === "resolved") return 2;
  if (status === "investigating" || status === "escalated" || status === "action-required") return 1;
  return 0;
}

export function RiskCaseDetailPage() {
  const { runtime, navigate, router, user, pushNotification } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const caps = getRiskRoleCapabilities(user);
  useRiskCaseVersion(); // re-render after every workflow action

  const id = router.params.id ?? "";
  const riskCase: RiskCase | null =
    getRiskCases(tid).find((c) => c.id === id) ?? null;

  const [note, setNote] = useState("");
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolution, setResolution] = useState("");
  const [actionTaken, setActionTaken] = useState<RiskActionTaken>("none");
  // Audit fix #5: evidence-review checklist gates Resolve; templates
  // prefill the resolution; notify-trader controls the outcome message.
  const [reviewedKeys, setReviewedKeys] = useState<Set<string>>(new Set());
  const [templateKey, setTemplateKey] = useState("");
  const [notifyTrader, setNotifyTrader] = useState(true);

  const reviewers =
    user?.name && !REVIEWERS.includes(user.name) ? [...REVIEWERS, user.name] : REVIEWERS;

  const close = () => navigate("risk-cases");

  if (!riskCase) {
    return (
      <Page>
        <PageContent>
          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 p-8 text-center">
            <ShieldAlert className="h-8 w-8 text-muted-foreground" />
            <p className="font-medium text-foreground">Risk case not found</p>
            <p className="text-sm text-muted-foreground">
              The case you&apos;re looking for no longer exists or belongs to another firm workspace.
            </p>
            <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={close}>
              <ArrowRight className="me-1 h-4 w-4 rotate-180" /> Back to Risk Cases
            </Button>
          </div>
        </PageContent>
      </Page>
    );
  }

  // Evidence-review checklist (audit fix #5) — every evidence line must
  // be marked reviewed before Resolve unlocks; keyed by case+index so
  // switching cases never leaks another case's checklist state.
  const evKey = (i: number) => `${riskCase.id}:${i}`;
  const toggleEvidence = (i: number) =>
    setReviewedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(evKey(i))) next.delete(evKey(i));
      else next.add(evKey(i));
      return next;
    });
  const reviewedCount = riskCase.evidence.filter((_, i) => reviewedKeys.has(evKey(i))).length;
  const allEvidenceReviewed =
    riskCase.evidence.length > 0 && reviewedCount === riskCase.evidence.length;
  const stageIdx = workflowStageIndex(riskCase.status);
  const templates = RESOLUTION_TEMPLATES[riskCase.signal] ?? DEFAULT_TEMPLATES;

  return (
    <Page>
      {/* Breadcrumb — Risk Cases > [case id] */}
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink
              asChild
              className="cursor-pointer text-muted-foreground"
            >
              <button type="button" onClick={close}>
                Risk Cases
              </button>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator>
            <ChevronRight className="h-3.5 w-3.5" />
          </BreadcrumbSeparator>
          <BreadcrumbItem>
            <BreadcrumbPage className="font-mono text-xs">{riskCase.id}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <PageContent>
        <Card
          className={cn(
            riskCase.severity === "critical" && "border-rose-500/40",
            riskCase.severity === "high" && "border-amber-500/40",
          )}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={sevTone(riskCase.severity)}>{riskCase.severity}</StatusBadge>
                <StatusBadge tone={statusTone(riskCase.status)}>{riskCase.status}</StatusBadge>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {riskCase.id}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold">{riskCase.signal}</p>
              <p className="text-xs tabular-nums text-muted-foreground">Opened {riskCase.opened}</p>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Workflow progress strip (audit fix #5) — always shows where
                the case sits in its lifecycle; escalated/action-required
                read as Investigating variants. */}
            <ol
              className="flex items-center gap-1"
              aria-label="Case workflow progress"
            >
              {WORKFLOW_STAGES.map((s, i) => {
                const done = i < stageIdx;
                const current = i === stageIdx;
                return (
                  <li key={s} className="flex flex-1 items-center gap-1">
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
                        done && "bg-emerald-600 text-white",
                        current && "bg-primary text-primary-foreground ring-2 ring-primary/30",
                        !done && !current && "bg-muted text-muted-foreground",
                      )}
                      aria-current={current ? "step" : undefined}
                    >
                      {done ? "✓" : i + 1}
                    </span>
                    <span
                      className={cn(
                        "text-[11px] font-medium whitespace-nowrap",
                        current ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {s}
                    </span>
                    {i < WORKFLOW_STAGES.length - 1 && (
                      <span className={cn("h-px flex-1", done ? "bg-emerald-600/40" : "bg-border")} />
                    )}
                  </li>
                );
              })}
              {/* Escalated / action-required variants show on the strip */}
              {riskCase.status === "escalated" && (
                <span className="ms-1 shrink-0 whitespace-nowrap text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  · Escalated
                </span>
              )}
              {riskCase.status === "action-required" && (
                <span className="ms-1 shrink-0 whitespace-nowrap text-[11px] font-medium text-rose-700 dark:text-rose-400">
                  · Action required
                </span>
              )}
              {riskCase.status === "dismissed" && (
                <span className="ms-1 shrink-0 whitespace-nowrap text-[11px] font-medium text-muted-foreground">
                  · Dismissed
                </span>
              )}
            </ol>

            {/* Reviewer assignment (PRD assigned_to) */}
            <div className="flex items-center gap-2">
              <p className="text-xs font-medium text-muted-foreground">Assigned to</p>
              {caps.canManageRiskCases ? (
                <Select
                  value={riskCase.assignedTo}
                  onValueChange={(v) => {
                    assignRiskCase(tid, riskCase.id, v);
                    toast({ title: "Reviewer assigned", description: `${v} assigned to ${riskCase.id}.` });
                  }}
                >
                  <SelectTrigger className="h-7 w-[160px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {reviewers.map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-xs font-medium text-foreground">{riskCase.assignedTo}</span>
              )}
            </div>

            {/* Trader */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Trader</p>
                {caps.canInspectTraders ? (
                  <button
                    type="button"
                    onClick={() => navigate("trader-detail", { id: riskCase.traderId })}
                    className="mt-0.5 flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    <User className="h-3 w-3" />{riskCase.traderName}
                  </button>
                ) : (
                  <p className="mt-0.5 font-medium text-foreground">{riskCase.traderName}</p>
                )}
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Accounts</p>
                <p className="mt-0.5 font-mono font-medium tabular-nums">
                  {riskCase.accountIds.length > 0 ? riskCase.accountIds.join(", ") : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Exposure</p>
                <p className="mt-0.5 font-medium tabular-nums">${riskCase.currentExposure.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Payout hold</p>
                {riskCase.payoutHold ? (
                  <p className="mt-0.5 font-medium tabular-nums text-amber-700 dark:text-amber-400">
                    ${riskCase.payoutHoldAmount.toLocaleString()} held
                  </p>
                ) : (
                  <p className="mt-0.5 text-muted-foreground">None</p>
                )}
              </div>
            </div>

            {/* Signal detail */}
            <div className="rounded-md border p-2.5">
              <p className="text-[11px] font-medium text-muted-foreground">Signal</p>
              <p className="mt-0.5 text-xs">{riskCase.signalDetail}</p>
            </div>

            {/* Why this fired — rule → trigger → impact → action
                (audit finding #5: breach explanation) */}
            <div className="rounded-md border border-primary/25 bg-primary/5 p-2.5">
              <p className="mb-1.5 text-[11px] font-semibold text-primary">
                Why this fired
              </p>
              <dl className="space-y-1.5 text-[11px] leading-relaxed">
                <div>
                  <dt className="font-semibold text-foreground">Rule violated</dt>
                  <dd className="text-muted-foreground">{explainSignal(riskCase.signal).rule}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-foreground">What triggered it</dt>
                  <dd className="text-muted-foreground">
                    {explainSignal(riskCase.signal).trigger || riskCase.signalDetail}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-foreground">Account impact</dt>
                  <dd className="text-muted-foreground">{explainSignal(riskCase.signal).implication}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-foreground">Recommended action</dt>
                  <dd className="text-muted-foreground">{explainSignal(riskCase.signal).action}</dd>
                </div>
              </dl>
            </div>

            {/* Evidence — review checklist gates Resolve (audit fix #5) */}
            <div>
              <p className="mb-1 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <FileText className="h-3 w-3" />Evidence
                {riskCase.status !== "resolved" && riskCase.status !== "dismissed" && (
                  <span className="ms-auto font-mono tabular-nums">
                    {reviewedCount}/{riskCase.evidence.length} reviewed
                  </span>
                )}
              </p>
              <ul className="space-y-0.5">
                {riskCase.evidence.map((e, i) => {
                  const done = reviewedKeys.has(evKey(i));
                  const closed = riskCase.status === "resolved" || riskCase.status === "dismissed";
                  const readOnlyEvidence = closed || !caps.canManageRiskCases;
                  return (
                    <li key={i}>
                      <label
                        className={cn(
                          "flex items-start gap-1.5 rounded px-1 py-0.5 text-[11px] text-muted-foreground",
                          !readOnlyEvidence && "cursor-pointer hover:bg-muted/40",
                        )}
                      >
                        <Checkbox
                          checked={done || closed}
                          disabled={readOnlyEvidence}
                          onCheckedChange={() => toggleEvidence(i)}
                          className="mt-0.5"
                          aria-label={`Mark reviewed: ${e}`}
                        />
                        <span className={cn(done && !closed && "line-through opacity-60")}>{e}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Resolution (visible once resolved — PRD resolution + action taken) */}
            {riskCase.status === "resolved" && riskCase.resolution ? (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-50/50 p-2.5 dark:bg-emerald-950/20">
                <p className="text-[11px] font-medium text-muted-foreground">Resolution</p>
                <p className="mt-0.5 text-xs">{riskCase.resolution}</p>
                {riskCase.actionTaken ? (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Action taken: {actionTakenLabel[riskCase.actionTaken]}
                  </p>
                ) : null}
              </div>
            ) : riskCase.status === "dismissed" ? (
              <div className="rounded-md border p-2.5">
                <p className="text-[11px] font-medium text-muted-foreground">Dismissed</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Closed without further action.</p>
              </div>
            ) : null}

            {/* Notes */}
            {riskCase.notes.length > 0 && (
              <div>
                <p className="mb-1 text-[11px] font-medium text-muted-foreground">Internal notes</p>
                <div className="space-y-1">
                  {riskCase.notes.map((n, i) => (
                    <div key={i} className="rounded-md border bg-muted/30 p-2 text-[11px]">{n}</div>
                  ))}
                </div>
              </div>
            )}

            {/* Add note */}
            {caps.canManageRiskCases ? (
              <div>
                <Textarea placeholder="Add internal note…" value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="text-xs" />
                <Button size="sm" variant="outline" className="mt-1.5 whitespace-nowrap" disabled={!note.trim()} onClick={() => {
                  addRiskCaseNote(tid, riskCase.id, note);
                  toast({ title: "Note added", description: `Note on ${riskCase.id} logged.` });
                  setNote("");
                }}>Add note</Button>
              </div>
            ) : null}

            {/* Actions */}
            <div className="flex flex-wrap gap-2 border-t pt-2.5">
              {!caps.canManageRiskCases ? (
                <p className="text-xs text-muted-foreground">
                  Read-only case view — Risk Manager or Firm Admin access is required to assign, escalate, resolve, or dismiss cases.
                </p>
              ) : riskCase.status !== "resolved" && riskCase.status !== "dismissed" ? (
                <>
                  {riskCase.status !== "investigating" && (
                    <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={() => {
                      setRiskCaseStatus(tid, riskCase.id, "investigating");
                      if (riskCase.assignedTo === "Unassigned" && user?.name) {
                        assignRiskCase(tid, riskCase.id, user.name);
                      }
                      toast({ title: "Investigation started", description: `${riskCase.id} is now under investigation.` });
                    }}>
                      <Eye className="me-1 h-3 w-3" /> Investigate
                    </Button>
                  )}
                  {riskCase.status !== "escalated" && (
                    <Button size="sm" variant="outline" className="whitespace-nowrap text-amber-700 dark:text-amber-400" onClick={() => {
                      setRiskCaseStatus(tid, riskCase.id, "escalated");
                      toast({ title: "Case escalated", description: `${riskCase.id} escalated to senior risk review.` });
                    }}>
                      <AlertTriangle className="me-1 h-3 w-3" /> Escalate
                    </Button>
                  )}
                  {riskCase.status !== "action-required" && (
                    <Button size="sm" variant="outline" className="whitespace-nowrap text-rose-700 dark:text-rose-400" onClick={() => {
                      setRiskCaseStatus(tid, riskCase.id, "action-required");
                      toast({ title: "Action required", description: `${riskCase.id} marked as action required.` });
                    }}>
                      <AlertTriangle className="me-1 h-3 w-3" /> Mark action required
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="whitespace-nowrap text-emerald-700 dark:text-emerald-400"
                    disabled={!allEvidenceReviewed}
                    title={allEvidenceReviewed ? undefined : `Review all ${riskCase.evidence.length} evidence items first`}
                    onClick={() => setResolveOpen(true)}
                  >
                    <CheckCircle2 className="me-1 h-3 w-3" /> Resolve
                  </Button>
                  {!allEvidenceReviewed && (
                    <span className="self-center text-[11px] tabular-nums text-muted-foreground">
                      Review evidence ({reviewedCount}/{riskCase.evidence.length}) to resolve
                    </span>
                  )}
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" variant="ghost" className="whitespace-nowrap text-muted-foreground">
                        <XCircle className="me-1 h-3 w-3" /> Dismiss
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Dismiss {riskCase.id}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Close “{riskCase.signal}” for {riskCase.traderName} without further action.
                          The case stays visible under the Dismissed filter and the closure is logged.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => {
                          dismissRiskCase(tid, riskCase.id);
                          toast({ title: "Case dismissed", description: `${riskCase.id} closed without action.` });
                        }}>
                          Dismiss case
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Resolve dialog — template prefill + resolution + action taken
            + notify-trader (audit fix #5, PRD §4.5) */}
        <AlertDialog
          open={resolveOpen}
          onOpenChange={(o) => {
            setResolveOpen(o);
            if (!o) {
              setResolution("");
              setActionTaken("none");
              setTemplateKey("");
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Resolve {riskCase.id}?</AlertDialogTitle>
              <AlertDialogDescription>
                Record the outcome of this investigation. Resolution text and action taken are
                stored on the case for the audit trail.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-3 text-start">
              {/* Breach-type template — prefills text + action taken */}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Template for “{riskCase.signal}”
                </Label>
                <Select
                  value={templateKey}
                  onValueChange={(v) => {
                    setTemplateKey(v);
                    const t = templates.find((x) => x.label === v);
                    if (t) {
                      setResolution(t.text);
                      setActionTaken(t.action);
                    }
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="Resolution template">
                    <SelectValue placeholder="Start from a template (optional)…" />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((t) => (
                      <SelectItem key={t.label} value={t.label}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="case-resolution" className="text-xs text-muted-foreground">
                  Resolution (required)
                </Label>
                <Textarea
                  id="case-resolution"
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  placeholder="What did the investigation conclude?"
                  className="min-h-[72px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Action taken</Label>
                <Select value={actionTaken} onValueChange={(v) => setActionTaken(v as RiskActionTaken)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No action needed</SelectItem>
                    <SelectItem value="warned">Warned trader</SelectItem>
                    <SelectItem value="account_closed">Account closed</SelectItem>
                    <SelectItem value="payout_blocked">Payout blocked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {/* Notify-trader — the outcome reaches the trader's inbox */}
              <label
                htmlFor="case-notify-trader"
                className="flex items-start gap-2 rounded-md border bg-muted/40 p-2 text-xs"
              >
                <Checkbox
                  id="case-notify-trader"
                  checked={notifyTrader}
                  onCheckedChange={(v) => setNotifyTrader(v === true)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium">Notify {riskCase.traderName}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    Sends the outcome ({actionTakenLabel[actionTaken].toLowerCase()}) and
                    resolution summary to the trader.
                  </span>
                </span>
              </label>
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={!resolution.trim()}
                onClick={() => {
                  resolveRiskCase(tid, riskCase.id, resolution.trim(), actionTaken);
                  if (notifyTrader) {
                    pushNotification({
                      title: `Risk case ${riskCase.id} resolved`,
                      message: `${actionTakenLabel[actionTaken]} — ${resolution.trim()}`,
                      severity: "info",
                      module: "risk",
                    });
                  }
                  toast({
                    title: "Case resolved",
                    description: `${riskCase.id} resolved — ${actionTakenLabel[actionTaken]}${notifyTrader ? "" : " (trader not notified)"}.`,
                  });
                }}
              >
                Resolve case
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
