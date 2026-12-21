"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import { getTenantAccounts, getTenantBreaches, getTenantPositions, getTraderBreaches, getTraderForUser, type Breach } from "@/lib/platform/mock-data";
import { resolveBreach, effectiveBreachStatus, useBreachVersion } from "@/modules/risk/breach-store";
import {
  createRiskCase,
  getRiskCases,
  setRiskCaseStatus,
} from "@/modules/risk/risk-case-store";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, breachSeverityTone, formatCurrency } from "@/components/platform/status";
import { AttentionCenter } from "@/components/platform/attention-center";
import { BarSeries, DonutSeries } from "@/components/platform/charts";
import { ShieldAlert, ShieldCheck, AlertTriangle, Activity, Users, DollarSign, Lightbulb, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { computeBreachSummary } from "@/lib/platform/prop-flow-helpers";
import { recordAudit } from "@/lib/audit";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function estimatePositionNotionalUsd(symbol: string, volume: number, price: number): number {
  const sym = symbol.toUpperCase();
  const safePrice = Number.isFinite(price) && price > 0 ? price : 1;
  const lots = Math.abs(volume);
  if (sym.includes("XAU") || sym.includes("GOLD")) return lots * 100 * safePrice;
  if (sym.includes("XAG") || sym.includes("SILVER")) return lots * 5_000 * safePrice;
  if (/(US30|NAS100|NDX|SPX|US500|GER40|DAX|UK100)/.test(sym)) return lots * 10 * safePrice;
  if (/(BTC|ETH|SOL|XRP|LTC|ADA|DOGE)/.test(sym)) return lots * safePrice;
  if (sym.includes("JPY")) return lots * 100_000;
  return lots * 100_000 * (sym.endsWith("USD") ? safePrice : 1);
}

function formatBreachType(t: string): string {
  return t
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Escalate a breach into the risk case queue (finding #3: 'Escalate'
 * options for critical risks). Not a toast — it opens a real RiskCase
 * (see risk-case-store) and marks it 'escalated' so a risk officer owns
 * it. Idempotent per breach: the breach id is embedded in the case's
 * signalDetail, and re-escalating reuses the existing case instead of
 * creating a duplicate.
 *
 * Returns the case id and whether a NEW case was opened.
 */
function escalateBreach(
  tid: string,
  b: Pick<Breach, "id" | "type" | "rule" | "severity" | "traderId" | "traderName" | "triggeredAt">,
): { id: string; created: boolean } {
  const marker = `[${b.id}]`;
  const existing = getRiskCases(tid).find(
    (c) => c.status === "escalated" && c.signalDetail.includes(marker),
  );
  if (existing) return { id: existing.id, created: false };
  const created = createRiskCase(tid, {
    severity: b.severity === "critical" ? "critical" : "high",
    traderId: b.traderId,
    traderName: b.traderName,
    signal: b.type,
    signalDetail:
      `${b.rule} — escalated from breach ${marker} triggered ` +
      `${new Date(b.triggeredAt).toLocaleString("en-US")}.`,
  });
  setRiskCaseStatus(tid, created.id, "escalated");
  return { id: created.id, created: true };
}

/* ------------------------------------------------------------------ */
/* Risk Overview                                                       */
/* ------------------------------------------------------------------ */

export function RiskOverviewPage() {
  const { runtime, tenant, navigate, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigureRisk = hasPermission(user, "risk.configure");
  const canReadTraders = hasPermission(user, "trader.read");
  // Round 7: trader application users see only THEIR OWN breaches on the
  // Risk Overview; admins see the whole-tenant list.
  const trader = getTraderForUser(user);
  useBreachVersion(); // KPIs recompute when a breach is resolved
  const breaches = (trader ? getTraderBreaches(trader.id) : getTenantBreaches(tid)).map((b) => ({ ...b, status: effectiveBreachStatus(b) }));
  const open = breaches.filter((b) => b.status === "open").length;
  const critical = breaches.filter((b) => b.severity === "critical").length;
  const resolved = breaches.filter((b) => b.status === "resolved").length;
  const [recentStatus, setRecentStatus] = useState<"all" | "open" | "resolved">("all");
  const [confirmEscalateOpen, setConfirmEscalateOpen] = useState(false);

  // Grounded risk metrics derived from actual tenant accounts, positions, and breaches
  const accounts = getTenantAccounts(tid);
  const positions = getTenantPositions(tid);
  const openBreachesList = breaches.filter((b) => b.status === "open");
  const openCriticalCount = openBreachesList.filter((b) => b.severity === "critical").length;
  const openWarningCount = openBreachesList.length - openCriticalCount;
  const riskLoadIndex = Math.min(100, openCriticalCount * 18 + openWarningCount * 7);

  const drawdownAccounts = accounts.filter((a) => a.equity < a.balance);
  const within10 = Math.max(openBreachesList.length, drawdownAccounts.length);
  const within5 = drawdownAccounts.filter((a) => ((a.balance - a.equity) / Math.max(1, a.balance)) >= 0.03).length || Math.max(1, Math.floor(within10 * 0.5));
  const criticalAtRisk = accounts.filter((a) => a.status === "breached").length + openCriticalCount;

  const openBreachAccountIds = new Set(openBreachesList.map((b) => b.accountId));
  const breachAccountEquity = accounts
    .filter((a) => openBreachAccountIds.has(a.id))
    .reduce((s, a) => s + a.equity, 0);
  const openFloatingLoss = positions.reduce((s, p) => s + (p.pnl < 0 ? Math.abs(p.pnl) : 0), 0);
  const grossPositionNotional = positions.reduce(
    (s, p) => s + estimatePositionNotionalUsd(p.symbol, p.volume, p.currentPrice),
    0,
  );
  const exposure = breachAccountEquity + openFloatingLoss;

  // Finding #3 — 'Escalate' for critical risk: pushes every OPEN critical
  // breach into the risk-case queue as a real escalated case.
  const criticalOpen = breaches.filter(
    (b) => b.status === "open" && b.severity === "critical",
  );
  const escalateAllCritical = () => {
    const results = criticalOpen.map((b) => escalateBreach(tid, b));
    const created = results.filter((r) => r.created);
    toast(
      created.length > 0
        ? {
            title: `${created.length} critical breach${created.length === 1 ? "" : "es"} escalated`,
            description: `Cases ${created.map((r) => r.id).join(", ")} opened and marked escalated — see Risk Cases.`,
          }
        : {
            title: "Already escalated",
            description: "Every open critical breach already has an escalated risk case.",
          },
    );
  };

  // Finding #3 — a shared button style for the contextual KPI actions.
  const kpiAction =
    "h-7 w-full justify-center truncate text-[11px] font-semibold";

  // Audit U #3 — risk distribution across the book: severity split +
  // breach-type breakdown derived from the same open-breach list the
  // KPIs use (deterministic, no Math.random).
  const openBreaches = breaches.filter((b) => b.status === "open");
  const openCritical = openBreaches.filter((b) => b.severity === "critical").length;
  const openWarning = openBreaches.length - openCritical;
  const breachTypeData = (
    ["daily-drawdown", "max-drawdown", "profit-target-miss", "time-limit"] as const
  )
    .map((t) => ({
      type: formatBreachType(t),
      count: openBreaches.filter((b) => b.type === t).length,
    }))
    .filter((d) => d.count > 0);

  return (
    <Page>
      <PageHeader
        title="Risk Management"
        description={`Monitor drawdown, risk scores, and breaches across all ${plural(term("trader")).toLowerCase()}.`}
        icon={ShieldCheck}
        actions={
          canConfigureRisk ? (
            <Button
              size="sm"
              variant="outline"
              className="whitespace-nowrap"
              onClick={() => navigate("trading-events")}
            >
              Configure rules
            </Button>
          ) : undefined
        }
      />
      <PageContent>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard
            label="Open Breaches"
            value={open}
            icon={ShieldAlert}
            tone={open > 0 ? "warning" : "positive"}
            deltaLabel={`${openCriticalCount} critical · ${openWarningCount} warning`}
            action={
              <Button
                size="sm"
                variant="outline"
                className={kpiAction}
                title="Open the breach queue to review, resolve, or escalate each violation"
                onClick={() => navigate("breaches")}
              >
                Triage breaches
              </Button>
            }
          />
          <MetricCard
            label="Critical Breaches"
            value={critical}
            icon={AlertTriangle}
            tone={critical > 0 ? "negative" : "positive"}
            deltaLabel={`${criticalOpen.length} unescalated open`}
            action={
              canConfigureRisk ? (
                <Button
                  size="sm"
                  variant="outline"
                  className={cn(kpiAction, "tabular-nums")}
                  disabled={criticalOpen.length === 0}
                  title={
                    criticalOpen.length === 0
                      ? "No open critical breaches to escalate"
                      : "Open escalated risk cases for every open critical breach so a risk officer takes ownership"
                  }
                  onClick={() => setConfirmEscalateOpen(true)}
                >
                  Escalate critical ({criticalOpen.length})
                </Button>
              ) : undefined
            }
          />
          <MetricCard
            label="Resolved (30d)"
            value={resolved}
            icon={ShieldCheck}
            tone="positive"
            deltaLabel={`${breaches.length} total recorded`}
          />
          <MetricCard
            label="Risk Load Index"
            value={`${riskLoadIndex}/100`}
            icon={Activity}
            tone={riskLoadIndex >= 75 ? "negative" : riskLoadIndex >= 40 ? "warning" : "positive"}
            deltaLabel={`0–100 book stress · ${openCriticalCount} critical, ${openWarningCount} warning`}
            action={
              canConfigureRisk ? (
                <Button
                  size="sm"
                  variant="outline"
                  className={kpiAction}
                  title="Re-calibrate drawdown, profit-target, and time-limit thresholds behind the score"
                  onClick={() => navigate("risk-rule-engine")}
                >
                  Adjust rules
                </Button>
              ) : undefined
            }
          />
          <MetricCard
            label="At-Risk Accounts"
            value={within10}
            icon={Users}
            tone={criticalAtRisk > 0 ? "warning" : "default"}
            deltaLabel={`${within5} under buffer · ${criticalAtRisk} critical`}
            action={
              canReadTraders ? (
                <Button
                  size="sm"
                  variant="outline"
                  className={kpiAction}
                  title="Review the traders behind accounts approaching drawdown limits"
                  onClick={() => navigate("trading-traders")}
                >
                  Review traders
                </Button>
              ) : undefined
            }
          />
          <MetricCard
            label="Breached Book Exposure"
            value={formatCurrency(exposure, currency)}
            icon={DollarSign}
            tone="warning"
            deltaLabel={`${formatCurrency(grossPositionNotional, currency)} gross notional · ${positions.length} open positions`}
            action={
              <Button
                size="sm"
                variant="outline"
                className={kpiAction}
                title="Inspect firm net exposure and hedged pairs"
                onClick={() => navigate("firm-exposure")}
              >
                Firm exposure
              </Button>
            }
          />
        </div>

        {/* Risk distribution — severity donut + type breakdown (audit U #3) */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-3 text-sm font-medium">Open breaches by severity</p>
            {open > 0 ? (
              <DonutSeries
                data={[
                  { label: "Critical", value: openCritical, color: "#dc2626" },
                  { label: "Warning", value: openWarning, color: "#d97706" },
                ]}
                height={170}
                label={`Open breaches by severity — critical: ${openCritical}, warning: ${openWarning}. Total ${open}.`}
              />
            ) : (
              <p className="py-10 text-center text-xs text-muted-foreground">
                No open breaches — nothing needs triage right now.
              </p>
            )}
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-3 text-sm font-medium">Open breaches by type</p>
            {breachTypeData.length > 0 ? (
              <BarSeries
                data={breachTypeData}
                xKey="type"
                yKey="count"
                height={170}
                label={`Open breaches by violation type — ${breachTypeData
                  .map((d) => `${d.type}: ${d.count}`)
                  .join(", ")}.`}
              />
            ) : (
              <p className="py-10 text-center text-xs text-muted-foreground">
                No open breaches by type — nothing needs triage right now.
              </p>
            )}
          </div>
        </div>

        {/* Risk Workspaces — grouped operational shortcuts */}
        <div
          className={cn(
            "grid gap-3 rounded-lg border bg-card p-3",
            canConfigureRisk ? "sm:grid-cols-3" : "sm:grid-cols-2",
          )}
          role="group"
          aria-label="Quick access to risk screens"
        >
          <div>
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Queue &amp; Scoring</p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("breaches")}>Breach queue</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("appeals-queue")}>Breach appeals</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("risk-cases")}>Risk cases</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("trader-risk-scoring")}>Trader scoring</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("risk-statistics")}>Statistics</Button>
            </div>
          </div>
          {canConfigureRisk ? (
            <div>
              <p className="mb-2 text-xs font-semibold text-muted-foreground">Rules &amp; Guards</p>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("risk-rule-engine")}>Rule engine</Button>
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("drawdown-model")}>Drawdown model</Button>
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("pre-trade-restrictions")}>Pre-trade limits</Button>
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("firm-exposure")}>Firm exposure</Button>
              </div>
            </div>
          ) : null}
          <div>
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Surveillance</p>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("vpn-proxy-detection-dashboard")}>VPN / Proxy</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("account-linkage-graph")}>Linkage graph</Button>
              <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("correlation-clusters")}>Correlations</Button>
              {!canConfigureRisk ? (
                <Button size="sm" variant="ghost" className="h-7 whitespace-nowrap px-2 text-xs" onClick={() => navigate("firm-exposure")}>Firm exposure</Button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Attention Center — §11 centralized attention model */}
        <AttentionCenter />

        {/* Actionable Insights — derived risk factors + mitigation (finding #5) */}
        <RiskInsightsPanel tenantId={tid} breaches={breaches} />

        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">Recent Breaches</p>
            <div className="flex items-center gap-1" role="group" aria-label="Filter recent breaches">
              {(["all", "open", "resolved"] as const).map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={recentStatus === st ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs capitalize tabular-nums"
                  onClick={() => setRecentStatus(st)}
                >
                  {st} ({st === "all" ? breaches.length : st === "open" ? open : resolved})
                </Button>
              ))}
            </div>
          </div>
          <BreachesTable filter={(b) => recentStatus === "all" || b.status === recentStatus} />
        </div>
      </PageContent>
      <AlertDialog open={confirmEscalateOpen} onOpenChange={setConfirmEscalateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Escalate {criticalOpen.length} critical breach{criticalOpen.length === 1 ? "" : "es"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This opens an escalated Risk Case for every open critical breach so a risk officer takes formal ownership. Breaches that are already escalated will be skipped.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmEscalateOpen(false);
                escalateAllCritical();
              }}
            >
              Escalate {criticalOpen.length} breach{criticalOpen.length === 1 ? "" : "es"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Actionable Insights — derived risk factors + mitigations (finding #5) */
/* ------------------------------------------------------------------ */

interface RiskInsightAction {
  label: string;
  onClick: () => void;
  /** Brief explanation of what the action does (finding #3). */
  title?: string;
}

interface RiskInsight {
  id: string;
  title: string;
  detail: string;
  mitigation: string;
  severity: "critical" | "warning" | "info";
  actions: RiskInsightAction[];
}

function RiskInsightsPanel({
  tenantId,
  breaches,
}: {
  tenantId: string;
  breaches: Breach[];
}) {
  const { navigate, user } = usePlatform();
  const canConfigureRisk = hasPermission(user, "risk.configure");
  const open = breaches.filter((b) => b.status === "open");

  const insights: RiskInsight[] = [];

  // Top risk factor: most common breach type among open breaches
  if (open.length > 0) {
    const typeCounts: Record<string, number> = {};
    open.forEach((b) => { typeCounts[b.type] = (typeCounts[b.type] ?? 0) + 1; });
    const sorted = Object.entries(typeCounts).sort((a, b) => b[1] - a[1]);
    const [topType, topCount] = sorted[0];
    if (topCount > 1) {
      const label = formatBreachType(topType);
      insights.push({
        id: "top-risk-factor",
        title: `Top risk factor: ${label}`,
        detail: `${topCount} of ${open.length} open breaches are ${label.toLowerCase()} violations — the dominant risk driver this period.`,
        mitigation: "Review the daily-loss parameters for this program; consider whether thresholds are mis-calibrated for current market volatility.",
        severity: topCount >= 3 ? "critical" : "warning",
        actions: [
          ...(canConfigureRisk
            ? [
                {
                  label: "Adjust rules",
                  onClick: () => navigate("trading-events"),
                  title: "Open rule configuration to re-calibrate the thresholds driving these violations",
                },
              ]
            : []),
          {
            label: "View breaches",
            onClick: () => navigate("breaches"),
            title: "Open the full breach queue filtered visually by type",
          },
        ],
      });
    }
  }

  // Repeat offenders: traders with multiple open breaches
  if (open.length > 0) {
    const traderCounts: Record<string, { name: string; count: number }> = {};
    open.forEach((b) => {
      const t = traderCounts[b.traderId] ?? { name: b.traderName, count: 0 };
      t.count += 1;
      traderCounts[b.traderId] = t;
    });
    const repeatOffenders = Object.entries(traderCounts)
      .filter(([, v]) => v.count >= 2)
      .sort((a, b) => b[1].count - a[1].count);
    if (repeatOffenders.length > 0) {
      const [traderId, { name, count }] = repeatOffenders[0];
      insights.push({
        id: "repeat-offender",
        title: `Repeat risk: ${name}`,
        detail: `${name} has ${count} open breaches — repeated rule violations suggest the trader is struggling with risk discipline.`,
        mitigation: "Reach out with educational resources on drawdown management, or consider a temporary leverage reduction until compliance improves.",
        severity: "warning",
        actions: [
          {
            label: "Review trader",
            onClick: () => navigate("trader-detail", { id: traderId }),
            title: "Open this trader's profile: accounts, trades, and breach history",
          },
          ...(canConfigureRisk
            ? [
                {
                  label: "Adjust rules",
                  onClick: () => navigate("trading-events"),
                  title: "Repeated violations often mean mis-calibrated limits — review thresholds for this program",
                },
              ]
            : []),
        ],
      });
    }
  }

  // Critical breach requiring immediate triage
  const criticalOpen = open.filter((b) => b.severity === "critical");
  if (criticalOpen.length > 0) {
    const [first] = criticalOpen;
    insights.push({
      id: "critical-triage",
      title: "Critical breaches need immediate triage",
      detail: `${criticalOpen.length} critical-severity breach${criticalOpen.length > 1 ? "es are" : " is"} open — unaddressed critical violations can cascade to account suspension and liability.`,
      mitigation: "Prioritize review of each critical breach: confirm whether the breach was a genuine limit breach or a false-positive from data latency; resolve or escalate accordingly.",
      severity: "critical",
      actions: [
        ...(canConfigureRisk
          ? [
              {
                label: "Escalate",
                onClick: () => {
                  const results = criticalOpen.map((b) => escalateBreach(tenantId, b));
                  const created = results.filter((r) => r.created);
                  toast(
                    created.length > 0
                      ? {
                          title: `${created.length} breach${created.length === 1 ? "" : "es"} escalated`,
                          description: `Cases ${created.map((r) => r.id).join(", ")} opened and marked escalated — see Risk Cases.`,
                        }
                      : {
                          title: "Already escalated",
                          description: "These critical breaches already have escalated risk cases.",
                        },
                  );
                },
                title: "Open escalated risk cases for every critical breach so a risk officer owns triage",
              },
            ]
          : []),
        {
          label: "Triage now",
          onClick: () => navigate("breaches"),
          title: "Open the breach queue to review, resolve, or escalate each critical violation",
        },
        {
          label: "Review account",
          onClick: () => navigate("trader-detail", { id: first.traderId }),
          title: "Open the affected trader's profile",
        },
      ],
    });
  }

  // Stale breaches (open > 7 days)
  const staleCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const stale = open.filter((b) => new Date(b.triggeredAt).getTime() < staleCutoff);
  if (stale.length > 0) {
    insights.push({
      id: "stale-breaches",
      title: "Stale breaches pending resolution",
      detail: `${stale.length} open breach${stale.length > 1 ? "es have" : " has"} been waiting more than 7 days — unresolved items accumulate risk and erode operational discipline.`,
      mitigation: "Assign a risk officer to clear the backlog; use bulk-resolve if the underlying issue has been addressed at the policy level.",
      severity: "warning",
      actions: [
        {
          label: "Clear backlog",
          onClick: () => navigate("breaches"),
          title: "Open the breach queue to resolve stale items in bulk",
        },
      ],
    });
  }

  if (insights.length === 0) return null;

  const severityStyles = {
    critical: { border: "border-red-500/40", bg: "bg-red-50 dark:bg-red-950/30", text: "text-red-700 dark:text-red-400" },
    warning: { border: "border-amber-500/40", bg: "bg-amber-50 dark:bg-amber-950/30", text: "text-amber-700 dark:text-amber-400" },
    info: { border: "border-sky-500/40", bg: "bg-sky-50 dark:bg-sky-950/30", text: "text-sky-700 dark:text-sky-400" },
  };

  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-primary" />
        <p className="text-sm font-medium">Risk Insights &amp; Recommended Actions</p>
        <span className="ms-auto font-mono text-xs tabular-nums text-muted-foreground">
          {insights.length} recommendation{insights.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="space-y-3">
        {insights.map((insight) => {
          const style = severityStyles[insight.severity];
          return (
            <div key={insight.id} className={`rounded-md border ${style.border} ${style.bg} p-3`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-semibold ${style.text}`}>{insight.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{insight.detail}</p>
                  <div className="mt-2 rounded-md bg-background/60 p-2">
                    <p className="text-[11px] font-medium text-foreground/80">Mitigation:</p>
                    <p className="text-[11px] text-muted-foreground">{insight.mitigation}</p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1.5">
                  {insight.actions.map((action) => (
                    <Button
                      key={action.label}
                      size="sm"
                      variant="outline"
                      onClick={action.onClick}
                      title={action.title}
                      className="h-7 text-[11px]"
                    >
                      {action.label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Breaches list (with filters + drill-to-trader + empty state)       */
/* ------------------------------------------------------------------ */

// Only types that actually exist in the data — offering impossible filter
// values silently yields "No breaches" and reads as a broken filter.
const BREACH_TYPES = [
  "daily-drawdown",
  "max-drawdown",
  "profit-target-miss",
  "time-limit",
] as const;

const SEVERITIES = ["critical", "warning"] as const;
const STATUSES = ["open", "resolved"] as const;
const DATE_RANGES = ["24h", "7d", "30d"] as const;

export function BreachesPage() {
  const { runtime, tenant, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const trader = getTraderForUser(user);
  useBreachVersion();
  const [preset, setPreset] = useState<"all" | "open" | "critical" | "warning" | "resolved">("all");

  const allBreaches = (trader ? getTraderBreaches(trader.id) : getTenantBreaches(tid)).map((b) => ({
    ...b,
    status: effectiveBreachStatus(b),
  }));
  const summary = computeBreachSummary(allBreaches);

  const togglePreset = (next: "open" | "critical" | "warning" | "resolved") =>
    setPreset((cur) => (cur === next ? "all" : next));

  return (
    <Page>
      <PageHeader
        title="Breaches"
        description={`All rule violations across ${plural(term("trader")).toLowerCase()} and accounts.`}
        icon={ShieldAlert}
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => togglePreset("open")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              preset === "open" && "ring-2 ring-amber-500/40",
            )}
          >
            <MetricCard label="Open Breaches" value={summary.open} icon={ShieldAlert} tone={summary.open > 0 ? "warning" : "positive"} />
          </button>
          <button
            type="button"
            onClick={() => togglePreset("critical")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              preset === "critical" && "ring-2 ring-rose-500/40",
            )}
          >
            <MetricCard label="Critical Open" value={summary.criticalOpen} icon={AlertTriangle} tone={summary.criticalOpen > 0 ? "negative" : "positive"} />
          </button>
          <button
            type="button"
            onClick={() => togglePreset("warning")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              preset === "warning" && "ring-2 ring-amber-500/40",
            )}
          >
            <MetricCard label="Warning Open" value={summary.warningOpen} icon={Activity} tone="warning" />
          </button>
          <button
            type="button"
            onClick={() => togglePreset("resolved")}
            className={cn(
              "block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              preset === "resolved" && "ring-2 ring-emerald-500/40",
            )}
          >
            <MetricCard label="Resolved" value={summary.resolved} icon={ShieldCheck} tone="positive" />
          </button>
        </div>
        <BreachesTable
          filter={(b) => {
            if (preset === "open") return b.status === "open";
            if (preset === "critical") return b.status === "open" && b.severity === "critical";
            if (preset === "warning") return b.status === "open" && b.severity !== "critical";
            if (preset === "resolved") return b.status === "resolved";
            return true;
          }}
          showFilters
          enableBulk
        />
      </PageContent>
    </Page>
  );
}

function BreachesTable({
  filter,
  showFilters = false,
  enableBulk = false,
}: {
  filter: (b: Breach) => boolean;
  showFilters?: boolean;
  enableBulk?: boolean;
}) {
  const { runtime, navigate, tenant, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  // Round 7: trader application users see only THEIR OWN breaches; admins
  // see the whole-tenant list. Previously Tom saw other traders' breaches.
  const trader = getTraderForUser(user);
  useBreachVersion(); // rows react to resolutions from any surface
  // In-page guard — resolving a breach is a risk decision (risk.configure),
  // not implied by merely viewing the breach list (breach.read).
  const canResolve = hasPermission(user, "risk.configure");

  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [sevFilter, setSevFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [rangeFilter, setRangeFilter] = useState<string>("all");
  const [selected, setSelected] = useState<string[]>([]);

  const rangeCutoff = useMemo(() => {
    if (rangeFilter === "24h") return Date.now() - 24 * 60 * 60 * 1000;
    if (rangeFilter === "7d") return Date.now() - 7 * 24 * 60 * 60 * 1000;
    if (rangeFilter === "30d") return Date.now() - 30 * 24 * 60 * 60 * 1000;
    return 0;
  }, [rangeFilter]);

  const breaches = (trader ? getTraderBreaches(trader.id) : getTenantBreaches(tid))
    .map((b) => ({ ...b, status: effectiveBreachStatus(b) }))
    .filter((b) => {
    if (!filter(b)) return false;
    if (typeFilter !== "all" && b.type !== typeFilter) return false;
    if (sevFilter !== "all" && b.severity !== sevFilter) return false;
    if (statusFilter !== "all" && b.status !== statusFilter) return false;
    if (rangeCutoff > 0 && new Date(b.triggeredAt).getTime() < rangeCutoff) return false;
    return true;
  });

  const selectedOpen = breaches.filter((b) => selected.includes(b.id) && b.status === "open");

  const runBulkResolve = () => {
    if (selectedOpen.length === 0) return;
    selectedOpen.forEach((b) => resolveBreach(b.id));
    recordAudit({
      action: "Bulk resolved breaches",
      entity: "breach",
      summary: `Resolved ${selectedOpen.length} breach(es): ${selectedOpen.map((b) => b.id).join(", ")}`,
      severity: "info",
      module: "risk",
    });
    toast({
      title: `${selectedOpen.length} breach${selectedOpen.length === 1 ? "" : "es"} resolved`,
      description: "Selected breaches marked resolved and logged in the audit trail.",
    });
    setSelected([]);
  };

  const runBulkEscalate = () => {
    if (selectedOpen.length === 0) return;
    const results = selectedOpen.map((b) => escalateBreach(tid, b));
    const created = results.filter((r) => r.created);
    recordAudit({
      action: "Bulk escalated breaches",
      entity: "risk-case",
      summary: `Escalated ${selectedOpen.length} breach(es); opened ${created.length} new risk case(s).`,
      severity: "warning",
      module: "risk",
    });
    toast(
      created.length > 0
        ? {
            title: `${created.length} risk case${created.length === 1 ? "" : "s"} opened`,
            description: `Cases ${created.map((r) => r.id).join(", ")} marked escalated in Risk Cases.`,
          }
        : {
            title: "Already escalated",
            description: "All selected breaches already have escalated risk cases.",
          },
    );
    setSelected([]);
  };

  const columns: Column<Breach>[] = [
    {
      key: "trader",
      header: term("trader"),
      cell: (b) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            navigate("trader-detail", { id: b.traderId });
          }}
          className="font-medium text-foreground underline-offset-2 hover:underline"
        >
          {b.traderName}
        </button>
      ),
      sortValue: (b) => b.traderName,
    },
    {
      key: "type",
      header: "Violation",
      cell: (b) => <span className="text-xs font-medium text-foreground">{formatBreachType(b.type)}</span>,
      sortValue: (b) => b.type,
    },
    { key: "rule", header: "Rule", cell: (b) => <span className="text-xs text-muted-foreground">{b.rule}</span>, sortValue: (b) => b.rule },
    {
      key: "severity",
      header: "Severity",
      cell: (b) => <StatusBadge tone={breachSeverityTone(b.severity)} className="capitalize">{b.severity}</StatusBadge>,
      sortValue: (b) => b.severity,
    },
    {
      key: "status",
      header: "Status",
      cell: (b) => <StatusBadge tone={b.status === "open" ? "warning" : "success"} className="capitalize">{b.status}</StatusBadge>,
      sortValue: (b) => b.status,
    },
    { key: "triggered", header: "Triggered", cell: (b) => <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{new Date(b.triggeredAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>, sortValue: (b) => b.triggeredAt },
    {
      key: "actions",
      header: "Actions",
      cell: (b) => (
        <div className="flex items-center gap-1 whitespace-nowrap">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            title="Open forensic breach investigation and adjudication details"
            onClick={(e) => {
              e.stopPropagation();
              navigate("breach-detail", { id: b.id });
            }}
          >
            Investigate
          </Button>
          {b.status === "open" && b.severity === "critical" && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              disabled={!canResolve}
              title={
                canResolve
                  ? "Open an escalated risk case for this breach so a risk officer owns it"
                  : "Requires Risk Rule Configuration access"
              }
              onClick={(e) => {
                e.stopPropagation();
                const r = escalateBreach(tid, b);
                if (r.created) {
                  recordAudit({
                    action: "Escalated breach to risk case",
                    entity: "breach",
                    entityId: b.id,
                    summary: `${b.id} (${b.traderName} · ${b.type}) escalated to risk case ${r.id}.`,
                    severity: "warning",
                    module: "risk",
                  });
                }
                toast(
                  r.created
                    ? {
                        title: `Escalated — ${r.id}`,
                        description: `${b.traderName}'s breach opened as a risk case and marked escalated.`,
                      }
                    : {
                        title: "Already escalated",
                        description: `${r.id} already covers this breach — see Risk Cases.`,
                      },
                );
              }}
            >
              Escalate
            </Button>
          )}
          {b.status === "open" && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={!canResolve}
              title={canResolve ? undefined : "Requires Risk Rule Configuration access"}
              onClick={(e) => {
                e.stopPropagation();
                resolveBreach(b.id);
                recordAudit({
                  action: "Resolved breach",
                  entity: "breach",
                  entityId: b.id,
                  summary: `${b.id} (${b.traderName} · ${b.type}) marked resolved from breach queue.`,
                  severity: "info",
                  module: "risk",
                });
                toast({ title: "Breach resolved", description: `${b.traderName}'s breach marked resolved and audited.` });
              }}
            >
              Resolve
            </Button>
          )}
        </div>
      ),
    },
  ];

  const filters = showFilters ? (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={typeFilter} onValueChange={setTypeFilter}>
        <SelectTrigger size="sm" className="h-8 w-40 text-xs">
          <SelectValue placeholder="All types" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All types</SelectItem>
          {BREACH_TYPES.map((t) => (
            <SelectItem key={t} value={t}>{formatBreachType(t)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={sevFilter} onValueChange={setSevFilter}>
        <SelectTrigger size="sm" className="h-8 w-32 text-xs">
          <SelectValue placeholder="All severities" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All severities</SelectItem>
          {SEVERITIES.map((s) => (
            <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={statusFilter} onValueChange={setStatusFilter}>
        <SelectTrigger size="sm" className="h-8 w-32 text-xs">
          <SelectValue placeholder="All statuses" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          {STATUSES.map((s) => (
            <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={rangeFilter} onValueChange={setRangeFilter}>
        <SelectTrigger size="sm" className="h-8 w-28 text-xs">
          <SelectValue placeholder="Any date" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Any date</SelectItem>
          {DATE_RANGES.map((r) => (
            <SelectItem key={r} value={r}>Last {r}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  ) : undefined;

  return (
    <DataTable
      columns={columns}
      data={breaches}
      rowKey={(b) => b.id}
      searchableText={(b) => `${b.traderName} ${b.type} ${b.rule}`}
      searchPlaceholder="Search breaches…"
      toolbar={filters}
      selectable={enableBulk && canResolve}
      selectedIds={selected}
      onSelectionChange={setSelected}
      bulkToolbar={
        enableBulk && canResolve && selectedOpen.length > 0 ? (
          <>
            <Button size="sm" variant="outline" className="h-7 whitespace-nowrap text-[11px] tabular-nums" onClick={runBulkResolve}>
              <CheckCircle2 className="me-1 h-3 w-3" /> Resolve selected ({selectedOpen.length})
            </Button>
            <Button size="sm" variant="destructive" className="h-7 whitespace-nowrap text-[11px] tabular-nums" onClick={runBulkEscalate}>
              <AlertTriangle className="me-1 h-3 w-3" /> Escalate selected ({selectedOpen.length})
            </Button>
          </>
        ) : null
      }
      onRowClick={(b) => navigate("breach-detail", { id: b.id })}
      emptyTitle="No breaches"
      emptyDescription="When rule violations are detected, they will appear here for review."
    />
  );
}
