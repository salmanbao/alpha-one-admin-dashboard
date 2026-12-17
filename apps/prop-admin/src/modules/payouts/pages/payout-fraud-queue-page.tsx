"use client";

/**
 * Payout Fraud & Abuse Queue — R9 W2 UC-O5.
 *
 * Signals computed at payout intake land here as flags with their
 * evidence lines expanded per row:
 *
 *   • method-reuse   — same withdrawal detail (fingerprint) across
 *                      multiple trading accounts
 *   • rapid-cycle    — purchase → payout request within 7 days on the
 *                      same program label
 *   • round-amount   — amount structuring just under a round threshold
 *
 * Verdicts (clear / block / escalate) persist under
 * `pfaas:demo:payout-fraud` (R10), `recordAudit`, and emit
 * `payout.fraud-cleared/blocked/escalated` — the trader sees the
 * receipt in their inbox. A `blocked` flag removes the Approve action
 * from every payout queue surface until cleared (chokepoint in
 * `applyPayoutDecision`, mirroring the AML hold). Declared in the
 * payouts manifest + registered in view-router (R9).
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import { ShieldAlert } from "lucide-react";
import {
  getFraudConsortiumVersion,
  matchFraudConsortiumIdentifier,
  readFraudConsortium,
  subscribeFraudConsortium,
  type FraudConsortiumSignal,
} from "@pfaas/platform-core";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { usePlatform, useRouter } from "@/lib/platform/platform-context";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import {
  setPayoutFraudVerdict,
  usePayoutFraudFlags,
  type FraudFlag,
  type FraudFlagStatus,
  type FraudSignal,
  type FraudVerdict,
} from "@/lib/payout-fraud-store";
import { formatCurrency } from "@/components/platform/status";

const SIGNAL_WEIGHT: Record<FraudSignal, { weight: number; description: string }> = {
  "method-reuse": {
    weight: 45,
    description: "Withdrawal wallet/bank fingerprint detected on multiple trading accounts.",
  },
  "rapid-cycle": {
    weight: 35,
    description: "Evaluation purchase to funded payout request completed inside 7 days.",
  },
  "round-amount": {
    weight: 25,
    description: "Withdrawal structured just beneath round compliance review threshold.",
  },
};

function computeFraudScore(signals: FraudSignal[]): number {
  const sum = signals.reduce((s, sig) => s + (SIGNAL_WEIGHT[sig]?.weight ?? 20), 0);
  return Math.min(100, Math.max(15, sum));
}

function deriveForensics(f: FraudFlag) {
  const hash = f.reference.split("").reduce((acc, c) => ((acc * 31 + c.charCodeAt(0)) >>> 0), 23);
  const ip = `${185 + (hash % 30)}.${42 + ((hash >> 3) % 180)}.${11 + ((hash >> 6) % 210)}.${8 + (hash % 230)}`;
  const deviceFp = `dev_${hash.toString(16).padStart(8, "0")}`;
  const methodFp = `pm_${((hash * 7) >>> 0).toString(16).slice(0, 8)}`;
  const vpnRisk = f.signals.includes("method-reuse") ? "Datacenter / Residential Proxy Overlap" : "Residential ISP (ASN verified)";
  const linkedAccounts = f.signals.includes("method-reuse") ? 2 + (hash % 3) : 1;
  return { ip, deviceFp, methodFp, vpnRisk, linkedAccounts };
}

const STATUS_BADGE: Record<FraudFlagStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  open: { label: "Open", variant: "destructive" },
  blocked: { label: "Blocked", variant: "destructive" },
  escalated: { label: "Escalated", variant: "secondary" },
  cleared: { label: "Cleared", variant: "default" },
};

const SIGNAL_LABEL: Record<FraudSignal, string> = {
  "method-reuse": "Method reuse",
  "rapid-cycle": "Rapid cycle",
  "round-amount": "Round threshold",
};

function fmt(v: string): string {
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : new Date(t).toLocaleString();
}

export function PayoutFraudQueuePage() {
  // ?view= shell — cross-view links use navigate() (no physical routes).
  const { runtime } = usePlatform();
  const { navigate } = useRouter();
  const { openPanel } = useDetailOverlay();
  const flags = usePayoutFraudFlags();
  const tid = runtime.tenant?.id ?? "platform";

  const consortiumVersion = useSyncExternalStore(
    subscribeFraudConsortium,
    getFraudConsortiumVersion,
    () => 0,
  );
  const consortiumState = useMemo(() => {
    void consortiumVersion;
    return readFraudConsortium();
  }, [consortiumVersion]);
  const [consortiumQuery, setConsortiumQuery] = useState("");
  const consortiumHit = useMemo(
    () =>
      consortiumQuery.trim()
        ? matchFraudConsortiumIdentifier(consortiumQuery, consortiumState)
        : null,
    [consortiumQuery, consortiumState],
  );

  const traderEmailById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of getTenantTraders(tid)) {
      map.set(t.id, t.email);
    }
    return map;
  }, [tid]);

  const matchFlagConsortium = (
    flag: FraudFlag,
    forensics: ReturnType<typeof deriveForensics>,
  ): FraudConsortiumSignal | null => {
    const candidates = [
      traderEmailById.get(flag.traderId),
      flag.traderName,
      flag.reference,
      forensics.methodFp,
      forensics.deviceFp,
    ];
    for (const candidate of candidates) {
      if (!candidate) continue;
      const hit = matchFraudConsortiumIdentifier(candidate, consortiumState);
      if (hit) return hit;
    }
    return null;
  };

  const [filter, setFilter] = useState<"all" | "open" | "decided">("all");
  const [deciding, setDeciding] = useState<{ flag: FraudFlag; verdict: FraudVerdict } | null>(null);
  const [reason, setReason] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const rows = flags.filter((f) =>
    filter === "all" ? true : filter === "open" ? f.status === "open" : f.status !== "open",
  );
  const openCount = flags.filter((f) => f.status === "open").length;
  const blockedCount = flags.filter((f) => f.status === "blocked").length;
  const consortiumMatchesCount = flags.filter((f) =>
    Boolean(matchFlagConsortium(f, deriveForensics(f))),
  ).length;

  function confirmVerdict(): void {
    if (!deciding) return;
    // Blocking money must state why — the reason goes to the audit row,
    // the lifecycle payload and the trader's inbox receipt.
    if (deciding.verdict !== "cleared" && reason.trim().length < 5) {
      toast({ title: "Reason required", description: "A block/escalation must state why — the trader sees this reason.", variant: "destructive" });
      return;
    }
    const done = setPayoutFraudVerdict(deciding.flag.reference, deciding.verdict, reason);
    if (done) {
      toast({
        title:
          deciding.verdict === "cleared"
            ? "Flag cleared"
            : deciding.verdict === "blocked"
              ? "Payout blocked"
              : "Flag escalated",
        description:
          deciding.verdict === "cleared"
            ? `${done.reference} is approvable again — trader notified (Demo).`
            : `${done.reference} cannot move money until cleared — trader notified (Demo).`,
      });
    }
    setDeciding(null);
    setReason("");
  }

  function openVerdict(f: FraudFlag, verdict: FraudVerdict): void {
    setReason("");
    setDeciding({ flag: f, verdict });
  }

  return (
    <Page>
      <PageHeader
        title="Payout Fraud Queue"
        description="Payout-abuse signals from intake with their evidence — method reuse, rapid cycles, threshold structuring (UC-O5). (Demo)"
      />
      <PageContent className="space-y-4">
        {/* Cross-Tenant Fraud Consortium Instant Screening Strip */}
        <div className="rounded-lg border border-border bg-card p-3.5 text-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <div className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                  <span>
                    PFaaS Fraud Consortium Screening ({consortiumState.signals.length} Salted Hashes)
                  </span>
                  {consortiumMatchesCount > 0 ? (
                    <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">
                      {consortiumMatchesCount} queue match{consortiumMatchesCount === 1 ? "" : "es"}
                    </Badge>
                  ) : null}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Payout flags are automatically checked against opt-in cross-firm chargeback, wallet cluster, and KYC forgery hashes.
                </p>
              </div>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-80">
              <Input
                value={consortiumQuery}
                onChange={(e) => setConsortiumQuery(e.target.value)}
                placeholder="Screen email, TRC-20 wallet, or doc ID..."
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>
          {consortiumQuery.trim() ? (
            <div
              className={`mt-2.5 rounded-md border px-3 py-2 text-[11px] ${
                consortiumHit
                  ? "border-destructive/50 bg-destructive/10 text-destructive"
                  : "border-emerald-500/35 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400"
              }`}
            >
              {consortiumHit ? (
                <span>
                  <strong>HIGH-RISK CONSORTIUM MATCH ({consortiumHit.id}):</strong>{" "}
                  {consortiumHit.category.replace(/_/g, " ")} reported by{" "}
                  {consortiumHit.reportedByTenantLabel} ({consortiumHit.confirmedIncidents} incidents) —{" "}
                  {consortiumHit.notes}
                </span>
              ) : (
                <span>No salted hash match found in PFaaS Fraud Consortium registry.</span>
              )}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <MetricCard label="Total flags" value={String(flags.length)} />
          <MetricCard label="Open" value={String(openCount)} />
          <MetricCard label="Blocked" value={String(blockedCount)} />
          <MetricCard label="Cleared" value={String(flags.filter((f) => f.status === "cleared").length)} />
        </div>

        <div className="flex items-center gap-2">
          {(["all", "open", "decided"] as const).map((f) => (
            <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : f === "open" ? "Open" : "Decided"}
            </Button>
          ))}
          <button
            type="button"
            onClick={() => navigate("payouts-pending")}
            className="ml-auto text-sm font-medium text-primary hover:underline"
          >
            Pending payouts →
          </button>
        </div>

        {rows.length === 0 && (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            No fraud flags in this filter. Signals are computed when traders submit payout
            requests — method reuse across accounts, purchase-to-payout cycles under 7 days,
            and amounts structured just under round thresholds.
          </div>
        )}

        <div className="space-y-3">
          {rows.map((f) => {
            const isOpen = f.status === "open";
            const isBlocked = f.status === "blocked";
            const isEscalated = f.status === "escalated";
            const isOpenRow = expanded === f.id;
            const riskScore = computeFraudScore(f.signals);
            const forensics = deriveForensics(f);
            const consortiumMatch = matchFlagConsortium(f, forensics);
            return (
              <div key={f.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{f.reference}</span>
                    {f.signals.map((s) => (
                      <Badge key={s} variant="secondary">{SIGNAL_LABEL[s]}</Badge>
                    ))}
                    <Badge variant={STATUS_BADGE[f.status].variant}>{STATUS_BADGE[f.status].label}</Badge>
                    {consortiumMatch && (
                      <Badge
                        variant="destructive"
                        title={`${consortiumMatch.category.replace(/_/g, " ")} — reported by ${consortiumMatch.reportedByTenantLabel} (${consortiumMatch.confirmedIncidents} incidents)`}
                      >
                        Consortium Match ({consortiumMatch.id})
                      </Badge>
                    )}
                    {isBlocked && (
                      <Badge variant="destructive">Approve removed in queue</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{f.traderName}</span>
                    <span>{formatCurrency(f.amount, f.currency)}</span>
                    <span>flagged {fmt(f.openedAt)}</span>
                  </div>
                </div>

                {/* Evidence — one line per tripped signal (spec: flags
                    with evidence lines). */}
                <div className="mt-3 rounded-md bg-muted/40 p-3 text-sm">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Evidence
                  </div>
                  <ul className="space-y-1">
                    {f.evidence.map((line, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden>•</span>
                        <span>{line}</span>
                      </li>
                    ))}
                    {consortiumMatch ? (
                      <li className="flex items-start gap-2 text-destructive">
                        <span className="mt-0.5" aria-hidden>•</span>
                        <span>
                          <strong>PFaaS Fraud Consortium ({consortiumMatch.id}):</strong>{" "}
                          {consortiumMatch.category.replace(/_/g, " ")} reported by{" "}
                          {consortiumMatch.reportedByTenantLabel} ({consortiumMatch.confirmedIncidents} incidents) —{" "}
                          {consortiumMatch.notes}
                        </span>
                      </li>
                    ) : null}
                  </ul>
                  {f.verdictReason && (
                    <div className="mt-2 border-t pt-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Verdict reason
                      </span>
                      <div className="whitespace-pre-wrap">{f.verdictReason}</div>
                      {f.decidedAt && (
                        <div className="text-xs text-muted-foreground">decided {fmt(f.decidedAt)}</div>
                      )}
                    </div>
                  )}
                </div>

                {isOpenRow && (
                  <div className="mt-3 rounded-md border bg-card p-3 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold uppercase tracking-wide text-muted-foreground">
                        Forensic Signal &amp; Telemetry Breakdown
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          riskScore >= 70
                            ? "text-rose-600"
                            : riskScore >= 40
                              ? "text-amber-600"
                              : "text-emerald-600"
                        }`}
                      >
                        Composite Risk Score: {riskScore}/100
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${
                          riskScore >= 70
                            ? "bg-rose-500"
                            : riskScore >= 40
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                        }`}
                        style={{ width: `${riskScore}%` }}
                      />
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded border bg-muted/20 p-2">
                        <p className="text-[10px] uppercase text-muted-foreground">Session IP</p>
                        <p className="font-mono font-semibold">{forensics.ip}</p>
                        <p className="text-[10px] text-muted-foreground">{forensics.vpnRisk}</p>
                      </div>
                      <div className="rounded border bg-muted/20 p-2">
                        <p className="text-[10px] uppercase text-muted-foreground">Device Fingerprint</p>
                        <p className="font-mono font-semibold">{forensics.deviceFp}</p>
                        <p className="text-[10px] text-muted-foreground">
                          Linked accounts: {forensics.linkedAccounts}
                        </p>
                      </div>
                      <div className="rounded border bg-muted/20 p-2">
                        <p className="text-[10px] uppercase text-muted-foreground">Method Fingerprint</p>
                        <p className="font-mono font-semibold">{forensics.methodFp}</p>
                        <p className="text-[10px] text-muted-foreground">Account: {f.accountLogin || f.traderId}</p>
                      </div>
                      <div className="rounded border bg-muted/20 p-2">
                        <p className="text-[10px] uppercase text-muted-foreground">Flag / Request ID</p>
                        <p className="font-mono font-semibold truncate">{f.id}</p>
                        <p className="text-[10px] text-muted-foreground truncate">{f.payoutRequestId}</p>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                        Weighted Signal Contributions
                      </p>
                      <div className="grid gap-1.5 sm:grid-cols-3">
                        {f.signals.map((sig) => (
                          <div key={sig} className="rounded border bg-muted/20 p-2">
                            <div className="flex items-center justify-between font-medium">
                              <span>{SIGNAL_LABEL[sig]}</span>
                              <span className="font-mono text-rose-600">+{SIGNAL_WEIGHT[sig]?.weight ?? 20} pts</span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">
                              {SIGNAL_WEIGHT[sig]?.description}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => openPanel("payout-detail", { id: f.reference })}
                      >
                        Inspect Payout {f.reference}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() => navigate("trader-detail", { id: f.traderId })}
                      >
                        View Trader Profile →
                      </Button>
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setExpanded(isOpenRow ? null : f.id)}>
                    {isOpenRow ? "Hide detail" : "Show detail"}
                  </Button>
                  {isOpen && (
                    <>
                      <Button size="sm" variant="destructive" onClick={() => openVerdict(f, "blocked")}>
                        Block payout
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openVerdict(f, "cleared")}>
                        Clear
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => openVerdict(f, "escalated")}>
                        Escalate
                      </Button>
                    </>
                  )}
                  {isEscalated && (
                    <>
                      <Button size="sm" variant="destructive" onClick={() => openVerdict(f, "blocked")}>
                        Block payout
                      </Button>
                      <Button size="sm" variant="default" onClick={() => openVerdict(f, "cleared")}>
                        Clear escalated flag
                      </Button>
                    </>
                  )}
                  {isBlocked && (
                    <Button size="sm" onClick={() => openVerdict(f, "cleared")}>
                      Clear &amp; restore approval
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-muted-foreground">
          (Demo) Every verdict persists to the session store, is recorded in the audit log, and
          notifies the trader&apos;s inbox. A blocked payout cannot be approved on any payout
          surface — batch pre-flight and the automation gate count it as gated — until cleared
          here.
        </p>
      </PageContent>

      {/* Verdict confirm — states the blast radius before commit. */}
      <Dialog open={!!deciding} onOpenChange={(o) => { if (!o) setDeciding(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {deciding?.verdict === "cleared"
                ? "Clear fraud flag"
                : deciding?.verdict === "blocked"
                  ? "Block payout"
                  : "Escalate fraud flag"}{" "}
              — {deciding?.flag.reference}
            </DialogTitle>
            <DialogDescription>
              {deciding?.verdict === "cleared"
                ? "The payout returns to the normal approval flow; the trader receives a cleared receipt."
                : deciding?.verdict === "blocked"
                  ? "The Approve action disappears from every payout queue surface until you clear this flag; the trader receives a paused receipt with your reason."
                  : "The flag moves to senior review; the payout stays in the queue under review."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-md bg-muted/40 p-3 text-sm">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Signals
              </div>
              <ul className="space-y-1">
                {deciding?.flag.evidence.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
            <div>
              <label className="text-sm font-medium" htmlFor="fraud-verdict-reason">
                Reason{deciding?.verdict !== "cleared" ? " (required — shown to the trader)" : " (optional)"}
              </label>
              <Textarea
                id="fraud-verdict-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Same withdrawal detail across three accounts — ownership unverified."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeciding(null)}>Cancel</Button>
            <Button
              variant={deciding?.verdict === "blocked" ? "destructive" : "default"}
              onClick={confirmVerdict}
            >
              {deciding?.verdict === "cleared"
                ? "Confirm clear"
                : deciding?.verdict === "blocked"
                  ? "Confirm block"
                  : "Confirm escalate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
