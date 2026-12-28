"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  DollarSign,
  Download,
  ExternalLink,
  Lock,
  PauseCircle,
  Share2,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency, payoutStatusTone } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { tradingAccounts } from "@/lib/platform/mock-data";
import { cn } from "@/lib/utils";

type AnomalyTab = "beneficiary" | "velocity" | "amount" | "split" | "instant";
type ScopeMode = "all" | "paid";

function getBeneficiaryKey(p: PlatformPayout): string {
  if (p.beneficiary) {
    if (p.beneficiary.walletAddress) return `crypto:${p.beneficiary.walletAddress}`;
    if (p.beneficiary.accountLast4) return `bank:${p.beneficiary.accountLast4}`;
    return `name:${p.beneficiary.name}`;
  }
  return `trader:${p.traderId}`;
}

function totalsByCurrency(rows: PlatformPayout[]): Array<[string, number]> {
  const map = new Map<string, number>();
  for (const p of rows) {
    map.set(p.currency, (map.get(p.currency) ?? 0) + p.amount);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function formatNativeTotals(totals: Array<[string, number]>): string {
  if (totals.length === 0) return "—";
  return totals.map(([cur, amt]) => formatCurrency(amt, cur)).join(" · ");
}

function primaryCurrencyValue(totals: Array<[string, number]>): number {
  return totals[0]?.[1] ?? 0;
}

interface BeneficiaryGroup {
  key: string;
  count: number;
  tenants: Set<string>;
  currencyTotals: Array<[string, number]>;
  payouts: PlatformPayout[];
}

interface VelocityAlert {
  traderId: string;
  traderName: string;
  tenantId: string;
  tenantName: string;
  count: number;
  limit: number;
  cadenceDays: number;
  currencyTotals: Array<[string, number]>;
  payouts: PlatformPayout[];
}

interface InstantWithdrawalRow {
  payout: PlatformPayout;
  daysSinceFunded: number | null;
  windowLabel: string;
}

const HOLDABLE_STATUSES = new Set(["pending", "approved", "processing"]);

export function PayoutAnomalyPage() {
  const { navigate, user } = usePlatform();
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

  const resolveTenantName = (tenantId: string, fallback?: string): string =>
    fallback ?? tenantNameMap.get(tenantId) ?? tenantId;

  const [scope, setScope] = useState<ScopeMode>("all");
  const [activeTab, setActiveTab] = useState<AnomalyTab>("beneficiary");
  const [selectedBeneficiary, setSelectedBeneficiary] = useState<BeneficiaryGroup | null>(null);
  const [holdTarget, setHoldTarget] = useState<PlatformPayout | null>(null);

  const scopedPayouts = useMemo(() => {
    if (scope === "paid") return payouts.filter((p) => p.status === "paid");
    return payouts.filter(
      (p) => p.status === "paid" || IN_FLIGHT_PAYOUT_STATUSES.includes(p.status),
    );
  }, [payouts, scope]);

  // Earliest funded account creation date per trader within tenant
  const fundedStartMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const acct of tradingAccounts) {
      if (acct.type !== "funded") continue;
      const key = `${acct.tenantId}:${acct.traderId}`;
      const ts = new Date(acct.createdAt).getTime();
      if (!Number.isFinite(ts)) continue;
      const prev = map.get(key);
      if (prev === undefined || ts < prev) map.set(key, ts);
    }
    return map;
  }, []);

  // 1. Cross-tenant same beneficiary
  const beneficiaryGroups = useMemo((): BeneficiaryGroup[] => {
    const groups = new Map<string, { payouts: PlatformPayout[]; tenants: Set<string> }>();
    for (const p of scopedPayouts) {
      const key = getBeneficiaryKey(p);
      const existing = groups.get(key) ?? { payouts: [], tenants: new Set<string>() };
      existing.payouts.push(p);
      existing.tenants.add(p.tenantId);
      groups.set(key, existing);
    }
    return [...groups.entries()]
      .filter(([, g]) => g.tenants.size > 1)
      .map(([key, g]) => ({
        key,
        count: g.payouts.length,
        tenants: g.tenants,
        currencyTotals: totalsByCurrency(g.payouts),
        payouts: g.payouts,
      }))
      .sort((a, b) => b.tenants.size - a.tenants.size || b.count - a.count);
  }, [scopedPayouts]);

  // 2. Velocity spikes using tenant policy velocityLimit & cadenceDays
  const velocityAlerts = useMemo((): VelocityAlert[] => {
    const byTrader = new Map<string, PlatformPayout[]>();
    for (const p of scopedPayouts) {
      const key = `${p.tenantId}:${p.traderId}`;
      const list = byTrader.get(key) ?? [];
      list.push(p);
      byTrader.set(key, list);
    }
    const alerts: VelocityAlert[] = [];
    for (const [key, list] of byTrader.entries()) {
      const first = list[0];
      const policy = policyStore.getEffectivePolicy(first.tenantId);
      const cadence = Math.max(1, policy.defaultCadenceDays);
      const limit = Math.max(1, policy.defaultVelocityLimit);
      const recent = list.filter((p) => payoutAgeDays(p.createdAt) <= cadence);
      if (recent.length >= limit) {
        alerts.push({
          traderId: key.split(":")[1] ?? first.traderId,
          traderName: first.traderName,
          tenantId: first.tenantId,
          tenantName: resolveTenantName(first.tenantId, first.tenantName),
          count: recent.length,
          limit,
          cadenceDays: cadence,
          currencyTotals: totalsByCurrency(recent),
          payouts: recent,
        });
      }
    }
    return alerts.sort((a, b) => b.count - a.count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedPayouts, policyStore.global, policyStore.overrides, tenantNameMap]);

  // 3. Amount outliers (per tenant, method, and native currency — guarded IQR)
  const amountOutliers = useMemo((): PlatformPayout[] => {
    const byKey = new Map<string, PlatformPayout[]>();
    for (const p of scopedPayouts) {
      const key = `${p.tenantId}:${p.method}:${p.currency}`;
      const list = byKey.get(key) ?? [];
      list.push(p);
      byKey.set(key, list);
    }
    const outliers: PlatformPayout[] = [];
    for (const list of byKey.values()) {
      if (list.length < 3) continue;
      const sorted = list.map((p) => p.amount).sort((a, b) => a - b);
      const q1 = sorted[Math.floor(sorted.length * 0.25)];
      const q3 = sorted[Math.floor(sorted.length * 0.75)];
      const iqr = q3 - q1;
      if (iqr <= 0) continue;
      const upper = q3 + 1.5 * iqr;
      for (const p of list) {
        if (p.amount > upper) outliers.push(p);
      }
    }
    return outliers.sort((a, b) => b.amount - a.amount);
  }, [scopedPayouts]);

  // 4. Profit-split outliers (per tenant — guarded IQR)
  const splitOutliers = useMemo((): PlatformPayout[] => {
    const byTenant = new Map<string, PlatformPayout[]>();
    for (const p of scopedPayouts) {
      const list = byTenant.get(p.tenantId) ?? [];
      list.push(p);
      byTenant.set(p.tenantId, list);
    }
    const outliers: PlatformPayout[] = [];
    for (const list of byTenant.values()) {
      if (list.length < 3) continue;
      const sorted = list.map((p) => p.profitSplit).sort((a, b) => a - b);
      const q1 = sorted[Math.floor(sorted.length * 0.25)];
      const q3 = sorted[Math.floor(sorted.length * 0.75)];
      const iqr = q3 - q1;
      if (iqr <= 0) continue;
      const upper = q3 + 1.5 * iqr;
      const lower = q1 - 1.5 * iqr;
      for (const p of list) {
        if (p.profitSplit > upper || p.profitSplit < lower) outliers.push(p);
      }
    }
    return outliers.sort(
      (a, b) => Math.abs(b.profitSplit - 80) - Math.abs(a.profitSplit - 80),
    );
  }, [scopedPayouts]);

  // 5. Instant withdrawals (true funded-account diff when available, labeled fallback otherwise)
  const instantWithdrawals = useMemo((): InstantWithdrawalRow[] => {
    const rows: InstantWithdrawalRow[] = [];
    for (const p of scopedPayouts) {
      const fundedTs = fundedStartMap.get(`${p.tenantId}:${p.traderId}`);
      const payoutTs = new Date(p.createdAt).getTime();
      if (fundedTs !== undefined && Number.isFinite(payoutTs)) {
        const diffDays = Math.max(0, Math.floor((payoutTs - fundedTs) / 86_400_000));
        if (diffDays <= 2) {
          rows.push({
            payout: p,
            daysSinceFunded: diffDays,
            windowLabel: `${diffDays}d after funded`,
          });
        }
      } else if (payoutAgeDays(p.createdAt) <= 2) {
        rows.push({
          payout: p,
          daysSinceFunded: null,
          windowLabel: `Recent request (${payoutAgeDays(p.createdAt)}d old, no funded date)`,
        });
      }
    }
    return rows.sort(
      (a, b) => (a.daysSinceFunded ?? 99) - (b.daysSinceFunded ?? 99),
    );
  }, [scopedPayouts, fundedStartMap]);

  const tabMeta: Array<{
    id: AnomalyTab;
    label: string;
    count: number;
    desc: string;
    icon: typeof Users;
  }> = [
    {
      id: "beneficiary",
      label: "Same Beneficiary",
      count: beneficiaryGroups.length,
      icon: Users,
      desc: "Normalized wallet, bank last-4, or beneficiary name receiving payouts across multiple tenant firms.",
    },
    {
      id: "velocity",
      label: "Velocity Spikes",
      count: velocityAlerts.length,
      icon: TrendingUp,
      desc: "Traders meeting or exceeding their tenant's policy velocity limit within the configured cadence window.",
    },
    {
      id: "amount",
      label: "Amount Outliers",
      count: amountOutliers.length,
      icon: DollarSign,
      desc: "Statistical outliers computed per tenant, rail method, and native currency (IQR > 0, n >= 3).",
    },
    {
      id: "split",
      label: "Split % Outliers",
      count: splitOutliers.length,
      icon: Share2,
      desc: "Profit-split percentages outside the tenant's 1.5x IQR fence (IQR > 0, n >= 3).",
    },
    {
      id: "instant",
      label: "Instant Withdrawals",
      count: instantWithdrawals.length,
      icon: AlertTriangle,
      desc: "Withdrawals initiated within 2 days of funded account creation (or recent ≤48h fallback if unlinked).",
    },
  ];

  const totalSignals = tabMeta.reduce((s, t) => s + t.count, 0);
  const activeMeta = tabMeta.find((t) => t.id === activeTab)!;

  function renderHoldButton(p: PlatformPayout) {
    if (!canApprove || !HOLDABLE_STATUSES.has(p.status)) return null;
    return (
      <Button
        size="sm"
        variant="outline"
        className="h-7 px-2 text-[10px] whitespace-nowrap"
        onClick={(e) => {
          e.stopPropagation();
          setHoldTarget(p);
        }}
      >
        <PauseCircle className="me-1 h-3 w-3" /> Hold
      </Button>
    );
  }

  function handleExportCsv() {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (activeTab === "beneficiary") {
      if (beneficiaryGroups.length === 0) return;
      exportToCsv(
        beneficiaryGroups,
        [
          { key: "beneficiary", header: "Beneficiary", value: (g) => g.key },
          { key: "tenants", header: "Tenant Count", value: (g) => g.tenants.size },
          {
            key: "tenantNames",
            header: "Tenant Names",
            value: (g) =>
              [...g.tenants].map((id) => resolveTenantName(id)).join(" | "),
          },
          { key: "payouts", header: "Payouts", value: (g) => g.count },
          {
            key: "amounts",
            header: "Totals (Native Currency)",
            value: (g) => formatNativeTotals(g.currencyTotals),
          },
        ],
        `anomaly-beneficiary-${dateStamp}.csv`,
      );
      recordAudit({
        actor: user.name,
        action: "payout.anomaly.exported",
        target: "payout-anomaly:beneficiary",
        severity: "info",
        detail: `Exported ${beneficiaryGroups.length} shared beneficiary anomaly group(s) (scope: ${scope}).`,
      });
    } else if (activeTab === "velocity") {
      if (velocityAlerts.length === 0) return;
      exportToCsv(
        velocityAlerts,
        [
          { key: "trader", header: "Trader", value: (a) => a.traderName },
          { key: "tenant", header: "Tenant", value: (a) => a.tenantName },
          { key: "count", header: "Payouts in Cadence", value: (a) => a.count },
          { key: "limit", header: "Policy Limit", value: (a) => a.limit },
          { key: "cadenceDays", header: "Cadence (days)", value: (a) => a.cadenceDays },
          {
            key: "amounts",
            header: "Totals (Native Currency)",
            value: (a) => formatNativeTotals(a.currencyTotals),
          },
        ],
        `anomaly-velocity-${dateStamp}.csv`,
      );
      recordAudit({
        actor: user.name,
        action: "payout.anomaly.exported",
        target: "payout-anomaly:velocity",
        severity: "info",
        detail: `Exported ${velocityAlerts.length} velocity spike alert records (scope: ${scope}).`,
      });
    } else if (activeTab === "amount") {
      if (amountOutliers.length === 0) return;
      exportToCsv(
        amountOutliers,
        [
          { key: "reference", header: "Reference", value: (p) => p.reference },
          { key: "tenant", header: "Tenant", value: (p) => resolveTenantName(p.tenantId, p.tenantName) },
          { key: "trader", header: "Trader", value: (p) => p.traderName },
          { key: "method", header: "Method", value: (p) => p.method },
          { key: "status", header: "Status", value: (p) => p.status },
          { key: "amount", header: "Amount", value: (p) => p.amount },
          { key: "currency", header: "Currency", value: (p) => p.currency },
        ],
        `anomaly-amount-${dateStamp}.csv`,
      );
      recordAudit({
        actor: user.name,
        action: "payout.anomaly.exported",
        target: "payout-anomaly:amount",
        severity: "info",
        detail: `Exported ${amountOutliers.length} amount outlier(s) (scope: ${scope}).`,
      });
    } else if (activeTab === "split") {
      if (splitOutliers.length === 0) return;
      exportToCsv(
        splitOutliers,
        [
          { key: "reference", header: "Reference", value: (p) => p.reference },
          { key: "tenant", header: "Tenant", value: (p) => resolveTenantName(p.tenantId, p.tenantName) },
          { key: "trader", header: "Trader", value: (p) => p.traderName },
          { key: "status", header: "Status", value: (p) => p.status },
          { key: "profitSplit", header: "Profit Split %", value: (p) => p.profitSplit },
          { key: "amount", header: "Amount", value: (p) => p.amount },
          { key: "currency", header: "Currency", value: (p) => p.currency },
        ],
        `anomaly-split-${dateStamp}.csv`,
      );
      recordAudit({
        actor: user.name,
        action: "payout.anomaly.exported",
        target: "payout-anomaly:split",
        severity: "info",
        detail: `Exported ${splitOutliers.length} profit-split outlier(s) (scope: ${scope}).`,
      });
    } else {
      if (instantWithdrawals.length === 0) return;
      exportToCsv(
        instantWithdrawals,
        [
          { key: "reference", header: "Reference", value: (r) => r.payout.reference },
          { key: "tenant", header: "Tenant", value: (r) => resolveTenantName(r.payout.tenantId, r.payout.tenantName) },
          { key: "trader", header: "Trader", value: (r) => r.payout.traderName },
          { key: "status", header: "Status", value: (r) => r.payout.status },
          { key: "window", header: "Window", value: (r) => r.windowLabel },
          { key: "amount", header: "Amount", value: (r) => r.payout.amount },
          { key: "currency", header: "Currency", value: (r) => r.payout.currency },
        ],
        `anomaly-instant-${dateStamp}.csv`,
      );
      recordAudit({
        actor: user.name,
        action: "payout.anomaly.exported",
        target: "payout-anomaly:instant",
        severity: "info",
        detail: `Exported ${instantWithdrawals.length} instant withdrawal alert records (scope: ${scope}).`,
      });
    }
  }

  const beneficiaryCols: Column<BeneficiaryGroup>[] = [
    {
      key: "key",
      header: "Beneficiary",
      cell: (g) => <span className="font-mono text-xs font-medium">{g.key}</span>,
      sortValue: (g) => g.key,
    },
    {
      key: "tenants",
      header: "Tenants",
      numeric: true,
      cell: (g) => <span className="font-mono text-sm font-semibold tabular-nums">{g.tenants.size}</span>,
      sortValue: (g) => g.tenants.size,
    },
    {
      key: "tenantList",
      header: "Tenant Names",
      cell: (g) => (
        <span className="text-xs text-muted-foreground">
          {[...g.tenants].map((id) => resolveTenantName(id)).join(", ")}
        </span>
      ),
      sortValue: (g) => [...g.tenants].map((id) => resolveTenantName(id)).join(", "),
    },
    {
      key: "count",
      header: "Payouts",
      numeric: true,
      cell: (g) => <span className="font-mono text-sm tabular-nums">{g.count}</span>,
      sortValue: (g) => g.count,
    },
    {
      key: "totalAmount",
      header: "Native Totals",
      numeric: true,
      cell: (g) => (
        <span className="font-mono text-xs font-medium tabular-nums">
          {formatNativeTotals(g.currencyTotals)}
        </span>
      ),
      sortValue: (g) => primaryCurrencyValue(g.currencyTotals),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (g) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[10px] whitespace-nowrap"
            onClick={() => setSelectedBeneficiary(g)}
          >
            <ExternalLink className="me-1 h-3 w-3" /> Inspect
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[10px] whitespace-nowrap"
            onClick={() => navigate("fraud-consortium")}
          >
            <ShieldAlert className="me-1 h-3 w-3" /> Consortium
          </Button>
        </div>
      ),
    },
  ];

  const velocityCols: Column<VelocityAlert>[] = [
    {
      key: "trader",
      header: "Trader",
      cell: (a) => <span className="text-sm font-medium">{a.traderName}</span>,
      sortValue: (a) => a.traderName,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (a) => <span className="text-sm">{a.tenantName}</span>,
      sortValue: (a) => a.tenantName,
    },
    {
      key: "count",
      header: "Count / Limit",
      numeric: true,
      cell: (a) => (
        <span className="font-mono text-sm font-semibold tabular-nums text-rose-600 dark:text-rose-400">
          {a.count} / {a.limit} ({a.cadenceDays}d)
        </span>
      ),
      sortValue: (a) => a.count,
    },
    {
      key: "amount",
      header: "Native Totals",
      numeric: true,
      cell: (a) => (
        <span className="font-mono text-xs tabular-nums">
          {formatNativeTotals(a.currencyTotals)}
        </span>
      ),
      sortValue: (a) => primaryCurrencyValue(a.currencyTotals),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (a) => {
        const holdable = a.payouts.find((p) => HOLDABLE_STATUSES.has(p.status));
        return (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {holdable && canApprove ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[10px] whitespace-nowrap"
                onClick={() => setHoldTarget(holdable)}
              >
                <PauseCircle className="me-1 h-3 w-3" /> Hold Latest
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[10px] whitespace-nowrap"
              onClick={() => navigate("tenant-detail", { id: a.tenantId })}
            >
              <ExternalLink className="me-1 h-3 w-3" /> Tenant
            </Button>
          </div>
        );
      },
    },
  ];

  const amountCols: Column<PlatformPayout>[] = [
    {
      key: "reference",
      header: "Reference",
      cell: (p) => <span className="font-mono text-xs font-medium">{p.reference}</span>,
      sortValue: (p) => p.reference,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (p) => <span className="text-sm">{resolveTenantName(p.tenantId, p.tenantName)}</span>,
      sortValue: (p) => resolveTenantName(p.tenantId, p.tenantName),
    },
    {
      key: "trader",
      header: "Trader",
      cell: (p) => <span className="text-sm">{p.traderName}</span>,
      sortValue: (p) => p.traderName,
    },
    {
      key: "method",
      header: "Method",
      cell: (p) => <Badge variant="secondary" className="text-[10px]">{p.method}</Badge>,
      sortValue: (p) => p.method,
    },
    {
      key: "status",
      header: "Status",
      cell: (p) => <StatusBadge tone={payoutStatusTone(p.status)}>{p.status}</StatusBadge>,
      sortValue: (p) => p.status,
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
      key: "actions",
      header: "Actions",
      cell: (p) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {renderHoldButton(p)}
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
  ];

  const splitCols: Column<PlatformPayout>[] = [
    {
      key: "reference",
      header: "Reference",
      cell: (p) => <span className="font-mono text-xs font-medium">{p.reference}</span>,
      sortValue: (p) => p.reference,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (p) => <span className="text-sm">{resolveTenantName(p.tenantId, p.tenantName)}</span>,
      sortValue: (p) => resolveTenantName(p.tenantId, p.tenantName),
    },
    {
      key: "trader",
      header: "Trader",
      cell: (p) => <span className="text-sm">{p.traderName}</span>,
      sortValue: (p) => p.traderName,
    },
    {
      key: "status",
      header: "Status",
      cell: (p) => <StatusBadge tone={payoutStatusTone(p.status)}>{p.status}</StatusBadge>,
      sortValue: (p) => p.status,
    },
    {
      key: "profitSplit",
      header: "Profit Split %",
      numeric: true,
      cell: (p) => (
        <span className="font-mono text-sm font-semibold tabular-nums text-rose-600 dark:text-rose-400">
          {p.profitSplit}%
        </span>
      ),
      sortValue: (p) => p.profitSplit,
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      cell: (p) => (
        <span className="font-mono text-xs tabular-nums">
          {formatCurrency(p.amount, p.currency)}
        </span>
      ),
      sortValue: (p) => p.amount,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (p) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {renderHoldButton(p)}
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
  ];

  const instantCols: Column<InstantWithdrawalRow>[] = [
    {
      key: "reference",
      header: "Reference",
      cell: (r) => <span className="font-mono text-xs font-medium">{r.payout.reference}</span>,
      sortValue: (r) => r.payout.reference,
    },
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => (
        <span className="text-sm">{resolveTenantName(r.payout.tenantId, r.payout.tenantName)}</span>
      ),
      sortValue: (r) => resolveTenantName(r.payout.tenantId, r.payout.tenantName),
    },
    {
      key: "trader",
      header: "Trader",
      cell: (r) => <span className="text-sm">{r.payout.traderName}</span>,
      sortValue: (r) => r.payout.traderName,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <StatusBadge tone={payoutStatusTone(r.payout.status)}>{r.payout.status}</StatusBadge>
      ),
      sortValue: (r) => r.payout.status,
    },
    {
      key: "window",
      header: "Withdrawal Window",
      cell: (r) => (
        <span
          className={cn(
            "font-mono text-xs tabular-nums",
            r.daysSinceFunded !== null
              ? "font-semibold text-rose-600 dark:text-rose-400"
              : "text-amber-700 dark:text-amber-400",
          )}
        >
          {r.windowLabel}
        </span>
      ),
      sortValue: (r) => r.daysSinceFunded ?? payoutAgeDays(r.payout.createdAt) + 100,
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-sm tabular-nums">
          {formatCurrency(r.payout.amount, r.payout.currency)}
        </span>
      ),
      sortValue: (r) => r.payout.amount,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {renderHoldButton(r.payout)}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[10px] whitespace-nowrap"
            onClick={() => navigate("payout-detail", { payoutId: r.payout.id })}
          >
            <ExternalLink className="me-1 h-3 w-3" /> Inspect
          </Button>
        </div>
      ),
    },
  ];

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
                  totalSignals > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    totalSignals > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {totalSignals > 0
                  ? `${totalSignals} active anomaly signal${totalSignals === 1 ? "" : "s"}`
                  : "No active anomalies"}
              </span>
              {!canApprove ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Payout Anomaly Review Board
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Cross-tenant payout anomaly signals for shared beneficiaries, policy velocity spikes, native-currency amount outliers, profit-split outliers, and instant withdrawals.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={activeMeta.count === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("fraud-consortium")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Open Fraud Consortium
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
          aria-label="Payout anomaly summary metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setActiveTab("beneficiary")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              activeTab === "beneficiary"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Shared Beneficiaries
              </span>
              <Users
                className={cn(
                  "h-4 w-4 shrink-0",
                  beneficiaryGroups.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {beneficiaryGroups.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Matched across 2+ tenant firms
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("velocity")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              activeTab === "velocity"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Velocity Spikes
              </span>
              <TrendingUp
                className={cn(
                  "h-4 w-4 shrink-0",
                  velocityAlerts.length > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {velocityAlerts.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Using per-tenant policy cadence &amp; limits
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("amount")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              activeTab === "amount" || activeTab === "split"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Statistical Outliers
              </span>
              <DollarSign
                className={cn(
                  "h-4 w-4 shrink-0",
                  amountOutliers.length + splitOutliers.length > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {amountOutliers.length + splitOutliers.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {amountOutliers.length} amount · {splitOutliers.length} split % IQR
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("instant")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              activeTab === "instant"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Instant Withdrawals
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  instantWithdrawals.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-muted-foreground",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {instantWithdrawals.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Within 48h window ({scopedPayouts.length} rows scanned)
            </p>
          </button>
        </section>

        {/* ══ Scope Toggle ══ */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
            <Button
              size="sm"
              variant={scope === "all" ? "default" : "ghost"}
              className="h-7 px-3 text-xs"
              onClick={() => setScope("all")}
            >
              In-Flight + Paid
            </Button>
            <Button
              size="sm"
              variant={scope === "paid" ? "default" : "ghost"}
              className="h-7 px-3 text-xs"
              onClick={() => setScope("paid")}
            >
              Paid Only
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Scanning <span className="font-mono font-medium tabular-nums text-foreground">{scopedPayouts.length}</span> payout records across native currencies
          </p>
        </div>

        {/* ══ Anomaly Category Tabs ══ */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as AnomalyTab)}>
          <div className="overflow-x-auto pb-1">
            <TabsList className="w-max min-w-full justify-start sm:w-auto">
              {tabMeta.map((t) => (
                <TabsTrigger key={t.id} value={t.id} className="gap-1.5 text-xs whitespace-nowrap">
                  <t.icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                  <Badge variant="secondary" className="px-1.5 py-0 font-mono text-[10px] tabular-nums">
                    {t.count}
                  </Badge>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <Card className="mt-3 overflow-hidden border-border/80">
            <CardHeader className="border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <activeMeta.icon className="h-4 w-4 text-muted-foreground" />
                <p className="text-xs text-muted-foreground">{activeMeta.desc}</p>
              </div>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <TabsContent value="beneficiary" className="m-0">
                <DataTable
                  columns={beneficiaryCols}
                  data={beneficiaryGroups}
                  rowKey={(g) => g.key}
                  onRowClick={(g) => setSelectedBeneficiary(g)}
                  pageSize={20}
                  emptyTitle="No cross-tenant beneficiaries"
                  emptyDescription="No normalized beneficiary appears across multiple tenant firms in this scope."
                />
              </TabsContent>
              <TabsContent value="velocity" className="m-0">
                <DataTable
                  columns={velocityCols}
                  data={velocityAlerts}
                  rowKey={(a) => `${a.tenantId}:${a.traderId}`}
                  onRowClick={(a) => navigate("tenant-detail", { id: a.tenantId })}
                  pageSize={20}
                  emptyTitle="No velocity spikes"
                  emptyDescription="No trader meets or exceeds their tenant policy velocity limit in this cadence window."
                />
              </TabsContent>
              <TabsContent value="amount" className="m-0">
                <DataTable
                  columns={amountCols}
                  data={amountOutliers}
                  rowKey={(p) => p.id}
                  onRowClick={(p) => navigate("payout-detail", { payoutId: p.id })}
                  pageSize={20}
                  emptyTitle="No amount outliers"
                  emptyDescription="No payouts exceed the native-currency IQR upper fence (Q3 + 1.5 * IQR)."
                />
              </TabsContent>
              <TabsContent value="split" className="m-0">
                <DataTable
                  columns={splitCols}
                  data={splitOutliers}
                  rowKey={(p) => p.id}
                  onRowClick={(p) => navigate("payout-detail", { payoutId: p.id })}
                  pageSize={20}
                  emptyTitle="No split % outliers"
                  emptyDescription="No payouts fall outside the tenant profit-split IQR fence."
                />
              </TabsContent>
              <TabsContent value="instant" className="m-0">
                <DataTable
                  columns={instantCols}
                  data={instantWithdrawals}
                  rowKey={(r) => r.payout.id}
                  onRowClick={(r) => navigate("payout-detail", { payoutId: r.payout.id })}
                  pageSize={20}
                  emptyTitle="No instant withdrawals"
                  emptyDescription="No payouts match the 48-hour post-funded or recent fallback window."
                />
              </TabsContent>
            </CardContent>
          </Card>
        </Tabs>

        <div className="rounded-lg border border-border/70 bg-muted/40 p-4 text-xs text-muted-foreground">
          <p className="mb-1.5 flex items-center gap-1.5 font-medium text-foreground">
            <Share2 className="h-4 w-4" /> Detection Methodology
          </p>
          <ul className="list-disc list-inside space-y-1">
            <li><strong>Same beneficiary:</strong> Groups by crypto wallet, bank last-4, or beneficiary name and flags matches across 2+ tenants.</li>
            <li><strong>Velocity spikes:</strong> Evaluates each trader against their tenant&apos;s effective <code>velocityLimit</code> and <code>cadenceDays</code> from Payout Policy Console.</li>
            <li><strong>Amount &amp; split outliers:</strong> IQR fences are strictly grouped per native currency (never mixing USD and GBP) and require n &gt;= 3 and IQR &gt; 0.</li>
            <li><strong>Instant withdrawals:</strong> Compares payout request timestamp against the trader&apos;s earliest funded account timestamp; unlinked records fall back to age &lt;= 2d with an explicit label.</li>
          </ul>
        </div>
      </PageContent>

      {/* Shared Beneficiary Sheet */}
      <Sheet
        open={selectedBeneficiary !== null}
        onOpenChange={(open) => !open && setSelectedBeneficiary(null)}
      >
        <SheetContent size="lg">
          {selectedBeneficiary && (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle className="break-all font-mono text-sm">
                    {selectedBeneficiary.key}
                  </SheetTitle>
                  <DrawerCopyButton
                    value={selectedBeneficiary.key}
                    label="Copy"
                    toastTitle="Beneficiary key copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px]"
                  />
                </div>
                <SheetDescription>
                  {selectedBeneficiary.count} payouts across {selectedBeneficiary.tenants.size} tenants ·{" "}
                  {formatNativeTotals(selectedBeneficiary.currencyTotals)}
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-2.5">
                {selectedBeneficiary.payouts.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/80 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-mono font-semibold">{p.reference}</p>
                        <StatusBadge tone={payoutStatusTone(p.status)}>{p.status}</StatusBadge>
                      </div>
                      <p className="mt-0.5 text-muted-foreground">
                        {resolveTenantName(p.tenantId, p.tenantName)} · {p.traderName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-medium tabular-nums">
                        {formatCurrency(p.amount, p.currency)}
                      </span>
                      {canApprove && HOLDABLE_STATUSES.has(p.status) ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-[10px]"
                          onClick={() => setHoldTarget(p)}
                        >
                          <PauseCircle className="me-1 h-3 w-3" /> Hold
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-[10px]"
                        onClick={() => {
                          setSelectedBeneficiary(null);
                          navigate("payout-detail", { payoutId: p.id });
                        }}
                      >
                        <ExternalLink className="me-1 h-3 w-3" /> Inspect
                      </Button>
                    </div>
                  </div>
                ))}
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedBeneficiary(null)}>
                  Close
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedBeneficiary(null);
                    navigate("fraud-consortium");
                  }}
                >
                  <ShieldAlert className="me-1.5 h-3.5 w-3.5" />
                  Open Fraud Consortium Shield
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Guarded Compliance Hold Dialog */}
      <SensitiveActionDialog
        open={holdTarget !== null}
        onOpenChange={(open) => {
          if (!open) setHoldTarget(null);
        }}
        actionKey="payout.compliance_hold"
        title={
          holdTarget
            ? `Place compliance hold on ${holdTarget.reference}`
            : "Place compliance hold"
        }
        consequence={
          holdTarget
            ? `Freezes ${formatCurrency(holdTarget.amount, holdTarget.currency)} for ${holdTarget.traderName} pending anomaly investigation.`
            : "Freezes the selected payout pending investigation."
        }
        blastRadius={[
          "Moves the payout into the Compliance Hold Queue immediately.",
          "Blocks rail execution until compliance evidence is cleared and released.",
          "Writes an immutable entry to the Platform Audit Log and payout ledger.",
        ]}
        tenantId={holdTarget?.tenantId}
        requireReason
        onExecute={(reason) => {
          if (!holdTarget) return;
          const res = holdPayout(holdTarget.id, user.name, reason);
          if (res.ok) {
            toast({
              title: `Compliance hold placed — ${holdTarget.reference}`,
              description: `${formatCurrency(holdTarget.amount, holdTarget.currency)} frozen for investigation.`,
            });
          } else {
            throw new Error(res.error ?? "Unable to place hold from current payout status.");
          }
        }}
      />
    </Page>
  );
}
