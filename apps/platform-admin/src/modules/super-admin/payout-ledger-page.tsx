"use client";

/**
 * Payout Money-Movement Ledger — Terra Operations Control Plane.
 * Append-only journal hydrated from the live seeded payout ledger store,
 * with properly signed outflows, filtered native-currency KPIs, millisecond-safe
 * date boundaries, collapsed 8-column DataTable, and reactive detail Sheet.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { formatCurrency } from "@/components/platform/status";
import { recordAudit } from "@/lib/platform/console-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useLedger,
  type PayoutLedgerEntry,
  type PayoutLedgerEntryType,
} from "@/lib/platform/payout-ledger";
import { useTenants } from "@/lib/platform/tenant-store";
import { cn } from "@/lib/utils";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Download,
  ExternalLink,
  Eye,
  Lock,
  ScrollText,
  Search,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";

const TYPE_LABELS: Record<PayoutLedgerEntryType, string> = {
  request: "Request",
  hold: "Hold",
  release: "Release",
  approve: "Approve",
  execute: "Execute",
  fail: "Fail",
  retry: "Retry",
  clawback: "Clawback",
  reissue: "Re-issue",
  evidence: "Evidence",
  note: "Note",
  beneficiary: "Beneficiary",
};

const TYPE_BADGE_CLASSES: Record<PayoutLedgerEntryType, string> = {
  request: "border-sky-600/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300",
  hold: "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
  release: "border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300",
  approve: "border-sky-600/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300",
  execute: "border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300",
  fail: "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
  retry: "border-sky-600/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300",
  clawback: "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
  reissue: "border-sky-600/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300",
  evidence: "border-border bg-muted/50 text-foreground",
  note: "border-border bg-muted/50 text-foreground",
  beneficiary: "border-border bg-muted/50 text-foreground",
};

function formatSignedAmount(amount: number, currency: string): string {
  if (amount > 0) return `+${formatCurrency(amount, currency)}`;
  if (amount < 0) return `-${formatCurrency(Math.abs(amount), currency)}`;
  return formatCurrency(0, currency);
}

function parseDateBoundary(dateStr: string, endOfDay: boolean): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const d = endOfDay
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999)
    : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
  return d.getTime();
}

export function PayoutLedgerPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canApprove = !isReadOnly && can(["*", "payout.approve", "payout.*"], user);

  const entries = useLedger();
  const tenants = useTenants();

  const tenantNameMap = useMemo(
    () => new Map(tenants.map((t) => [t.id, t.name])),
    [tenants],
  );

  const [tenantFilter, setTenantFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  const inspectedEntry = useMemo(
    () => (inspectedId ? entries.find((e) => e.id === inspectedId) ?? null : null),
    [entries, inspectedId],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromMs = dateFrom ? parseDateBoundary(dateFrom, false) : null;
    const toMs = dateTo ? parseDateBoundary(dateTo, true) : null;

    return entries.filter((e) => {
      if (tenantFilter !== "all" && e.tenantId !== tenantFilter) return false;
      if (typeFilter !== "all" && e.type !== typeFilter) return false;
      if (fromMs !== null || toMs !== null) {
        const entryMs = Date.parse(e.at);
        if (fromMs !== null && entryMs < fromMs) return false;
        if (toMs !== null && entryMs > toMs) return false;
      }
      if (!q) return true;
      const tenantName = tenantNameMap.get(e.tenantId) ?? e.tenantId;
      const hay = `${e.reference} ${e.traderName} ${tenantName} ${e.tenantId} ${e.id} ${e.reason}`.toLowerCase();
      return hay.includes(q);
    });
  }, [entries, tenantFilter, typeFilter, search, dateFrom, dateTo, tenantNameMap]);

  // Compute KPI totals strictly from filtered rows per native currency.
  const filteredTotals = useMemo(() => {
    const byCurrency: Record<string, { in: number; out: number; net: number }> = {};
    for (const e of filtered) {
      if (!byCurrency[e.currency]) {
        byCurrency[e.currency] = { in: 0, out: 0, net: 0 };
      }
      if (e.signedAmount > 0) byCurrency[e.currency].in += e.signedAmount;
      else if (e.signedAmount < 0) byCurrency[e.currency].out += Math.abs(e.signedAmount);
      byCurrency[e.currency].net += e.signedAmount;
    }
    return {
      byCurrency,
      currencyCount: Object.keys(byCurrency).length,
      totalEntries: filtered.length,
    };
  }, [filtered]);

  const hasAnyFilter =
    tenantFilter !== "all" || typeFilter !== "all" || search.trim().length > 0 || Boolean(dateFrom) || Boolean(dateTo);

  function exportCsv() {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Entry ID", value: (e) => e.id },
        { key: "at", header: "Timestamp", value: (e) => new Date(e.at).toISOString() },
        { key: "type", header: "Type", value: (e) => TYPE_LABELS[e.type] },
        { key: "payoutId", header: "Payout ID", value: (e) => e.payoutId },
        { key: "reference", header: "Reference", value: (e) => e.reference },
        {
          key: "tenant",
          header: "Tenant",
          value: (e) => tenantNameMap.get(e.tenantId) ?? e.tenantId,
        },
        { key: "trader", header: "Trader", value: (e) => e.traderName },
        { key: "currency", header: "Currency", value: (e) => e.currency },
        { key: "signedAmount", header: "Signed Amount", value: (e) => e.signedAmount },
        { key: "fromStatus", header: "From Status", value: (e) => e.fromStatus ?? "" },
        { key: "toStatus", header: "To Status", value: (e) => e.toStatus ?? "" },
        { key: "actor", header: "Actor", value: (e) => e.actor },
        { key: "reason", header: "Reason", value: (e) => e.reason },
      ],
      `payout-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filtered.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "payout-ledger.csv_exported",
      target: "payout-ledger",
      severity: "info",
      detail: `Exported ${filtered.length} payout ledger entry(ies) to CSV.`,
    });
  }

  // 8 clean columns (full details accessible via the reactive Inspector Sheet)
  const columns: Column<PayoutLedgerEntry>[] = [
    {
      key: "at",
      header: "Time",
      cell: (e) => (
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {new Date(e.at).toLocaleDateString()}{" "}
          {new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </span>
      ),
      sortValue: (e) => e.at,
    },
    {
      key: "type",
      header: "Type",
      cell: (e) => (
        <Badge variant="outline" className={cn("text-[10px]", TYPE_BADGE_CLASSES[e.type])}>
          {TYPE_LABELS[e.type]}
        </Badge>
      ),
      sortValue: (e) => e.type,
    },
    {
      key: "reference",
      header: "Reference",
      cell: (e) => <span className="font-mono text-xs">{e.reference}</span>,
      sortValue: (e) => e.reference,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (e) => (
        <span className="text-sm font-medium">
          {tenantNameMap.get(e.tenantId) ?? e.tenantId}
        </span>
      ),
      sortValue: (e) => tenantNameMap.get(e.tenantId) ?? e.tenantId,
    },
    {
      key: "signedAmount",
      header: "Signed Amount",
      numeric: true,
      cell: (e) => (
        <span
          className={cn(
            "font-mono text-xs font-semibold tabular-nums",
            e.signedAmount > 0
              ? "text-emerald-700 dark:text-emerald-400"
              : e.signedAmount < 0
                ? "text-rose-700 dark:text-rose-400"
                : "text-muted-foreground",
          )}
        >
          {formatSignedAmount(e.signedAmount, e.currency)}
        </span>
      ),
      sortValue: (e) => e.signedAmount,
    },
    {
      key: "transition",
      header: "Transition",
      cell: (e) =>
        e.fromStatus ? (
          <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
            {e.fromStatus}
            <ArrowRight className="h-3 w-3 shrink-0 rtl:rotate-180" aria-hidden="true" />
            {e.toStatus ?? "—"}
          </span>
        ) : (
          <span className="font-mono text-xs text-muted-foreground">{e.toStatus ?? "—"}</span>
        ),
      sortValue: (e) => e.fromStatus ?? e.toStatus ?? "",
    },
    {
      key: "actor",
      header: "Actor",
      cell: (e) => <span className="text-xs">{e.actor}</span>,
      sortValue: (e) => e.actor,
    },
    {
      key: "actions",
      header: "",
      cell: (e) => (
        <div onClick={(ev) => ev.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Inspect ledger entry ${e.id}`}
            onClick={() => setInspectedId(e.id)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const resetFilters = () => {
    setTenantFilter("all");
    setTypeFilter("all");
    setSearch("");
    setDateFrom("");
    setDateTo("");
  };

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
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                Append-only · {entries.length} entr{entries.length === 1 ? "y" : "ies"}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Money-Movement Ledger
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Immutable journal of payout requests, approvals, holds, disbursements, failures, retries, and clawbacks — totaled per native currency.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("payout-operations")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Wallet className="h-3.5 w-3.5" /> Payout Ops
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

        {/* ══ ZONE 2: 4-Column Executive KPI Strip (computed from filtered rows) ══ */}
        <section
          aria-label="Filtered ledger metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Filtered Entries</span>
              <ScrollText className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {filteredTotals.totalEntries}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {filteredTotals.currencyCount} currenc{filteredTotals.currencyCount === 1 ? "y" : "ies"} · of {entries.length} total
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Net Movement</span>
              <TrendingUp className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <div className="mt-3 space-y-0.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-foreground">
              {Object.entries(filteredTotals.byCurrency).length === 0 ? (
                <span>—</span>
              ) : (
                Object.entries(filteredTotals.byCurrency)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([cur, bucket]) => <div key={cur}>{formatSignedAmount(bucket.net, cur)}</div>)
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Inflows minus outflows (no FX sum)
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Inflow</span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-3 space-y-0.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
              {Object.entries(filteredTotals.byCurrency).length === 0 ? (
                <span>—</span>
              ) : (
                Object.entries(filteredTotals.byCurrency)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([cur, bucket]) => <div key={cur}>+{formatCurrency(bucket.in, cur)}</div>)
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Requests &amp; positive adjustments
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Outflow</span>
              <ArrowDownRight className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="mt-3 space-y-0.5 font-mono text-xl font-semibold tracking-tight tabular-nums text-rose-700 dark:text-rose-400">
              {Object.entries(filteredTotals.byCurrency).length === 0 ? (
                <span>—</span>
              ) : (
                Object.entries(filteredTotals.byCurrency)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([cur, bucket]) => <div key={cur}>-{formatCurrency(bucket.out, cur)}</div>)
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Disbursements &amp; clawbacks
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Filters Toolbar ══ */}
        <Card className="border-border/80">
          <CardContent className="flex flex-wrap items-center gap-2.5 p-3.5">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search reference, trader, tenant, reason…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 ps-8 pe-8 text-xs"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                  className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <Select value={tenantFilter} onValueChange={setTenantFilter}>
              <SelectTrigger className="h-8 w-[165px] text-xs" aria-label="Filter by tenant">
                <SelectValue placeholder="All tenants" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All tenants</SelectItem>
                {tenants
                  .filter((t) => t.id !== "platform")
                  .map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="h-8 w-[145px] text-xs" aria-label="Filter by entry type">
                <SelectValue placeholder="All types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {(Object.keys(TYPE_LABELS) as PayoutLedgerEntryType[]).map((t) => (
                  <SelectItem key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                aria-label="Date from"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-8 w-[140px] text-xs"
              />
              <Input
                type="date"
                aria-label="Date to"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-8 w-[140px] text-xs"
              />
            </div>
            {hasAnyFilter ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="h-8 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" /> Reset
              </Button>
            ) : null}
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Ledger DataTable ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Ledger Entries ({filtered.length} / {entries.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="min-w-0 p-3.5">
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(e) => e.id}
              onRowClick={(e) => setInspectedId(e.id)}
              pageSize={25}
              emptyTitle="No ledger entries"
              emptyDescription="Adjust filters or trigger payout lifecycle actions to populate new entries."
            />
          </CardContent>
        </Card>

        <div className="rounded-lg border border-border/80 bg-muted/30 p-4 text-xs text-muted-foreground">
          <p className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
            <ScrollText className="h-3.5 w-3.5" /> Ledger guarantees
          </p>
          <ul className="list-inside list-disc space-y-1">
            <li>Append-only journal — entries are never mutated or removed.</li>
            <li>Signed amounts: positive inflows, negative outflows, and zero for non-monetary state transitions.</li>
            <li>Totals are strictly computed per native currency across the currently filtered slice.</li>
          </ul>
        </div>
      </PageContent>

      {/* Ledger Entry Detail Sheet */}
      <Sheet
        open={inspectedEntry !== null}
        onOpenChange={(o) => {
          if (!o) setInspectedId(null);
        }}
      >
        <SheetContent size="lg">
          {inspectedEntry ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2 font-mono text-base">
                  <span>{inspectedEntry.reference}</span>
                  <Badge
                    variant="outline"
                    className={cn("text-[10px]", TYPE_BADGE_CLASSES[inspectedEntry.type])}
                  >
                    {TYPE_LABELS[inspectedEntry.type]}
                  </Badge>
                  <DrawerCopyButton
                    value={inspectedEntry.reference}
                    label="Copy Ref"
                    toastTitle="Reference copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px]"
                  />
                </SheetTitle>
                <SheetDescription className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                  <span>Entry ID: {inspectedEntry.id}</span>
                  <DrawerCopyButton
                    value={inspectedEntry.id}
                    iconOnly
                    variant="ghost"
                    toastTitle="Entry ID copied"
                    className="h-5 w-5"
                  />
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-sm">
                <div className="rounded-lg border bg-muted/20 p-3.5">
                  <p className="text-xs text-muted-foreground">Signed Amount</p>
                  <p
                    className={cn(
                      "mt-1 font-mono text-2xl font-semibold tabular-nums",
                      inspectedEntry.signedAmount > 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : inspectedEntry.signedAmount < 0
                          ? "text-rose-700 dark:text-rose-400"
                          : "text-foreground",
                    )}
                  >
                    {formatSignedAmount(inspectedEntry.signedAmount, inspectedEntry.currency)}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-3.5 text-xs">
                  <div>
                    <p className="text-muted-foreground">Tenant</p>
                    <p className="mt-0.5 font-medium">
                      {tenantNameMap.get(inspectedEntry.tenantId) ?? inspectedEntry.tenantId}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Trader</p>
                    <p className="mt-0.5 font-medium">{inspectedEntry.traderName}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Currency</p>
                    <p className="mt-0.5 font-mono">{inspectedEntry.currency}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Actor</p>
                    <p className="mt-0.5 font-medium">{inspectedEntry.actor}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Timestamp</p>
                    <p className="mt-0.5 font-mono tabular-nums">
                      {new Date(inspectedEntry.at).toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Transition</p>
                    <p className="mt-0.5 inline-flex items-center gap-1 font-mono">
                      {inspectedEntry.fromStatus ? (
                        <>
                          {inspectedEntry.fromStatus}
                          <ArrowRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                          {inspectedEntry.toStatus ?? "—"}
                        </>
                      ) : (
                        inspectedEntry.toStatus ?? "—"
                      )}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border bg-card p-3.5 text-xs">
                  <p className="text-muted-foreground">Reason / Audit Detail</p>
                  <p className="mt-1 leading-relaxed text-foreground">{inspectedEntry.reason}</p>
                </div>
              </SheetBody>

              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setInspectedId(null)}>
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const payoutId = inspectedEntry.payoutId;
                    setInspectedId(null);
                    navigate("payout-detail", { payoutId });
                  }}
                >
                  <ExternalLink className="me-1.5 h-3.5 w-3.5" /> Open Payout Detail
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
