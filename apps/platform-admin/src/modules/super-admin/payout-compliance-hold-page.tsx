"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  Gavel,
  Lock,
  PauseCircle,
  Search,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { ComplianceHoldCaseDrawer } from "@/components/platform/compliance-hold-case-drawer";
import { PromptDialog } from "@/components/platform/prompt-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePayoutPolicyStore } from "@/lib/platform/payout-policy-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  IN_FLIGHT_PAYOUT_STATUSES,
  payoutAgeDays,
} from "@/lib/platform/payout-filters";
import {
  holdPayout,
  usePayouts,
  type PlatformPayout,
} from "@/lib/platform/payout-store";
import { cn } from "@/lib/utils";

const COMPLIANCE_REASON_RE = /source of funds|trading audit|aml|kyc|compliance/i;

type HoldQueueFilter = "all" | "compliance" | "review-needed";

function groupByCurrency(rows: PlatformPayout[]): Array<[string, number]> {
  const map = new Map<string, number>();
  for (const p of rows) {
    map.set(p.currency, (map.get(p.currency) ?? 0) + p.amount);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

export function PayoutComplianceHoldPage() {
  const { navigate, router, user } = usePlatform();
  const payouts = usePayouts();
  const tenants = useTenants();
  const policyStore = usePayoutPolicyStore();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canApprove =
    !isReadOnly && can(["*", "payout.approve", "payout.*", "platform.billing.*"], user);

  const tenantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) map.set(t.id, t.name);
    return map;
  }, [tenants]);

  const activeTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const [search, setSearch] = useState("");
  const [tenantFilter, setTenantFilter] = useState<string>(
    router.params.tenant || "all",
  );
  const [holdTypeFilter, setHoldTypeFilter] = useState<HoldQueueFilter>("all");
  const [activeCasePayoutId, setActiveCasePayoutId] = useState<string | null>(
    router.params.payoutId || null,
  );
  const [holding, setHolding] = useState<PlatformPayout | null>(null);

  // Sync deep-linked query parameters (?payoutId=... & ?tenant=...)
  useEffect(() => {
    if (router.params.tenant) {
      setTenantFilter(router.params.tenant);
    }
    if (router.params.payoutId) {
      setActiveCasePayoutId(router.params.payoutId);
    }
  }, [router.params.payoutId, router.params.tenant]);

  const resolveTenantName = (p: PlatformPayout): string =>
    p.tenantName ?? tenantNameMap.get(p.tenantId) ?? p.tenantId;

  const getTenantSlaDays = (tenantId: string): number =>
    policyStore.getEffectivePolicy(tenantId).onTimeSlaDays;

  const onHold = useMemo(
    () => payouts.filter((p) => p.status === "on-hold"),
    [payouts],
  );

  const complianceHolds = useMemo(
    () =>
      payouts.filter(
        (p) =>
          p.status === "on-hold" &&
          COMPLIANCE_REASON_RE.test(p.holdReason ?? ""),
      ),
    [payouts],
  );

  const pendingReview = useMemo(
    () =>
      payouts.filter(
        (p) =>
          IN_FLIGHT_PAYOUT_STATUSES.includes(p.status) &&
          !p.holdReason &&
          payoutAgeDays(p.createdAt) >= getTenantSlaDays(p.tenantId),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payouts, policyStore.global, policyStore.overrides],
  );

  const filtered = useMemo(() => {
    let base = onHold;
    if (holdTypeFilter === "compliance") base = complianceHolds;
    if (holdTypeFilter === "review-needed") base = pendingReview;

    const q = search.trim().toLowerCase();
    return base.filter((p) => {
      if (tenantFilter !== "all" && p.tenantId !== tenantFilter) return false;
      if (q) {
        const hay =
          `${p.reference} ${p.traderName} ${resolveTenantName(p)} ${p.id} ${p.holdReason ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onHold, complianceHolds, pendingReview, tenantFilter, holdTypeFilter, search, tenantNameMap]);

  const currencyTotals = useMemo(() => groupByCurrency(filtered), [filtered]);
  const slaBreachCount = useMemo(
    () =>
      onHold.filter((p) => payoutAgeDays(p.createdAt) >= getTenantSlaDays(p.tenantId))
        .length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onHold, policyStore.global, policyStore.overrides],
  );

  function placeHold(p: PlatformPayout, reason: string) {
    if (!canApprove) return;
    const res = holdPayout(p.id, user.name, reason);
    if (res.ok) {
      toast({
        title: `Held ${p.reference}`,
        description: `${formatCurrency(p.amount, p.currency)} placed on compliance hold — audited with reason.`,
      });
    } else {
      toast({
        title: "Hold blocked",
        description: res.error ?? "Cannot place hold from current payout status.",
        variant: "destructive",
      });
    }
  }

  function handleExportCsv() {
    if (filtered.length === 0) return;
    exportToCsv(
      filtered,
      [
        { key: "reference", header: "Reference", value: (p) => p.reference },
        { key: "tenant", header: "Tenant", value: (p) => resolveTenantName(p) },
        { key: "trader", header: "Trader", value: (p) => p.traderName },
        { key: "amount", header: "Amount", value: (p) => p.amount },
        { key: "currency", header: "Currency", value: (p) => p.currency },
        { key: "method", header: "Method", value: (p) => p.method },
        { key: "status", header: "Status", value: (p) => p.status },
        { key: "holdReason", header: "Hold Reason", value: (p) => p.holdReason ?? "" },
        { key: "ageDays", header: "Age (days)", value: (p) => payoutAgeDays(p.createdAt) },
        { key: "slaDays", header: "Tenant SLA (days)", value: (p) => getTenantSlaDays(p.tenantId) },
      ],
      `compliance-holds-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "payout.compliance_hold.exported",
      target: "payout-compliance-hold",
      severity: "info",
      detail: `Exported ${filtered.length} compliance hold queue row(s) (filter: ${holdTypeFilter}, tenant: ${tenantFilter}).`,
    });
  }

  const columns: Column<PlatformPayout>[] = useMemo(
    () => [
      {
        key: "reference",
        header: "Reference",
        cell: (p) => <span className="font-mono text-xs font-medium">{p.reference}</span>,
        sortValue: (p) => p.reference,
      },
      {
        key: "tenant",
        header: "Tenant",
        cell: (p) => <span className="text-sm font-medium">{resolveTenantName(p)}</span>,
        sortValue: (p) => resolveTenantName(p),
      },
      {
        key: "trader",
        header: "Trader",
        cell: (p) => <span className="text-sm">{p.traderName}</span>,
        sortValue: (p) => p.traderName,
      },
      {
        key: "amount",
        header: "Amount",
        numeric: true,
        cell: (p) => (
          <span className="font-mono text-sm font-semibold tabular-nums">
            {formatCurrency(p.amount, p.currency)}
          </span>
        ),
        sortValue: (p) => p.amount,
      },
      {
        key: "method",
        header: "Method",
        cell: (p) => (
          <Badge variant="secondary" className="text-[10px]">
            {p.method}
          </Badge>
        ),
        sortValue: (p) => p.method,
      },
      {
        key: "status",
        header: "Status",
        cell: (p) => {
          const tone =
            p.status === "on-hold"
              ? "warning"
              : p.status === "pending"
                ? "info"
                : "default";
          return <StatusBadge tone={tone}>{p.status}</StatusBadge>;
        },
        sortValue: (p) => p.status,
      },
      {
        key: "holdReason",
        header: "Hold Reason",
        cell: (p) => (
          <span
            className="block max-w-[170px] truncate text-xs text-muted-foreground"
            title={p.holdReason ?? "No active hold reason"}
          >
            {p.holdReason ?? "SLA review needed"}
          </span>
        ),
        sortValue: (p) => p.holdReason ?? "",
      },
      {
        key: "age",
        header: "Age / SLA",
        numeric: true,
        cell: (p) => {
          const age = payoutAgeDays(p.createdAt);
          const sla = getTenantSlaDays(p.tenantId);
          const breached = IN_FLIGHT_PAYOUT_STATUSES.includes(p.status) && age >= sla;
          return (
            <span
              className={cn(
                "font-mono text-xs tabular-nums",
                breached && "font-semibold text-rose-600 dark:text-rose-400",
              )}
            >
              {age}d / {sla}d
            </span>
          );
        },
        sortValue: (p) => payoutAgeDays(p.createdAt),
      },
      {
        key: "actions",
        header: "Actions",
        cell: (p) => (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {p.status === "on-hold" ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[10px] whitespace-nowrap"
                onClick={() => setActiveCasePayoutId(p.id)}
              >
                <FileCheck2 className="me-1 h-3 w-3" />
                {canApprove ? "Resolve Case" : "View Case"}
              </Button>
            ) : canApprove ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[10px] whitespace-nowrap"
                onClick={() => setHolding(p)}
              >
                <PauseCircle className="me-1 h-3 w-3" /> Hold
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[10px] whitespace-nowrap"
              onClick={() => navigate("payout-detail", { payoutId: p.id })}
            >
              <ExternalLink className="me-1 h-3 w-3" /> Inspect
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canApprove, tenantNameMap, policyStore.global, policyStore.overrides],
  );

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  onHold.length > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    onHold.length > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {onHold.length > 0
                  ? `${onHold.length} active compliance hold${onHold.length === 1 ? "" : "s"}`
                  : "All hold queues clear"}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Compliance Hold Queue
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Active KYC, AML, source-of-funds, and trading-audit holds alongside in-flight payouts breaching each tenant&apos;s configured SLA target.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("payout-operations")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Gavel className="h-3.5 w-3.5" />
              Payout Operations
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Compliance hold queue metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setHoldTypeFilter("all")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              holdTypeFilter === "all" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">On Hold Queue</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  onHold.length > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {onHold.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {slaBreachCount} at or past tenant SLA target
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setHoldTypeFilter((prev) => (prev === "compliance" ? "all" : "compliance"))
            }
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              holdTypeFilter === "compliance"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Compliance Holds</span>
              <Gavel
                className={cn(
                  "h-4 w-4 shrink-0",
                  complianceHolds.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {complianceHolds.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              KYC, AML, SOF, or trading audit holds
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setHoldTypeFilter((prev) =>
                prev === "review-needed" ? "all" : "review-needed",
              )
            }
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              holdTypeFilter === "review-needed"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">SLA Review Needed</span>
              <Clock
                className={cn(
                  "h-4 w-4 shrink-0",
                  pendingReview.length > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {pendingReview.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              In-flight payouts past tenant SLA without hold
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Queue Value (Native)
              </span>
              <FileCheck2 className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            {currencyTotals.length === 0 ? (
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                —
              </p>
            ) : (
              <div className="mt-3 space-y-0.5">
                {currencyTotals.slice(0, 2).map(([currency, amount]) => (
                  <p
                    key={currency}
                    className="font-mono text-lg font-semibold tracking-tight tabular-nums text-foreground"
                  >
                    {formatCurrency(amount, currency)}
                  </p>
                ))}
              </div>
            )}
            <p className="mt-1 text-[11px] text-muted-foreground">
              {currencyTotals.length > 2
                ? `+${currencyTotals.length - 2} more native currenc${currencyTotals.length - 2 === 1 ? "y" : "ies"}`
                : "Per-currency totals, no FX mixing"}
            </p>
          </div>
        </section>

        {/* ══ Filter Bar ══ */}
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search reference, trader, tenant, or hold reason…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="ps-9"
            />
          </div>
          <Select value={tenantFilter} onValueChange={setTenantFilter}>
            <SelectTrigger className="w-full sm:w-[190px]" aria-label="Filter by tenant">
              <SelectValue placeholder="All tenants" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All tenants</SelectItem>
              {activeTenants.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={holdTypeFilter}
            onValueChange={(v) => setHoldTypeFilter(v as HoldQueueFilter)}
          >
            <SelectTrigger className="w-full sm:w-[210px]" aria-label="Filter by hold type">
              <SelectValue placeholder="All holds" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All on-hold ({onHold.length})</SelectItem>
              <SelectItem value="compliance">
                Compliance / KYC / AML ({complianceHolds.length})
              </SelectItem>
              <SelectItem value="review-needed">
                SLA Review Needed ({pendingReview.length})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* ══ Table ══ */}
        <Card className="overflow-hidden border-border/80">
          <CardContent className="p-0 overflow-x-auto">
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(p) => p.id}
              pageSize={20}
              onRowClick={(p) => setActiveCasePayoutId(p.id)}
              emptyTitle="No payouts match this queue"
              emptyDescription="Adjust filters or inspect Payout Operations for other lifecycle stages."
            />
          </CardContent>
        </Card>

        <div className="rounded-lg border border-border/70 bg-muted/40 p-4 text-xs text-muted-foreground">
          <p className="mb-1.5 flex items-center gap-1.5 font-medium text-foreground">
            <Gavel className="h-4 w-4" /> Compliance Hold Queue — Scope &amp; SLA Policy
          </p>
          <ul className="list-disc list-inside space-y-1">
            <li>
              <strong>Compliance holds:</strong> strictly active <code>on-hold</code> payouts matching KYC, AML, source-of-funds, trading audit, or compliance review keywords.
            </li>
            <li>
              <strong>SLA review needed:</strong> in-flight payouts without a hold reason whose age meets or exceeds the tenant&apos;s effective SLA from Payout Policy Console.
            </li>
            <li>
              Releasing a hold logs an audit entry, clears the active hold reason, and restores the payout to its prior queue stage.
            </li>
          </ul>
        </div>
      </PageContent>

      <ComplianceHoldCaseDrawer
        payoutId={activeCasePayoutId}
        open={activeCasePayoutId !== null}
        onOpenChange={(open) => {
          if (!open) setActiveCasePayoutId(null);
        }}
        actorName={user.name}
        readOnly={!canApprove}
      />

      <PromptDialog
        open={holding !== null}
        onOpenChange={(open) => {
          if (!open) setHolding(null);
        }}
        title={
          holding ? `Place compliance hold on ${holding.reference}` : "Place compliance hold"
        }
        description={
          holding
            ? `Freezes ${formatCurrency(holding.amount, holding.currency)} for ${holding.traderName} pending KYC/AML review.`
            : undefined
        }
        label="Hold reason"
        placeholder="e.g., Pending compliance KYC re-verification"
        defaultValue="Compliance review needed"
        confirmLabel="Place on hold"
        onConfirm={(reason) => {
          if (holding) placeHold(holding, reason);
        }}
      />
    </Page>
  );
}
