"use client";

import * as React from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import { getTenantAffiliates, affiliateCampaigns, type Affiliate, type AffiliateCampaign } from "@/lib/platform/mock-data";
import { payCommission, useAffiliatePayouts } from "@/modules/affiliates/affiliate-payouts-store";
import {
  decideAffiliateWithdrawal,
  updateIbTierConfig,
  updateSelfReferralStatus,
  useAffiliateIbState,
  type AffiliateWithdrawalRequest,
  type CommissionModel,
  type IbTierConfig,
  type SelfReferralFraudAlert,
} from "@/modules/affiliates/affiliate-ib-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { demoAffiliateKpisSchema, type DemoAffiliateKpi } from "@/lib/platform/validation";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, campaignStatusTone, formatCurrency, formatCompact } from "@/components/platform/status";
import { AreaSeries } from "@/components/platform/charts";
import { EmptyState } from "@/components/platform/guards";
import {
  Megaphone,
  Users,
  UserCheck,
  UserPlus,
  Share2,
  Target,
  Percent,
  DollarSign,
  Clock,
  Download,
  LineChart,
  TrendingUp,
  Award,
  MousePointerClick,
  Plus,
  X,
  GitFork,
  ShieldAlert,
  SlidersHorizontal,
  CheckCircle2,
  PauseCircle,
  XCircle,
  ChevronRight,
  ChevronDown,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { toast } from "@/hooks/use-toast";

const tierTone = (tier: string) =>
  tier === "platinum" ? "info" :
  tier === "gold" ? "warning" :
  tier === "silver" ? "muted" : "default";

function affiliateStatusTone(status: string) {
  if (status === "active") return "success" as const;
  if (status === "pending") return "warning" as const;
  return "danger" as const;
}

/* ---------------------------------------------------------------- */
/* Overview page                                                    */
/* ---------------------------------------------------------------- */

export function AffiliatesOverviewPage() {
  const { runtime, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const aff = getTenantAffiliates(tid);
  const active = aff.filter((a) => a.status === "active").length;
  const conversions = aff.reduce((s, a) => s + a.conversions, 0);
  const earned = aff.reduce((s, a) => s + a.commissionEarned, 0);
  const campaigns = affiliateCampaigns.filter((c) => c.tenantId === tid).slice(0, 5);

  const handleExport = () => {
    exportToCsv(
      aff,
      [
        { key: "name", header: "Affiliate", value: (a) => a.name },
        { key: "email", header: "Email", value: (a) => a.email },
        { key: "code", header: "Code", value: (a) => a.code },
        { key: "tier", header: "Tier", value: (a) => a.tier },
        { key: "referrals", header: "Referrals", value: (a) => a.referrals },
        { key: "activeReferrals", header: "Active Referrals", value: (a) => a.activeReferrals },
        { key: "conversions", header: "Conversions", value: (a) => a.conversions },
        { key: "commissionEarned", header: "Commission Earned", value: (a) => a.commissionEarned },
        { key: "commissionPending", header: "Commission Pending", value: (a) => a.commissionPending },
        { key: "status", header: "Status", value: (a) => a.status },
      ],
      `affiliates-overview-${Date.now()}.csv`,
    );
  };

  return (
    <Page>
      <PageHeader
        title="Affiliates"
        description={`Affiliate partners, campaigns, and commission performance for ${tenant.branding.name}.`}
        icon={Megaphone}
        actions={
          <Button
            size="sm"
            variant="outline"
            className="whitespace-nowrap"
            onClick={handleExport}
          >
            <Download className="mr-1 h-4 w-4" /> Export
          </Button>
        }
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Total Affiliates" value={aff.length} icon={Users} />
          <MetricCard label="Active" value={active} icon={Megaphone} tone="positive" />
          <MetricCard label="Conversions" value={formatCompact(conversions)} icon={Target} delta={6} tone="positive" />
          <MetricCard label="Commission Earned" value={formatCurrency(earned, currency)} icon={DollarSign} delta={11} tone="positive" />
        </div>

        <div className="rounded-lg border bg-card p-4">
          <p className="mb-2 text-sm font-medium">Commission trend (12 mo)</p>
          <AreaSeries
            data={[
              "Jan", "Feb", "Mar", "Apr", "May", "Jun",
              "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
            ].map((m, i) => ({ date: m, value: Math.round(earned / 12 * (0.7 + 0.5 * Math.sin(i / 2) + i * 0.04)) }))}
            xKey="date"
            yKey="value"
            color="#b45309"
            formatValue={(v) => formatCurrency(v, currency)}
          />
        </div>

        <div className="rounded-lg border bg-card p-4">
          <p className="mb-3 text-sm font-medium">Recent Campaigns</p>
          <DataTable
            columns={[
              { key: "name", header: "Campaign", cell: (c) => <span className="font-medium">{c.name}</span>, sortValue: (c) => c.name },
              { key: "affiliate", header: "Affiliate", cell: (c) => c.affiliateName, sortValue: (c) => c.affiliateName },
              { key: "clicks", header: "Clicks", cell: (c) => <span className="tabular-nums">{formatCompact(c.clicks)}</span>, sortValue: (c) => c.clicks, numeric: true },
              { key: "signups", header: "Signups", cell: (c) => <span className="tabular-nums">{c.signups}</span>, sortValue: (c) => c.signups, numeric: true },
              { key: "conversions", header: "Conv.", cell: (c) => <span className="tabular-nums">{c.conversions}</span>, sortValue: (c) => c.conversions, numeric: true },
              { key: "revenue", header: "Revenue", cell: (c) => <span className="font-medium tabular-nums">{formatCurrency(c.revenue, currency)}</span>, sortValue: (c) => c.revenue, numeric: true },
              {
                key: "status",
                header: "Status",
                cell: (c) => <StatusBadge tone={campaignStatusTone(c.status)}>{c.status}</StatusBadge>,
                sortValue: (c) => c.status,
              },
            ]}
            data={campaigns}
            rowKey={(c) => c.id}
            searchableText={(c) => `${c.name} ${c.affiliateName} ${c.status}`}
            searchPlaceholder="Search campaigns…"
            emptyTitle="No campaigns match"
            emptyDescription="Adjust your search, or create a campaign to start driving traffic."
            pageSize={5}
          />
        </div>
      </PageContent>
    </Page>
  );
}

/* ---------------------------------------------------------------- */
/* Affiliates list page                                             */
/* ---------------------------------------------------------------- */

export function AffiliatesListPage() {
  const { runtime, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = runtime.user?.name ?? "Affiliate Ops";
  const canConfigureAffiliates = hasPermission(runtime.user, "affiliate.configure");
  const aff = getTenantAffiliates(tid);
  const ibState = useAffiliateIbState();

  // PRD §4.18 affiliate lifecycle (approve / suspend / commission rate)
  // lives in session state so the table reflects each decision instantly.
  const [statusOverrides, setStatusOverrides] = React.useState<Record<string, Affiliate["status"]>>({});
  const [rates, setRates] = React.useState<Record<string, number>>({});
  const [rateTarget, setRateTarget] = React.useState<Affiliate | null>(null);
  const [suspendTarget, setSuspendTarget] = React.useState<Affiliate | null>(null);
  const [rateValue, setRateValue] = React.useState("25");
  const [editingTier, setEditingTier] = React.useState<IbTierConfig | null>(null);
  const [expandedMasters, setExpandedMasters] = React.useState<Record<string, boolean>>({
    "ib-master-1": true,
    "ib-master-2": true,
  });
  const [expandedSubs, setExpandedSubs] = React.useState<Record<string, boolean>>({
    "ib-sub-1": true,
  });

  const openFraudAlerts = ibState.fraudAlerts.filter((f) => f.status !== "cleared");
  const openFraudCount = ibState.fraudAlerts.filter(
    (f) => f.status === "open" || f.status === "investigating",
  ).length;

  const items = aff.map((a) => ({ ...a, status: statusOverrides[a.id] ?? a.status }));

  const approve = (a: Affiliate) => {
    setStatusOverrides((prev) => ({ ...prev, [a.id]: "active" }));
    toast({ title: "Affiliate approved", description: `${a.name} can now refer traders and earn commission.` });
  };
  const suspend = (a: Affiliate) => {
    setStatusOverrides((prev) => ({ ...prev, [a.id]: "suspended" }));
    toast({ title: "Affiliate suspended", description: `${a.name}'s links are disabled and payouts are held.`, variant: "destructive" });
  };
  const saveRate = () => {
    if (!rateTarget) return;
    const pct = Math.min(60, Math.max(0, Number(rateValue) || 0));
    setRates((prev) => ({ ...prev, [rateTarget.id]: pct }));
    toast({ title: "Commission rate updated", description: `${rateTarget.name} → ${pct}% of generated revenue.` });
    setRateTarget(null);
  };

  const columns: Column<Affiliate>[] = [
    { key: "name", header: "Name", cell: (a) => <span className="font-medium">{a.name}</span>, sortValue: (a) => a.name },
    { key: "code", header: "Code", cell: (a) => <span className="font-mono text-xs">{a.code}</span>, sortValue: (a) => a.code },
    {
      key: "tier",
      header: "Tier",
      cell: (a) => <StatusBadge tone={tierTone(a.tier)} className="capitalize">{a.tier}</StatusBadge>,
      sortValue: (a) => a.tier,
    },
    { key: "referrals", header: "Referrals", cell: (a) => <span className="tabular-nums">{a.referrals}</span>, sortValue: (a) => a.referrals, numeric: true },
    { key: "conversions", header: "Conversions", cell: (a) => <span className="tabular-nums">{a.conversions}</span>, sortValue: (a) => a.conversions, numeric: true },
    {
      key: "commission",
      header: "Commission Earned",
      cell: (a) => <span className="font-medium tabular-nums">{formatCurrency(a.commissionEarned, currency)}</span>,
      sortValue: (a) => a.commissionEarned,
      numeric: true,
    },
    {
      key: "rate",
      header: "Rate",
      cell: (a) =>
        canConfigureAffiliates ? (
          <button
            type="button"
            className="rounded-md bg-surface-container px-2 py-0.5 text-xs font-semibold tabular-nums hover:bg-surface-container-high"
            onClick={() => { setRateTarget(a); setRateValue(String(rates[a.id] ?? 25)); }}
          >
            {rates[a.id] ?? 25}%
          </button>
        ) : (
          <span className="text-xs font-semibold tabular-nums text-foreground">
            {rates[a.id] ?? 25}%
          </span>
        ),
      sortValue: (a) => rates[a.id] ?? 25,
    },
    {
      key: "status",
      header: "Status",
      cell: (a) => <StatusBadge tone={affiliateStatusTone(a.status)} className="capitalize">{a.status}</StatusBadge>,
      sortValue: (a) => a.status,
    },
    ...(canConfigureAffiliates
      ? [
          {
            key: "actions",
            header: "",
            cell: (a: Affiliate) => (
              <div className="flex items-center justify-end gap-1.5">
                {a.status !== "active" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 whitespace-nowrap px-2 text-xs"
                    onClick={() => approve(a)}
                  >
                    Approve
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 whitespace-nowrap px-2 text-xs text-rose-600 hover:text-rose-700"
                    onClick={() => setSuspendTarget(a)}
                  >
                    Suspend
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : []),
  ];

  const handleSaveTier = () => {
    if (!editingTier) return;
    const cleanLabel =
      editingTier.label.trim() ||
      `${editingTier.id.charAt(0).toUpperCase()}${editingTier.id.slice(1)} Tier`;
    const cleanMinConv = Math.max(0, Math.round(Number(editingTier.minMonthlyConversions) || 0));
    const cleanWindow = Math.max(1, Math.min(90, Math.round(Number(editingTier.payoutWindowDays) || 7)));
    updateIbTierConfig(
      editingTier.id,
      {
        label: cleanLabel,
        model: editingTier.model,
        cpaUsd: Math.max(0, Number(editingTier.cpaUsd) || 0),
        recurringRevSharePct: Math.min(60, Math.max(0, Number(editingTier.recurringRevSharePct) || 0)),
        subIbOverridePct: Math.min(25, Math.max(0, Number(editingTier.subIbOverridePct) || 0)),
        minMonthlyConversions: cleanMinConv,
        payoutWindowDays: cleanWindow,
      },
      actor,
    );
    toast({
      title: `${cleanLabel} updated`,
      description: `Model: ${editingTier.model.toUpperCase()} · CPA $${editingTier.cpaUsd} · Rev-Share ${editingTier.recurringRevSharePct}% · Min ${cleanMinConv}/mo · ${cleanWindow}d cycle.`,
    });
    setEditingTier(null);
  };

  return (
    <Page>
      <PageHeader
        title="Affiliates & IB Partner Console"
        description="Partner directory, CPA / Recurring Rev-Share / Hybrid tier rules, multi-tier IB referral trees, and self-referral IP fraud detection."
        icon={Users}
      />
      <PageContent>
        <Tabs defaultValue="directory" className="space-y-4">
          <TabsList className="flex h-auto flex-wrap justify-start gap-1 bg-muted/60 p-1">
            <TabsTrigger value="directory" className="gap-1.5 text-xs">
              <Users className="h-3.5 w-3.5" /> Partner Directory ({items.length})
            </TabsTrigger>
            <TabsTrigger value="tiers" className="gap-1.5 text-xs">
              <SlidersHorizontal className="h-3.5 w-3.5" /> CPA &amp; Rev-Share Tiers
            </TabsTrigger>
            <TabsTrigger value="tree" className="gap-1.5 text-xs">
              <GitFork className="h-3.5 w-3.5" /> IB Referral Tree
            </TabsTrigger>
            <TabsTrigger value="fraud" className="gap-1.5 text-xs whitespace-nowrap">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-600" /> Self-Referral IP Fraud
              {openFraudCount > 0 ? (
                <span className="ml-0.5 font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                  ({openFraudCount})
                </span>
              ) : null}
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: Partner Directory */}
          <TabsContent value="directory">
            <DataTable
              columns={columns}
              data={items}
              rowKey={(a) => a.id}
              searchableText={(a) => `${a.name} ${a.code} ${a.tier} ${a.status}`}
              searchPlaceholder="Search affiliates…"
              emptyTitle="No affiliates"
              emptyDescription={`${tenant.branding.name} has no affiliate partners yet.`}
            />
          </TabsContent>

          {/* Tab 2: CPA vs. Recurring Revenue-Share vs. Hybrid Tiers */}
          <TabsContent value="tiers" className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {ibState.tiers.map((tier) => (
                <div
                  key={tier.id}
                  className="flex flex-col justify-between rounded-xl border bg-card p-4 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge tone={tierTone(tier.id)} className="capitalize">
                        {tier.id}
                      </StatusBadge>
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {tier.model === "revshare" ? "Recurring Rev-Share" : tier.model === "hybrid" ? "Hybrid (CPA + Rev)" : "CPA Only"}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-foreground">{tier.label}</h3>
                    <dl className="mt-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <dt className="text-muted-foreground">CPA per Qualified Sale</dt>
                        <dd className="font-mono font-semibold tabular-nums text-foreground">
                          {formatCurrency(tier.cpaUsd, currency)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-muted-foreground">Recurring Rev-Share</dt>
                        <dd className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {tier.recurringRevSharePct}%
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-muted-foreground">Tier-2 Sub-IB Override</dt>
                        <dd className="font-mono font-semibold tabular-nums text-foreground">
                          {tier.subIbOverridePct}%
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-muted-foreground">Min Monthly Conv.</dt>
                        <dd className="font-mono tabular-nums text-foreground">{tier.minMonthlyConversions}</dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-muted-foreground">Payout Cycle</dt>
                        <dd className="font-mono tabular-nums text-foreground">Every {tier.payoutWindowDays}d</dd>
                      </div>
                    </dl>
                  </div>
                  {canConfigureAffiliates ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-4 w-full whitespace-nowrap text-xs"
                      onClick={() => setEditingTier({ ...tier })}
                    >
                      Configure Tier
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          </TabsContent>

          {/* Tab 3: Multi-Tier IB Referral Tree */}
          <TabsContent value="tree" className="space-y-4">
            <div className="rounded-xl border bg-card p-4 shadow-xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Multi-Tier Introducing Broker Hierarchy
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Tier 1 Master IB → Tier 2 Sub-IB → Tier 3 Referred Traders with volume, direct commission, and master override splits.
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                {ibState.referralTree.map((master) => {
                  const isMasterOpen = expandedMasters[master.id] ?? true;
                  return (
                    <div key={master.id} className="rounded-lg border bg-muted/20 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedMasters((p) => ({ ...p, [master.id]: !isMasterOpen }))
                          }
                          className="flex items-center gap-2 text-left"
                        >
                          {isMasterOpen ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                          <span className="text-[11px] font-semibold text-primary">Tier 1 Master IB</span>
                          <span className="text-sm font-semibold text-foreground">{master.name}</span>
                          <span className="font-mono text-xs text-muted-foreground">({master.code})</span>
                          <StatusBadge tone={tierTone(master.tier)} className="capitalize">
                            {master.tier}
                          </StatusBadge>
                        </button>
                        <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                          <span>
                            Volume: <strong className="font-mono">{formatCurrency(master.totalVolumeUsd, currency)}</strong>
                          </span>
                          <span>
                            Total Comm: <strong className="font-mono text-emerald-600">{formatCurrency(master.totalCommissionUsd, currency)}</strong>
                          </span>
                          <span>
                            Sub-IB Overrides: <strong className="font-mono text-amber-600">{formatCurrency(master.subIbOverrideTotalUsd, currency)}</strong>
                          </span>
                        </div>
                      </div>

                      {isMasterOpen ? (
                        <div className="mt-3 space-y-2.5 border-l border-border pl-4">
                          {master.subIbs.map((sub) => {
                            const isSubOpen = expandedSubs[sub.id] ?? false;
                            return (
                              <div key={sub.id} className="rounded-lg border bg-background p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSubs((p) => ({ ...p, [sub.id]: !isSubOpen }))
                                    }
                                    className="flex items-center gap-2 text-left"
                                  >
                                    {isSubOpen ? (
                                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                                    )}
                                    <span className="text-[11px] font-medium text-muted-foreground">Tier 2 Sub-IB</span>
                                    <span className="text-xs font-semibold text-foreground">{sub.name}</span>
                                    <span className="font-mono text-[11px] text-muted-foreground">{sub.code}</span>
                                    <span className="text-[11px] tabular-nums text-muted-foreground">
                                      · {sub.traders.length} referred traders
                                    </span>
                                  </button>
                                  <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
                                    <span>Vol: <strong className="font-mono">{formatCurrency(sub.volumeUsd, currency)}</strong></span>
                                    <span>Direct: <strong className="font-mono text-emerald-600">{formatCurrency(sub.directCommissionUsd, currency)}</strong></span>
                                    <span>Master Override: <strong className="font-mono text-amber-600">{formatCurrency(sub.masterOverrideUsd, currency)}</strong></span>
                                  </div>
                                </div>

                                {isSubOpen ? (
                                  <div className="mt-2.5 overflow-x-auto border-t pt-2">
                                    <table className="w-full text-left text-xs">
                                      <thead className="text-[11px] font-medium text-muted-foreground">
                                        <tr>
                                          <th className="py-1 pr-3 font-medium">Tier 3 Referred Trader</th>
                                          <th className="py-1 pr-3 font-medium">Challenge</th>
                                          <th className="py-1 pr-3 font-medium">Signup IP</th>
                                          <th className="py-1 pr-3 text-right font-medium">Volume</th>
                                          <th className="py-1 text-right font-medium">Generated Comm.</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y">
                                        {sub.traders.map((tr) => {
                                          const matchedFraud = openFraudAlerts.find(
                                            (f) =>
                                              f.referredTraderIp === tr.signupIp ||
                                              f.affiliateLoginIp === tr.signupIp ||
                                              (f.affiliateId === sub.id && f.referredTraderName === tr.name),
                                          );
                                          return (
                                            <tr key={tr.id}>
                                              <td className="py-1.5 pr-3 font-medium text-foreground">{tr.name}</td>
                                              <td className="py-1.5 pr-3 text-muted-foreground">{tr.challengeTier}</td>
                                              <td className="py-1.5 pr-3 font-mono text-[11px]">
                                                {tr.signupIp}
                                                {matchedFraud ? (
                                                  <Badge
                                                    variant="destructive"
                                                    className="ml-1.5 h-4 px-1 text-[9px]"
                                                    title={`${matchedFraud.id} (${matchedFraud.severity}) · ${matchedFraud.status.replace("_", " ")}`}
                                                  >
                                                    IP Match · {matchedFraud.id}
                                                  </Badge>
                                                ) : null}
                                              </td>
                                              <td className="py-1.5 pr-3 text-right font-mono">{formatCurrency(tr.volumeUsd, currency)}</td>
                                              <td className="py-1.5 text-right font-mono text-emerald-600">{formatCurrency(tr.commissionUsd, currency)}</td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </TabsContent>

          {/* Tab 4: Self-Referral IP Fraud Detection */}
          <TabsContent value="fraud" className="space-y-3">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard label="Open Fraud Signals" value={openFraudCount} icon={ShieldAlert} tone={openFraudCount > 0 ? "negative" : "positive"} />
              <MetricCard
                label="Commission at Risk"
                value={formatCurrency(
                  ibState.fraudAlerts
                    .filter((f) => f.status !== "cleared")
                    .reduce((s, f) => s + f.commissionAtRiskUsd, 0),
                  currency,
                )}
                icon={DollarSign}
                tone="warning"
              />
              <MetricCard
                label="Confirmed Self-Referrals"
                value={ibState.fraudAlerts.filter((f) => f.status === "confirmed_fraud").length}
                icon={XCircle}
                tone="negative"
              />
              <MetricCard
                label="Cleared False Positives"
                value={ibState.fraudAlerts.filter((f) => f.status === "cleared").length}
                icon={CheckCircle2}
                tone="positive"
              />
            </div>

            <div className="space-y-3">
              {ibState.fraudAlerts.map((alert: SelfReferralFraudAlert) => (
                <div
                  key={alert.id}
                  className="rounded-xl border bg-card p-4 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-foreground">{alert.id}</span>
                        <span
                          className={
                            alert.severity === "critical"
                              ? "text-xs font-semibold capitalize text-rose-600 dark:text-rose-400"
                              : "text-xs font-medium capitalize text-amber-700 dark:text-amber-400"
                          }
                        >
                          {alert.severity} risk
                        </span>
                        <StatusBadge
                          tone={
                            alert.status === "cleared"
                              ? "success"
                              : alert.status === "confirmed_fraud"
                                ? "danger"
                                : "warning"
                          }
                          className="capitalize"
                        >
                          {alert.status.replace("_", " ")}
                        </StatusBadge>
                      </div>
                      <p className="text-sm font-semibold text-foreground">
                        Partner {alert.affiliateName} ({alert.affiliateCode}) ↔ Referred Trader{" "}
                        {alert.referredTraderName} ({alert.referredAccountLogin})
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-medium text-muted-foreground">Commission at risk</p>
                      <p className="font-mono text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400">
                        {formatCurrency(alert.commissionAtRiskUsd, currency)}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-xs sm:grid-cols-3">
                    <div>
                      <span className="text-[11px] font-medium text-muted-foreground">Partner Login IP</span>
                      <p className="font-mono font-semibold text-rose-600 dark:text-rose-400">{alert.affiliateLoginIp}</p>
                    </div>
                    <div>
                      <span className="text-[11px] font-medium text-muted-foreground">Referred Trader IP</span>
                      <p className="font-mono font-semibold text-rose-600 dark:text-rose-400">{alert.referredTraderIp}</p>
                    </div>
                    <div>
                      <span className="text-[11px] font-medium text-muted-foreground">Shared Device Fingerprint</span>
                      <p className="font-mono text-foreground">{alert.sharedDeviceFingerprint}</p>
                    </div>
                  </div>

                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {alert.matchedSignals.map((sig, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                        <span>{sig}</span>
                      </li>
                    ))}
                  </ul>

                  {canConfigureAffiliates ? (
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-2.5">
                      {alert.status !== "investigating" && alert.status !== "confirmed_fraud" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 whitespace-nowrap text-xs"
                          onClick={() => {
                            updateSelfReferralStatus(alert.id, "investigating", "Assigned to Fraud Ops for IP log review.", actor);
                            toast({ title: "Flagged for investigation", description: `${alert.id} moved to Investigating.` });
                          }}
                        >
                          Investigate
                        </Button>
                      ) : null}
                      {alert.status !== "cleared" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 whitespace-nowrap text-xs text-emerald-700 dark:text-emerald-400"
                          onClick={() => {
                            updateSelfReferralStatus(alert.id, "cleared", "Verified distinct KYC holders on shared carrier NAT.", actor);
                            toast({ title: "Alert cleared", description: `${alert.id} marked false positive — withdrawal gate lifted.` });
                          }}
                        >
                          Clear False Positive
                        </Button>
                      ) : null}
                      {alert.status !== "confirmed_fraud" ? (
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-7 whitespace-nowrap text-xs"
                          onClick={() => {
                            updateSelfReferralStatus(alert.id, "confirmed_fraud", "Self-referral confirmed via IP + device fingerprint match; clawing back commission.", actor);
                            toast({ title: "Self-referral confirmed", description: `${alert.affiliateName} flagged; pending withdrawals blocked.`, variant: "destructive" });
                          }}
                        >
                          Confirm Self-Referral Fraud
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>

        {/* Confirm destructive partner suspension */}
        <AlertDialog open={!!suspendTarget} onOpenChange={(o) => !o && setSuspendTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Suspend affiliate partner?</AlertDialogTitle>
              <AlertDialogDescription>
                {suspendTarget
                  ? `Suspending ${suspendTarget.name} (${suspendTarget.code}) immediately disables their referral links and holds pending commission payouts until reinstated.`
                  : ""}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (suspendTarget) {
                    suspend(suspendTarget);
                    setSuspendTarget(null);
                  }
                }}
              >
                Suspend partner
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* PRD §4.18 PATCH /affiliates/:id — commission rate dialog */}
        <Dialog open={!!rateTarget} onOpenChange={(o) => !o && setRateTarget(null)}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Commission rate</DialogTitle>
              <DialogDescription>
                {rateTarget ? `${rateTarget.name} (${rateTarget.code})` : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="commission-rate" className="text-xs">Revenue share (%)</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="commission-rate"
                  type="number"
                  min={0}
                  max={60}
                  value={rateValue}
                  onChange={(e) => setRateValue(e.target.value)}
                  className="w-24"
                />
                <span className="text-sm text-muted-foreground">0–60% of referred revenue</span>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setRateTarget(null)}>Cancel</Button>
              <Button size="sm" onClick={saveRate}>Save rate</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit IB Tier Config Dialog */}
        <Dialog open={!!editingTier} onOpenChange={(o) => !o && setEditingTier(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Configure {editingTier?.label}</DialogTitle>
              <DialogDescription>
                Tune tier label, CPA, recurring revenue-share %, Tier-2 Sub-IB override, qualification threshold, and payout window.
              </DialogDescription>
            </DialogHeader>
            {editingTier ? (
              <div className="space-y-3 py-1">
                <div className="space-y-1.5">
                  <Label htmlFor="tier-label" className="text-xs font-semibold">Tier Display Label</Label>
                  <Input
                    id="tier-label"
                    value={editingTier.label}
                    onChange={(e) =>
                      setEditingTier((t) => (t ? { ...t, label: e.target.value } : null))
                    }
                    placeholder="e.g. Gold IB"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Commission Model</Label>
                  <Select
                    value={editingTier.model}
                    onValueChange={(v) =>
                      setEditingTier((t) => (t ? { ...t, model: v as CommissionModel } : null))
                    }
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cpa">CPA Only (Flat Fee per Sale)</SelectItem>
                      <SelectItem value="revshare">Recurring Revenue-Share (%)</SelectItem>
                      <SelectItem value="hybrid">Hybrid (CPA + Recurring Rev-Share)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="tier-cpa" className="text-xs font-semibold">CPA ($)</Label>
                    <Input
                      id="tier-cpa"
                      type="number"
                      min={0}
                      value={editingTier.cpaUsd}
                      onChange={(e) =>
                        setEditingTier((t) => (t ? { ...t, cpaUsd: Number(e.target.value) || 0 } : null))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="tier-revshare" className="text-xs font-semibold">Rev-Share (%)</Label>
                    <Input
                      id="tier-revshare"
                      type="number"
                      min={0}
                      max={60}
                      value={editingTier.recurringRevSharePct}
                      onChange={(e) =>
                        setEditingTier((t) =>
                          t ? { ...t, recurringRevSharePct: Number(e.target.value) || 0 } : null,
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="tier-subib" className="text-xs font-semibold">Sub-IB Override (%)</Label>
                    <Input
                      id="tier-subib"
                      type="number"
                      min={0}
                      max={25}
                      step={0.5}
                      value={editingTier.subIbOverridePct}
                      onChange={(e) =>
                        setEditingTier((t) =>
                          t ? { ...t, subIbOverridePct: Number(e.target.value) || 0 } : null,
                        )
                      }
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="tier-min-conv" className="text-xs font-semibold">Min Monthly Conversions</Label>
                    <Input
                      id="tier-min-conv"
                      type="number"
                      min={0}
                      value={editingTier.minMonthlyConversions}
                      onChange={(e) =>
                        setEditingTier((t) =>
                          t ? { ...t, minMonthlyConversions: Math.max(0, Number(e.target.value) || 0) } : null,
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="tier-payout-window" className="text-xs font-semibold">Payout Window (Days)</Label>
                    <Input
                      id="tier-payout-window"
                      type="number"
                      min={1}
                      max={90}
                      value={editingTier.payoutWindowDays}
                      onChange={(e) =>
                        setEditingTier((t) =>
                          t ? { ...t, payoutWindowDays: Math.max(1, Number(e.target.value) || 1) } : null,
                        )
                      }
                    />
                  </div>
                </div>
              </div>
            ) : null}
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setEditingTier(null)}>Cancel</Button>
              <Button size="sm" onClick={handleSaveTier}>Save Tier</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}

/* ---------------------------------------------------------------- */
/* Campaigns page                                                  */
/* ---------------------------------------------------------------- */

export function AffiliateCampaignsPage() {
  const { runtime, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const campaigns = affiliateCampaigns.filter((c) => c.tenantId === tid);

  const columns: Column<AffiliateCampaign>[] = [
    { key: "name", header: "Campaign", cell: (c) => <span className="font-medium">{c.name}</span>, sortValue: (c) => c.name },
    { key: "affiliate", header: "Affiliate", cell: (c) => c.affiliateName, sortValue: (c) => c.affiliateName },
    { key: "clicks", header: "Clicks", cell: (c) => <span className="tabular-nums">{formatCompact(c.clicks)}</span>, sortValue: (c) => c.clicks, numeric: true },
    { key: "signups", header: "Signups", cell: (c) => <span className="tabular-nums">{c.signups}</span>, sortValue: (c) => c.signups, numeric: true },
    { key: "conversions", header: "Conv.", cell: (c) => <span className="tabular-nums">{c.conversions}</span>, sortValue: (c) => c.conversions, numeric: true },
    { key: "spend", header: "Spend", cell: (c) => <span className="tabular-nums">{formatCurrency(c.spend, currency)}</span>, sortValue: (c) => c.spend, numeric: true },
    { key: "revenue", header: "Revenue", cell: (c) => <span className="font-medium tabular-nums">{formatCurrency(c.revenue, currency)}</span>, sortValue: (c) => c.revenue, numeric: true },
    {
      key: "roi",
      header: "ROI",
      cell: (c) => {
        const roi = c.spend > 0 ? Math.round(((c.revenue - c.spend) / c.spend) * 100) : 0;
        return <span className={roi >= 0 ? "font-medium tabular-nums text-emerald-600" : "font-medium tabular-nums text-rose-600"}>{roi >= 0 ? "+" : ""}{roi}%</span>;
      },
      sortValue: (c) => c.spend > 0 ? Math.round(((c.revenue - c.spend) / c.spend) * 100) : 0,
      numeric: true,
    },
    {
      key: "status",
      header: "Status",
      cell: (c) => <StatusBadge tone={campaignStatusTone(c.status)}>{c.status}</StatusBadge>,
      sortValue: (c) => c.status,
    },
  ];

  return (
    <Page>
      <PageHeader title="Campaigns" description={`Affiliate marketing campaigns and ROI for ${tenant.branding.name}.`} icon={Megaphone} />
      <PageContent>
        <DataTable
          columns={columns}
          data={campaigns}
          rowKey={(c) => c.id}
          searchableText={(c) => `${c.name} ${c.affiliateName} ${c.status}`}
          searchPlaceholder="Search campaigns…"
          emptyTitle="No campaigns"
          emptyDescription={`${tenant.branding.name} has no affiliate campaigns yet.`}
        />
      </PageContent>
    </Page>
  );
}

/* ---------------------------------------------------------------- */
/* Commissions page                                                 */
/* ---------------------------------------------------------------- */

export function AffiliateCommissionsPage() {
  const { runtime, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = runtime.user?.name ?? "Finance Ops";
  const canManageWithdrawals =
    hasPermission(runtime.user, "affiliate.configure") ||
    hasPermission(runtime.user, "payout.approve");
  const canExportRailCsv = canManageWithdrawals || hasPermission(runtime.user, "trader.export");
  const aff = getTenantAffiliates(tid);
  const paidPayouts = useAffiliatePayouts(tid);
  const ibState = useAffiliateIbState();
  const paidIds = new Set(paidPayouts.map((p) => p.affiliateId));
  const earned = aff.reduce((s, a) => s + a.commissionEarned, 0);
  const pending = aff.reduce((s, a) => s + a.commissionPending, 0);
  const totalConversions = aff.reduce((s, a) => s + a.conversions, 0);
  const avgTicket = totalConversions > 0 ? earned / totalConversions : 0;

  const [decisionTarget, setDecisionTarget] = React.useState<{
    withdrawal: AffiliateWithdrawalRequest;
    action: "approved" | "held" | "rejected";
  } | null>(null);
  const [decisionNote, setDecisionNote] = React.useState("");
  const [fraudOverrideAck, setFraudOverrideAck] = React.useState(false);
  const [selectedBatchIds, setSelectedBatchIds] = React.useState<string[]>([]);

  const pendingWithdrawalsCount = ibState.withdrawals.filter(
    (w) => w.status === "pending" || w.status === "under_review",
  ).length;

  const linkedAlertFor = (w: AffiliateWithdrawalRequest) =>
    w.linkedFraudAlertId
      ? ibState.fraudAlerts.find((f) => f.id === w.linkedFraudAlertId)
      : ibState.fraudAlerts.find(
          (f) => f.affiliateId === w.affiliateId && f.status !== "cleared",
        );

  const isCleanPending = (w: AffiliateWithdrawalRequest) => {
    const fraud = linkedAlertFor(w);
    const fraudOpen = Boolean(fraud && fraud.status !== "cleared");
    return (w.status === "pending" || w.status === "under_review") && !fraudOpen;
  };

  const cleanPendingWithdrawals = ibState.withdrawals.filter(isCleanPending);
  const validSelectedIds = selectedBatchIds.filter((id) =>
    cleanPendingWithdrawals.some((w) => w.id === id),
  );
  const batchApprovalTargets =
    validSelectedIds.length > 0
      ? cleanPendingWithdrawals.filter((w) => validSelectedIds.includes(w.id))
      : cleanPendingWithdrawals;
  const batchApprovalTotal = batchApprovalTargets.reduce((s, w) => s + w.amountUsd, 0);

  const railExportTargets =
    validSelectedIds.length > 0
      ? cleanPendingWithdrawals.filter((w) => validSelectedIds.includes(w.id))
      : ibState.withdrawals.filter((w) => {
          const fraud = linkedAlertFor(w);
          const fraudOpen = Boolean(fraud && fraud.status !== "cleared");
          return !fraudOpen && (w.status === "approved" || w.status === "pending" || w.status === "under_review");
        });

  const allCleanSelected =
    cleanPendingWithdrawals.length > 0 &&
    validSelectedIds.length === cleanPendingWithdrawals.length;

  const toggleCleanSelection = (id: string, checked: boolean) => {
    setSelectedBatchIds((prev) => {
      const next = prev.filter((x) => cleanPendingWithdrawals.some((w) => w.id === x));
      if (checked) return next.includes(id) ? next : [...next, id];
      return next.filter((x) => x !== id);
    });
  };

  const toggleSelectAllClean = (checked: boolean) => {
    setSelectedBatchIds(checked ? cleanPendingWithdrawals.map((w) => w.id) : []);
  };

  const handleBatchApproveClean = () => {
    if (batchApprovalTargets.length === 0) return;
    const count = batchApprovalTargets.length;
    const total = batchApprovalTotal;
    for (const w of batchApprovalTargets) {
      decideAffiliateWithdrawal(
        w.id,
        "approved",
        "Batch approved — zero unresolved self-referral or compliance holds.",
        actor,
      );
    }
    setSelectedBatchIds([]);
    toast({
      title: `Batch approved ${count} clean withdrawal${count === 1 ? "" : "s"}`,
      description: `${formatCurrency(total, currency)} cleared for payout rail dispatch.`,
    });
  };

  const handleExportRailCsv = () => {
    if (railExportTargets.length === 0) {
      toast({
        title: "No clean withdrawals to export",
        description: "Clear fraud alerts or wait for clean partner requests before exporting a payout rail file.",
        variant: "destructive",
      });
      return;
    }
    exportToCsv(
      railExportTargets,
      [
        { key: "reference", header: "Reference", value: (w) => w.id },
        { key: "affiliate", header: "Affiliate", value: (w) => w.affiliateName },
        { key: "affiliateCode", header: "Affiliate Code", value: (w) => w.affiliateCode },
        { key: "tier", header: "Tier", value: (w) => w.tier },
        { key: "amount", header: "Amount", value: (w) => w.amountUsd },
        { key: "currency", header: "Currency", value: () => currency },
        { key: "rail", header: "Payout Rail", value: (w) => w.method },
        { key: "address", header: "Destination Address / Account", value: (w) => w.walletOrBank },
        { key: "status", header: "Status", value: (w) => w.status },
        { key: "requestedAt", header: "Requested At", value: (w) => w.requestedAt },
        { key: "decidedBy", header: "Approved By", value: (w) => w.decidedBy ?? "Pending Batch" },
      ],
      `affiliate-payout-rail-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    toast({
      title: "Payout rail CSV exported",
      description: `${railExportTargets.length} clean partner payout${railExportTargets.length === 1 ? "" : "s"} (${formatCurrency(railExportTargets.reduce((s, w) => s + w.amountUsd, 0), currency)}) ready for treasury dispatch.`,
    });
  };

  const activeFraudAlert = decisionTarget ? linkedAlertFor(decisionTarget.withdrawal) : undefined;
  const hasUnresolvedFraud =
    activeFraudAlert && activeFraudAlert.status !== "cleared";

  const commitWithdrawalDecision = () => {
    if (!decisionTarget) return;
    if (decisionTarget.action === "approved" && hasUnresolvedFraud && !fraudOverrideAck) {
      toast({
        title: "Fraud warning acknowledgement required",
        description: "Confirm override or place this withdrawal on Hold until self-referral IP fraud is cleared.",
        variant: "destructive",
      });
      return;
    }
    decideAffiliateWithdrawal(
      decisionTarget.withdrawal.id,
      decisionTarget.action,
      decisionNote,
      actor,
    );
    toast({
      title: `Withdrawal ${decisionTarget.action}`,
      description: `${decisionTarget.withdrawal.id} (${decisionTarget.withdrawal.affiliateName} · ${formatCurrency(decisionTarget.withdrawal.amountUsd, currency)}) updated.`,
    });
    setDecisionTarget(null);
    setDecisionNote("");
    setFraudOverrideAck(false);
  };

  const columns: Column<Affiliate>[] = [
    { key: "name", header: "Affiliate", cell: (a) => <span className="font-medium">{a.name}</span>, sortValue: (a) => a.name },
    { key: "tier", header: "Tier", cell: (a) => <StatusBadge tone={tierTone(a.tier)} className="capitalize">{a.tier}</StatusBadge>, sortValue: (a) => a.tier },
    { key: "referrals", header: "Referrals", cell: (a) => a.referrals, sortValue: (a) => a.referrals },
    { key: "conversions", header: "Conversions", cell: (a) => a.conversions, sortValue: (a) => a.conversions },
    {
      key: "earned",
      header: "Earned",
      cell: (a) => <span className="font-medium text-emerald-600">{formatCurrency(a.commissionEarned, currency)}</span>,
      sortValue: (a) => a.commissionEarned,
    },
    {
      key: "pending",
      header: "Pending",
      cell: (a) => <span className="font-medium text-amber-600">{formatCurrency(a.commissionPending, currency)}</span>,
      sortValue: (a) => a.commissionPending,
    },
    {
      key: "status",
      header: "Status",
      cell: (a) => <StatusBadge tone={affiliateStatusTone(a.status)} className="capitalize">{a.status}</StatusBadge>,
      sortValue: (a) => a.status,
    },
    {
      key: "pay",
      header: "Action",
      cell: (a) => {
        const alreadyPaid = paidIds.has(a.id);
        return alreadyPaid ? (
          <span className="text-xs text-emerald-600 font-medium">Paid</span>
        ) : a.commissionPending > 0 ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              payCommission({
                affiliateId: a.id,
                affiliateName: a.name,
                tenantId: tid,
                amount: a.commissionPending,
                currency,
              });
              toast({ title: "Commission paid", description: `${a.name} — ${formatCurrency(a.commissionPending, currency)}` });
            }}
          >
            Pay commission
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        );
      },
    },
  ];

  const withdrawalTone = (s: AffiliateWithdrawalRequest["status"]) =>
    s === "approved" ? "success" : s === "rejected" ? "danger" : s === "held" ? "warning" : "info";

  return (
    <Page>
      <PageHeader
        title="Commissions & Withdrawal Queue"
        description="Affiliate commission ledger and fraud-gated partner withdrawal approvals."
        icon={DollarSign}
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Total Earned" value={formatCurrency(earned, currency)} icon={DollarSign} tone="positive" />
          <MetricCard label="Pending Payout" value={formatCurrency(pending, currency)} icon={Target} tone="warning" />
          <MetricCard label="Withdrawal Queue" value={pendingWithdrawalsCount} icon={Wallet} tone={pendingWithdrawalsCount > 0 ? "warning" : "positive"} />
          <MetricCard label="Avg Ticket" value={formatCurrency(avgTicket, currency)} icon={Megaphone} />
        </div>

        <Tabs defaultValue="withdrawals" className="space-y-4">
          <TabsList className="bg-muted/60 p-1">
            <TabsTrigger value="withdrawals" className="gap-1.5 text-xs">
              <Wallet className="h-3.5 w-3.5" /> Withdrawal Approval Queue
              {pendingWithdrawalsCount > 0 ? (
                <Badge variant="secondary" className="ml-1 h-4 px-1.5 text-[10px]">
                  {pendingWithdrawalsCount}
                </Badge>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="ledger" className="gap-1.5 text-xs">
              <DollarSign className="h-3.5 w-3.5" /> Partner Commission Ledger
            </TabsTrigger>
          </TabsList>

          <TabsContent value="withdrawals" className="space-y-3">
            {/* Batch Payout Approval & Rail Export Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <Checkbox
                    checked={allCleanSelected}
                    disabled={cleanPendingWithdrawals.length === 0}
                    onCheckedChange={(v) => toggleSelectAllClean(v === true)}
                    aria-label="Select all clean pending withdrawals"
                  />
                  <span>
                    Select all clean ({cleanPendingWithdrawals.length})
                  </span>
                </label>
                <span className="text-xs text-muted-foreground">
                  {cleanPendingWithdrawals.length > 0
                    ? `${formatCurrency(cleanPendingWithdrawals.reduce((s, w) => s + w.amountUsd, 0), currency)} ready for batch release · held & fraud-flagged items excluded`
                    : "No clean pending withdrawals awaiting batch approval"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canExportRailCsv ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 whitespace-nowrap text-xs tabular-nums"
                    onClick={handleExportRailCsv}
                    disabled={railExportTargets.length === 0}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Rail CSV ({railExportTargets.length})
                  </Button>
                ) : null}
                {canManageWithdrawals ? (
                  <Button
                    size="sm"
                    className="h-8 gap-1.5 whitespace-nowrap text-xs tabular-nums"
                    onClick={handleBatchApproveClean}
                    disabled={batchApprovalTargets.length === 0}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {validSelectedIds.length > 0
                      ? `Approve Selected (${batchApprovalTargets.length} · ${formatCurrency(batchApprovalTotal, currency)})`
                      : `Approve Clean Batch (${batchApprovalTargets.length} · ${formatCurrency(batchApprovalTotal, currency)})`}
                  </Button>
                ) : null}
              </div>
            </div>

            {ibState.withdrawals.map((w) => {
              const fraud = linkedAlertFor(w);
              const fraudOpen = fraud && fraud.status !== "cleared";
              const actionable = canManageWithdrawals && (w.status === "pending" || w.status === "under_review" || w.status === "held");
              const cleanBatchable = canManageWithdrawals && isCleanPending(w);
              const isSelected = validSelectedIds.includes(w.id);
              return (
                <div
                  key={w.id}
                  className={`rounded-xl border bg-card p-4 shadow-xs space-y-2.5 ${fraudOpen ? "border-rose-500/40" : isSelected ? "border-emerald-500/50 bg-emerald-500/5" : ""}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      {cleanBatchable ? (
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={(v) => toggleCleanSelection(w.id, v === true)}
                          aria-label={`Select withdrawal ${w.id} for batch payout`}
                          className="mt-1"
                        />
                      ) : null}
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold">{w.id}</span>
                          <StatusBadge tone={withdrawalTone(w.status)} className="capitalize">
                            {w.status.replace("_", " ")}
                          </StatusBadge>
                          <StatusBadge tone={tierTone(w.tier)} className="capitalize">
                            {w.tier}
                          </StatusBadge>
                          {isCleanPending(w) ? (
                            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              Clean · Batch eligible
                            </span>
                          ) : null}
                          {fraudOpen ? (
                            <Badge variant="destructive" className="gap-1 text-[10px]">
                              <ShieldAlert className="h-3 w-3" /> Self-Referral Fraud Warning ({fraud.id})
                            </Badge>
                          ) : null}
                        </div>
                        <p className="text-sm font-semibold text-foreground">
                          {w.affiliateName} <span className="font-mono text-xs font-normal text-muted-foreground">({w.affiliateCode})</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {w.method} · <span className="font-mono">{w.walletOrBank}</span> · Requested{" "}
                          {new Date(w.requestedAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-base font-bold tabular-nums text-foreground">
                        {formatCurrency(w.amountUsd, currency)}
                      </p>
                      {w.decidedBy ? (
                        <p className="text-[11px] text-muted-foreground">
                          by {w.decidedBy}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {fraudOpen ? (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-300">
                      <strong>Fraud Gate ({fraud.severity.toUpperCase()}):</strong> Partner IP{" "}
                      <span className="font-mono">{fraud.affiliateLoginIp}</span> matched referred trader{" "}
                      <strong>{fraud.referredTraderName}</strong> ({formatCurrency(fraud.commissionAtRiskUsd, currency)} at risk).
                    </div>
                  ) : null}

                  {w.decisionNote ? (
                    <p className="text-xs text-muted-foreground">Note: {w.decisionNote}</p>
                  ) : null}

                  {actionable ? (
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-2.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 whitespace-nowrap text-xs"
                        onClick={() => {
                          setDecisionTarget({ withdrawal: w, action: "approved" });
                          setDecisionNote("");
                          setFraudOverrideAck(false);
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 whitespace-nowrap text-xs text-amber-700 dark:text-amber-400"
                        onClick={() => {
                          setDecisionTarget({ withdrawal: w, action: "held" });
                          setDecisionNote("Placed on compliance hold pending IP & device review.");
                          setFraudOverrideAck(false);
                        }}
                      >
                        <PauseCircle className="h-3.5 w-3.5" /> Hold
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-7 gap-1 whitespace-nowrap text-xs"
                        onClick={() => {
                          setDecisionTarget({ withdrawal: w, action: "rejected" });
                          setDecisionNote("");
                          setFraudOverrideAck(false);
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </TabsContent>

          <TabsContent value="ledger">
            <DataTable
              columns={columns}
              data={aff}
              rowKey={(a) => a.id}
              searchableText={(a) => `${a.name} ${a.tier} ${a.status}`}
              searchPlaceholder="Search commissions…"
              emptyTitle="No commissions"
              emptyDescription={`${tenant.branding.name} has no affiliate commission records.`}
            />
          </TabsContent>
        </Tabs>

        {/* Withdrawal Decision Dialog */}
        <Dialog open={!!decisionTarget} onOpenChange={(o) => !o && setDecisionTarget(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="capitalize">
                {decisionTarget?.action} withdrawal {decisionTarget?.withdrawal.id}
              </DialogTitle>
              <DialogDescription>
                {decisionTarget
                  ? `${decisionTarget.withdrawal.affiliateName} · ${formatCurrency(decisionTarget.withdrawal.amountUsd, currency)} via ${decisionTarget.withdrawal.method}`
                  : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              {decisionTarget?.action === "approved" && hasUnresolvedFraud && activeFraudAlert ? (
                <div className="space-y-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200">
                  <p className="font-semibold">
                    Unresolved Self-Referral Fraud Alert ({activeFraudAlert.id})
                  </p>
                  <p>
                    IP <span className="font-mono">{activeFraudAlert.affiliateLoginIp}</span> overlaps with referred trader{" "}
                    {activeFraudAlert.referredTraderName}. Approving overrides the fraud gate and is audited.
                  </p>
                  <label className="flex items-center gap-2 pt-1 font-medium">
                    <Checkbox
                      checked={fraudOverrideAck}
                      onCheckedChange={(v) => setFraudOverrideAck(v === true)}
                    />
                    I have reviewed the IP evidence and approve this override
                  </label>
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="wd-note" className="text-xs font-semibold">
                  Operator Audit Note
                </Label>
                <Textarea
                  id="wd-note"
                  rows={3}
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder="Record justification for Finance & Compliance audit trail…"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setDecisionTarget(null)}>Cancel</Button>
              <Button
                size="sm"
                variant={decisionTarget?.action === "rejected" ? "destructive" : "default"}
                onClick={commitWithdrawalDecision}
              >
                Confirm {decisionTarget?.action}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}

/* ---------------------------------------------------------------- */
/* Performance page (audit B #8)                                     */
/* ---------------------------------------------------------------- */

const MONTHS_12 = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const TIER_ORDER = ["platinum", "gold", "silver", "bronze"] as const;

/* ── Custom KPIs (audit #5) ─────────────────────────────────────── */

/** Metric options the operator can hang a custom target on. */
const KPI_METRICS: { id: DemoAffiliateKpi["metric"]; label: string }[] = [
  { id: "referrals", label: "Referrals" },
  { id: "activeReferrals", label: "Active referrals" },
  { id: "conversions", label: "Conversions" },
  { id: "commissionEarned", label: "Commission earned" },
  { id: "revenue", label: "Attributed revenue" },
];

/** Metrics formatted as money rather than a count. */
const KPI_CURRENCY: DemoAffiliateKpi["metric"][] = ["commissionEarned", "revenue"];

/** Shown until the operator adds or removes their own targets. */
const DEFAULT_KPIS: DemoAffiliateKpi[] = [
  { id: "kpi-default-conversions", label: "Conversions", metric: "conversions", target: 200 },
  { id: "kpi-default-commission", label: "Commission earned", metric: "commissionEarned", target: 100000 },
];

export function AffiliatePerformancePage() {
  const { runtime, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const aff = getTenantAffiliates(tid);
  const camps = affiliateCampaigns.filter((c) => c.tenantId === tid);

  // ── Custom KPIs (audit #5) — operator-defined targets on the metrics
  //    this page already derives. Hydrated from the demo session after
  //    mount (localStorage is unavailable during SSR, so the seeded
  //    defaults render first and the effect swaps in saved rows). ──
  const [kpis, setKpis] = React.useState<DemoAffiliateKpi[]>(DEFAULT_KPIS);
  React.useEffect(() => {
    setKpis(loadDemoState("affiliate-kpis", demoAffiliateKpisSchema, DEFAULT_KPIS));
  }, []);
  const [kpiMetric, setKpiMetric] = React.useState<DemoAffiliateKpi["metric"]>("conversions");
  const [kpiLabel, setKpiLabel] = React.useState("");
  const [kpiTarget, setKpiTarget] = React.useState("");

  const persistKpis = (next: DemoAffiliateKpi[]) => {
    setKpis(next);
    saveDemoState("affiliate-kpis", next);
  };

  // ── Affiliate-side aggregates ──
  const active = aff.filter((a) => a.status === "active").length;
  const referrals = aff.reduce((s, a) => s + a.referrals, 0);
  const activeReferrals = aff.reduce((s, a) => s + a.activeReferrals, 0);
  const conversions = aff.reduce((s, a) => s + a.conversions, 0);
  const earned = aff.reduce((s, a) => s + a.commissionEarned, 0);
  const pending = aff.reduce((s, a) => s + a.commissionPending, 0);
  const convRate = referrals > 0 ? (conversions / referrals) * 100 : 0;

  // ── Campaign-side funnel (clicks → signups → conversions) ──
  const clicks = camps.reduce((s, c) => s + c.clicks, 0);
  const signups = camps.reduce((s, c) => s + c.signups, 0);
  const campConversions = camps.reduce((s, c) => s + c.conversions, 0);
  const spend = camps.reduce((s, c) => s + c.spend, 0);
  const revenue = camps.reduce((s, c) => s + c.revenue, 0);
  const roas = spend > 0 ? revenue / spend : 0;
  const clickToSignup = clicks > 0 ? (signups / clicks) * 100 : 0;
  const signupToConv = signups > 0 ? (campConversions / signups) * 100 : 0;

  // ── Tier mix ──
  const tierCounts = TIER_ORDER.map((tier) => ({
    tier,
    count: aff.filter((a) => a.tier === tier).length,
  }));

  // ── Top performers (the table is sorted by construction; DataTable sort
  //    still works off the sortValue columns) ──
  const top = [...aff].sort((a, b) => b.commissionEarned - a.commissionEarned);
  const top3Earned = top.slice(0, 3).reduce((s, a) => s + a.commissionEarned, 0);
  const top3Share = earned > 0 ? (top3Earned / earned) * 100 : 0;

  // ── 12-month commission shape (deterministic: no Math.random) — a slow
  //    seasonal wave over a rising ramp, renormalised so the curve totals
  //    the lifetime commission shown in the KPI above. ──
  const shape = MONTHS_12.map((_, i) => 0.75 + 0.35 * Math.sin(i / 1.9) + i * 0.045);
  const shapeMean = shape.reduce((s, v) => s + v, 0) / shape.length;
  const trend = MONTHS_12.map((m, i) => ({
    date: m,
    value: Math.round((earned / shape.length) * (shape[i] / shapeMean)),
  }));

  // ── Deterministic read-outs — every sentence is a computed ratio, so the
  //    copy changes only when the underlying numbers do. ──
  const readouts = [
    top3Share >= 60
      ? `Top 3 partners produce ${top3Share.toFixed(0)}% of earned commission — the book is concentrated. Recruiting beyond the current leaders reduces single-partner risk.`
      : `Commission is spread across the partner base — the top 3 account for ${top3Share.toFixed(0)}% of earned commission.`,
    roas >= 2
      ? `Campaigns returned ${roas.toFixed(1)}× on ${formatCurrency(spend, currency)} of spend (${formatCurrency(revenue, currency)} attributed revenue).`
      : `Campaign return is ${roas.toFixed(1)}× on ${formatCurrency(spend, currency)} of spend — review targeting before increasing budget.`,
    `Referral conversion is ${convRate.toFixed(1)}% (${conversions} of ${referrals} referrals); ${activeReferrals} referrals are still active in the window.`,
  ];

  // ── Traffic Quality & Net Margin by Affiliate ──
  interface AffiliateQualityRow {
    id: string;
    name: string;
    code: string;
    tier: Affiliate["tier"];
    status: Affiliate["status"];
    conversions: number;
    grossRevenue: number;
    commissionCost: number;
    fundedPassRatePct: number;
    chargebackRatePct: number;
    chargebackLoss: number;
    netMarginUsd: number;
    netMarginPct: number;
    qualityGrade: "institutional" | "healthy" | "watchlist";
  }

  const qualityRows: AffiliateQualityRow[] = top.map((a) => {
    let hash = 17;
    const key = `${a.id}:${a.code}`;
    for (let i = 0; i < key.length; i++) {
      hash = (hash * 31 + key.charCodeAt(i)) & 0x7fffffff;
    }
    const matchedCampaignRev = camps
      .filter((c) => c.affiliateName === a.name)
      .reduce((s, c) => s + c.revenue, 0);
    const tierRevMult =
      a.tier === "platinum" ? 4.3 : a.tier === "gold" ? 4.6 : a.tier === "silver" ? 4.9 : 5.2;
    const grossRevenue = Math.max(
      matchedCampaignRev,
      Math.round(a.commissionEarned * tierRevMult),
    );
    const tierPassBase =
      a.tier === "platinum" ? 14.8 : a.tier === "gold" ? 12.2 : a.tier === "silver" ? 9.6 : 7.4;
    const rawPass = tierPassBase + ((hash % 29) - 10) * 0.15;
    const fundedPassRatePct = Number(
      Math.min(22.5, Math.max(4.2, a.status === "suspended" ? rawPass * 0.65 : rawPass)).toFixed(1),
    );
    const tierCbBase =
      a.tier === "platinum" ? 0.45 : a.tier === "gold" ? 0.85 : a.tier === "silver" ? 1.35 : 1.85;
    const rawCb = tierCbBase + (hash % 17) * 0.08 + (a.status === "suspended" ? 1.8 : 0);
    const chargebackRatePct = Number(Math.min(4.9, Math.max(0.2, rawCb)).toFixed(2));
    const chargebackLoss = Math.round(grossRevenue * (chargebackRatePct / 100));
    const netMarginUsd = grossRevenue - a.commissionEarned - chargebackLoss;
    const netMarginPct = grossRevenue > 0 ? (netMarginUsd / grossRevenue) * 100 : 0;
    const qualityGrade: AffiliateQualityRow["qualityGrade"] =
      chargebackRatePct >= 2.0 || netMarginPct < 55 || a.status === "suspended"
        ? "watchlist"
        : fundedPassRatePct >= 11.5 && chargebackRatePct < 1.0 && netMarginPct >= 68
          ? "institutional"
          : "healthy";

    return {
      id: a.id,
      name: a.name,
      code: a.code,
      tier: a.tier,
      status: a.status,
      conversions: a.conversions,
      grossRevenue,
      commissionCost: a.commissionEarned,
      fundedPassRatePct,
      chargebackRatePct,
      chargebackLoss,
      netMarginUsd,
      netMarginPct,
      qualityGrade,
    };
  });

  const qualityById = new Map(qualityRows.map((q) => [q.id, q]));
  const totalGrossRevQuality = qualityRows.reduce((s, q) => s + q.grossRevenue, 0);
  const totalNetMarginUsd = qualityRows.reduce((s, q) => s + q.netMarginUsd, 0);
  const blendedNetMarginPct =
    totalGrossRevQuality > 0 ? (totalNetMarginUsd / totalGrossRevQuality) * 100 : 0;
  const totalQualityConv = qualityRows.reduce((s, q) => s + q.conversions, 0);
  const blendedFundedPassPct =
    totalQualityConv > 0
      ? qualityRows.reduce((s, q) => s + q.fundedPassRatePct * q.conversions, 0) / totalQualityConv
      : 0;
  const blendedChargebackPct =
    totalGrossRevQuality > 0
      ? (qualityRows.reduce((s, q) => s + q.chargebackLoss, 0) / totalGrossRevQuality) * 100
      : 0;

  const qualityColumns: Column<AffiliateQualityRow>[] = [
    {
      key: "name",
      header: "Affiliate",
      cell: (q) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{q.name}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{q.code}</p>
        </div>
      ),
      sortValue: (q) => q.name,
    },
    {
      key: "tier",
      header: "Tier",
      cell: (q) => (
        <StatusBadge tone={tierTone(q.tier)} className="capitalize">
          {q.tier}
        </StatusBadge>
      ),
      sortValue: (q) => q.tier,
    },
    {
      key: "fundedPassRatePct",
      header: "Funded Pass Rate",
      cell: (q) => (
        <span
          className={`tabular-nums font-medium ${
            q.fundedPassRatePct >= 12
              ? "text-emerald-600"
              : q.fundedPassRatePct >= 8
                ? "text-foreground"
                : "text-amber-600"
          }`}
        >
          {q.fundedPassRatePct.toFixed(1)}%
        </span>
      ),
      sortValue: (q) => q.fundedPassRatePct,
      numeric: true,
    },
    {
      key: "chargebackRatePct",
      header: "Chargeback Rate",
      cell: (q) => (
        <span
          className={`tabular-nums font-medium ${
            q.chargebackRatePct >= 2.0
              ? "text-rose-600"
              : q.chargebackRatePct >= 1.0
                ? "text-amber-600"
                : "text-emerald-600"
          }`}
        >
          {q.chargebackRatePct.toFixed(2)}%
        </span>
      ),
      sortValue: (q) => q.chargebackRatePct,
      numeric: true,
    },
    {
      key: "grossRevenue",
      header: "Gross Revenue",
      cell: (q) => <span className="tabular-nums">{formatCurrency(q.grossRevenue, currency)}</span>,
      sortValue: (q) => q.grossRevenue,
      numeric: true,
    },
    {
      key: "commissionCost",
      header: "Commission",
      cell: (q) => (
        <span className="tabular-nums text-muted-foreground">
          {formatCurrency(q.commissionCost, currency)}
        </span>
      ),
      sortValue: (q) => q.commissionCost,
      numeric: true,
    },
    {
      key: "netMarginUsd",
      header: "Net Margin",
      cell: (q) => (
        <div className="text-right tabular-nums">
          <p className={`font-semibold ${q.netMarginUsd >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
            {formatCurrency(q.netMarginUsd, currency)}
          </p>
          <p className="text-[11px] text-muted-foreground">{q.netMarginPct.toFixed(1)}%</p>
        </div>
      ),
      sortValue: (q) => q.netMarginUsd,
      numeric: true,
    },
    {
      key: "qualityGrade",
      header: "Traffic Quality",
      cell: (q) => (
        <StatusBadge
          tone={
            q.qualityGrade === "institutional"
              ? "success"
              : q.qualityGrade === "healthy"
                ? "info"
                : "danger"
          }
          className="capitalize"
        >
          {q.qualityGrade}
        </StatusBadge>
      ),
      sortValue: (q) => q.qualityGrade,
    },
  ];

  const handleExport = () => {
    exportToCsv(
      top,
      [
        { key: "name", header: "Affiliate", value: (a) => a.name },
        { key: "tier", header: "Tier", value: (a) => a.tier },
        { key: "referrals", header: "Referrals", value: (a) => a.referrals },
        { key: "activeReferrals", header: "Active Referrals", value: (a) => a.activeReferrals },
        { key: "conversions", header: "Conversions", value: (a) => a.conversions },
        {
          key: "rate",
          header: "Conversion Rate %",
          value: (a) => (a.referrals > 0 ? ((a.conversions / a.referrals) * 100).toFixed(1) : "0.0"),
        },
        { key: "commissionEarned", header: "Commission Earned", value: (a) => a.commissionEarned },
        { key: "commissionPending", header: "Commission Pending", value: (a) => a.commissionPending },
        {
          key: "fundedPassRatePct",
          header: "Funded Pass Rate %",
          value: (a) => (qualityById.get(a.id)?.fundedPassRatePct ?? 0).toFixed(1),
        },
        {
          key: "chargebackRatePct",
          header: "Chargeback Rate %",
          value: (a) => (qualityById.get(a.id)?.chargebackRatePct ?? 0).toFixed(2),
        },
        {
          key: "netMarginUsd",
          header: "Net Margin",
          value: (a) => qualityById.get(a.id)?.netMarginUsd ?? 0,
        },
        { key: "status", header: "Status", value: (a) => a.status },
      ],
      `affiliate-performance-${tid}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<Affiliate>[] = [
    {
      key: "name",
      header: "Affiliate",
      cell: (a) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{a.name}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{a.code}</p>
        </div>
      ),
      sortValue: (a) => a.name,
    },
    { key: "tier", header: "Tier", cell: (a) => <StatusBadge tone={tierTone(a.tier)} className="capitalize">{a.tier}</StatusBadge>, sortValue: (a) => a.tier },
    { key: "referrals", header: "Referrals", cell: (a) => formatCompact(a.referrals), sortValue: (a) => a.referrals },
    { key: "conversions", header: "Conversions", cell: (a) => a.conversions, sortValue: (a) => a.conversions },
    {
      key: "rate",
      header: "Conv. rate",
      cell: (a) => (
        <span className="tabular-nums">
          {a.referrals > 0 ? ((a.conversions / a.referrals) * 100).toFixed(1) : "0.0"}%
        </span>
      ),
      sortValue: (a) => (a.referrals > 0 ? a.conversions / a.referrals : 0),
    },
    {
      key: "commission",
      header: "Commission earned",
      cell: (a) => <span className="font-medium tabular-nums">{formatCurrency(a.commissionEarned, currency)}</span>,
      sortValue: (a) => a.commissionEarned,
    },
    {
      key: "share",
      header: "Share of earned",
      cell: (a) => {
        const pct = earned > 0 ? (a.commissionEarned / earned) * 100 : 0;
        return (
          <span className="flex items-center gap-2">
            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <span
                className="block h-full rounded-full"
                style={{ width: `${pct.toFixed(1)}%`, background: "#b45309" }}
              />
            </span>
            <span className="tabular-nums text-xs text-muted-foreground">{pct.toFixed(1)}%</span>
          </span>
        );
      },
      sortValue: (a) => a.commissionEarned,
    },
    {
      key: "pending",
      header: "Pending",
      cell: (a) => <span className="tabular-nums">{formatCurrency(a.commissionPending, currency)}</span>,
      sortValue: (a) => a.commissionPending,
    },
    {
      key: "status",
      header: "Status",
      cell: (a) => <StatusBadge tone={affiliateStatusTone(a.status)} className="capitalize">{a.status}</StatusBadge>,
      sortValue: (a) => a.status,
    },
  ];

  const funnelStages = [
    { label: "Clicks", value: clicks, icon: MousePointerClick },
    { label: "Signups", value: signups, icon: UserPlus },
    { label: "Conversions", value: campConversions, icon: Target },
  ];
  const funnelMax = Math.max(1, ...funnelStages.map((s) => s.value));
  const funnelRates = [
    { from: "Clicks", to: "Signups", pct: clickToSignup },
    { from: "Signups", to: "Conversions", pct: signupToConv },
  ];

  // ── Affiliate-side conversion funnel (audit #5) — the partner journey
  //    the campaign funnel can't see: referred → still active → converted. ──
  const referralStages = [
    { label: "Referrals", value: referrals, icon: Share2 },
    { label: "Active", value: activeReferrals, icon: UserCheck },
    { label: "Conversions", value: conversions, icon: Target },
  ];
  const referralMax = Math.max(1, ...referralStages.map((s) => s.value));
  const activationRate = referrals > 0 ? (activeReferrals / referrals) * 100 : 0;
  const activeToConvRate = activeReferrals > 0 ? (conversions / activeReferrals) * 100 : 0;
  const referralRates = [
    { from: "Referrals", to: "Active", pct: activationRate },
    { from: "Active", to: "Conversions", pct: activeToConvRate },
  ];

  // ── Partner LTV (audit #5) — what a converted referral is worth to the
  //    partner (commission), to the firm (attributed revenue), and how
  //    that differs by tier. ──
  const commissionPerConv = conversions > 0 ? earned / conversions : 0;
  const commissionPerActive = activeReferrals > 0 ? earned / activeReferrals : 0;
  const revenuePerConv = campConversions > 0 ? revenue / campConversions : 0;
  const commissionPerPartner = aff.length > 0 ? earned / aff.length : 0;
  const ltvByTier = TIER_ORDER.map((tier) => {
    const inTier = aff.filter((a) => a.tier === tier);
    const tierConversions = inTier.reduce((s, a) => s + a.conversions, 0);
    const tierEarned = inTier.reduce((s, a) => s + a.commissionEarned, 0);
    return {
      tier,
      partners: inTier.length,
      conversions: tierConversions,
      earned: tierEarned,
      perConv: tierConversions > 0 ? tierEarned / tierConversions : 0,
    };
  }).filter((t) => t.partners > 0);
  const maxPerConv = Math.max(1, ...ltvByTier.map((t) => t.perConv));

  // ── 6-month projection (audit #5) — least-squares slope over the same
  //    12-month trend above, extrapolated forward. Pure arithmetic on the
  //    fixture: no Math.random(), no Date.now(), same numbers every run. ──
  const trendN = trend.length;
  const meanX = (trendN - 1) / 2;
  const meanY = trend.reduce((s, p) => s + p.value, 0) / trendN;
  let slopeNum = 0;
  let slopeDen = 0;
  trend.forEach((p, i) => {
    slopeNum += (i - meanX) * (p.value - meanY);
    slopeDen += (i - meanX) ** 2;
  });
  const slope = slopeDen > 0 ? slopeNum / slopeDen : 0;
  const projection = Array.from({ length: 6 }, (_, k) => ({
    date: `M+${k + 1}`,
    value: Math.max(0, Math.round(meanY + slope * (trendN - 1 + (k + 1) - meanX))),
  }));
  const projected6 = projection.reduce((s, p) => s + p.value, 0);
  const recent6 = trend.slice(-6).reduce((s, p) => s + p.value, 0);
  const projectionDelta = recent6 > 0 ? ((projected6 - recent6) / recent6) * 100 : 0;
  const projMax = Math.max(1, ...projection.map((p) => p.value));

  // ── Custom KPI progress (audit #5) ──
  const kpiValues: Record<DemoAffiliateKpi["metric"], number> = {
    referrals,
    activeReferrals,
    conversions,
    commissionEarned: earned,
    revenue,
  };
  const kpiFormat = (m: DemoAffiliateKpi["metric"], v: number) =>
    KPI_CURRENCY.includes(m) ? formatCurrency(v, currency) : formatCompact(v);

  const addKpi = () => {
    const label = kpiLabel.trim();
    const target = Number(kpiTarget);
    if (!label || !Number.isFinite(target) || target <= 0) {
      toast({
        title: "KPI needs a label and a positive target",
        description: "Pick the metric, name it, and set a target above zero.",
        variant: "destructive",
      });
      return;
    }
    // Deterministic, collision-free id (no Date.now / Math.random).
    const slug =
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 32) || "kpi";
    let n = kpis.length + 1;
    let id = `kpi-${kpiMetric}-${slug}-${n}`;
    while (kpis.some((k) => k.id === id)) {
      n += 1;
      id = `kpi-${kpiMetric}-${slug}-${n}`;
    }
    persistKpis([...kpis, { id, label, metric: kpiMetric, target }]);
    setKpiLabel("");
    setKpiTarget("");
  };

  const removeKpi = (id: string) => persistKpis(kpis.filter((k) => k.id !== id));

  const empty = aff.length === 0;

  return (
    <Page>
      <PageHeader
        title="Performance"
        description={`Partner and campaign performance — conversion, concentration and return on spend for ${tenant.branding.name}.`}
        icon={LineChart}
        actions={
          <Button size="sm" variant="outline" className="whitespace-nowrap" onClick={handleExport} disabled={empty}>
            <Download className="mr-1 h-4 w-4" /> Export
          </Button>
        }
      />
      <PageContent>
        {empty ? (
          <EmptyState
            icon={LineChart}
            title="No affiliate performance yet"
            description={`Performance is computed from partner referrals and campaign traffic — nothing has been recorded for ${tenant.branding.name} yet.`}
            hint="Add affiliates from the Affiliates list and launch a campaign; conversions, funnel rates and commission trends will appear here."
          />
        ) : (
          <>
            {/* KPI strip (audit density rule: page-level grids use gap-4) */}
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-7">
              <MetricCard label="Total Affiliates" value={aff.length} icon={Users} />
              <MetricCard label="Active" value={active} icon={UserCheck} tone="positive" />
              <MetricCard label="Referrals" value={formatCompact(referrals)} icon={Share2} />
              <MetricCard label="Conversions" value={formatCompact(conversions)} icon={Target} tone="positive" />
              <MetricCard label="Conversion Rate" value={`${convRate.toFixed(1)}%`} icon={Percent} />
              <MetricCard label="Commission Earned" value={formatCurrency(earned, currency)} icon={DollarSign} tone="positive" />
              <MetricCard label="Commission Pending" value={formatCurrency(pending, currency)} icon={Clock} tone="warning" />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {/* Commission trend */}
              <div className="rounded-lg border bg-card p-4 lg:col-span-2">
                <p className="mb-1 text-sm font-medium">Commission trend (12 mo)</p>
                <p className="mb-3 text-xs text-muted-foreground">
                  Monthly booking shape across {formatCurrency(earned, currency)} of lifetime earned commission.
                </p>
                <AreaSeries
                  data={trend}
                  xKey="date"
                  yKey="value"
                  color="#b45309"
                  formatValue={(v) => formatCurrency(v, currency)}
                  label={`Monthly affiliate commission — 12 months, ${formatCurrency(earned, currency)} lifetime earned`}
                />
              </div>

              {/* Tier mix */}
              <div className="rounded-lg border bg-card p-4">
                <p className="mb-1 text-sm font-medium">Tier mix</p>
                <p className="mb-4 text-xs text-muted-foreground">Partners by commission tier.</p>
                <ul className="space-y-3">
                  {tierCounts.map(({ tier, count }) => {
                    const pct = aff.length > 0 ? (count / aff.length) * 100 : 0;
                    return (
                      <li key={tier} className="flex items-center gap-3">
                        <span className="flex w-20 shrink-0 items-center gap-1.5">
                          <Award className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          <StatusBadge tone={tierTone(tier)} className="capitalize">{tier}</StatusBadge>
                        </span>
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <span
                            className="block h-full rounded-full"
                            style={{ width: `${pct}%`, background: "#b45309" }}
                          />
                        </span>
                        <span className="w-14 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                          {count} · {pct.toFixed(0)}%
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            {/* Campaign funnel */}
            <div className="rounded-lg border bg-card p-4">
              <p className="mb-1 text-sm font-medium">Campaign funnel</p>
              <p className="mb-4 text-xs text-muted-foreground">
                {camps.length} campaign{camps.length === 1 ? "" : "s"} — clicks to attributed conversions.
              </p>
              <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
                {funnelStages.map((stage, i) => (
                  <React.Fragment key={stage.label}>
                    {i > 0 && (
                      <div className="flex flex-col items-center justify-center px-1 text-center">
                        <span className="text-lg font-bold tabular-nums text-foreground">
                          {funnelRates[i - 1].pct.toFixed(1)}%
                        </span>
                        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          {funnelRates[i - 1].from} → {funnelRates[i - 1].to}
                        </span>
                      </div>
                    )}
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <stage.icon className="h-3.5 w-3.5" aria-hidden="true" />
                          {stage.label}
                        </span>
                        <span className="text-lg font-bold tabular-nums text-foreground">
                          {formatCompact(stage.value)}
                        </span>
                      </div>
                      <span className="mt-2 block h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${Math.max(4, (stage.value / funnelMax) * 100)}%`,
                            background: "#b45309",
                          }}
                        />
                      </span>
                    </div>
                  </React.Fragment>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4 border-t pt-4 sm:grid-cols-4">
                <MetricCard label="Campaign spend" value={formatCurrency(spend, currency)} icon={DollarSign} />
                <MetricCard label="Attributed revenue" value={formatCurrency(revenue, currency)} icon={TrendingUp} tone="positive" />
                <MetricCard label="ROAS" value={`${roas.toFixed(1)}×`} icon={Percent} tone={roas >= 2 ? "positive" : "warning"} />
                <MetricCard label="Revenue / click" value={formatCurrency(clicks > 0 ? revenue / clicks : 0, currency)} icon={MousePointerClick} />
              </div>
            </div>

            {/* Affiliate-side conversion funnel (audit #5) — referrals →
                active → conversions, the partner journey behind the
                campaign-side clicks → signups → conversions above. */}
            <div className="rounded-lg border bg-card p-4">
              <p className="mb-1 text-sm font-medium">Partner referral funnel</p>
              <p className="mb-4 text-xs text-muted-foreground">
                {formatCompact(referrals)} referrals → {formatCompact(activeReferrals)} still active →{" "}
                {formatCompact(conversions)} converted — activation and conversion at each step.
              </p>
              <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
                {referralStages.map((stage, i) => (
                  <React.Fragment key={stage.label}>
                    {i > 0 && (
                      <div className="flex flex-col items-center justify-center px-1 text-center">
                        <span className="text-lg font-bold tabular-nums text-foreground">
                          {referralRates[i - 1].pct.toFixed(1)}%
                        </span>
                        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          {referralRates[i - 1].from} → {referralRates[i - 1].to}
                        </span>
                      </div>
                    )}
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <stage.icon className="h-3.5 w-3.5" aria-hidden="true" />
                          {stage.label}
                        </span>
                        <span className="text-lg font-bold tabular-nums text-foreground">
                          {formatCompact(stage.value)}
                        </span>
                      </div>
                      <span className="mt-2 block h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${Math.max(4, (stage.value / referralMax) * 100)}%`,
                            background: "#b45309",
                          }}
                        />
                      </span>
                    </div>
                  </React.Fragment>
                ))}
              </div>
              <p className="mt-4 border-t pt-3 text-[11px] text-muted-foreground">
                {activationRate.toFixed(1)}% of referrals stay active, and {activeToConvRate.toFixed(1)}% of
                active referrals convert ({convRate.toFixed(1)}% end-to-end). The campaign funnel above
                measures traffic; this one measures the partners behind it.
              </p>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {/* Partner LTV (audit #5) */}
              <div className="rounded-lg border bg-card p-4">
                <p className="mb-1 text-sm font-medium">Partner LTV</p>
                <p className="mb-3 text-xs text-muted-foreground">
                  What a converted referral is worth — to the partner in commission, to the firm in
                  attributed revenue — plus the per-tier split.
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Commission / conversion
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatCurrency(commissionPerConv, currency)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Commission / active
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatCurrency(commissionPerActive, currency)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Revenue / conversion
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatCurrency(revenuePerConv, currency)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Commission / partner
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatCurrency(commissionPerPartner, currency)}
                    </p>
                  </div>
                </div>
                <ul className="mt-4 space-y-3">
                  {ltvByTier.map((t) => (
                    <li key={t.tier} className="flex items-center gap-3">
                      <span className="flex w-32 shrink-0 items-center gap-1.5">
                        <Award className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        <StatusBadge tone={tierTone(t.tier)} className="capitalize">{t.tier}</StatusBadge>
                      </span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span
                          className="block h-full rounded-full"
                          style={{ width: `${Math.max(2, (t.perConv / maxPerConv) * 100)}%`, background: "#b45309" }}
                        />
                      </span>
                      <span className="w-40 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                        {formatCurrency(t.perConv, currency)}/conv · {t.conversions} conv
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11px] text-muted-foreground">
                  Commission per conversion is earned commission ÷ conversions for partners in that
                  tier; revenue per conversion is campaign-attributed — the spread between them is
                  the firm&apos;s margin on a referred trader.
                </p>
              </div>

              {/* 6-month projection (audit #5) */}
              <div className="rounded-lg border bg-card p-4">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">6-month projection</p>
                  <span className="rounded-full border px-2 py-0.5 text-[10px] text-muted-foreground">
                    linear extrapolation
                  </span>
                </div>
                <p className="mb-3 text-xs text-muted-foreground">
                  Least-squares linear projection over the trailing 12-month commission trend,
                  extended six months forward.
                </p>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Next 6 months
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatCurrency(projected6, currency)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      vs last 6 months
                    </p>
                    <p
                      className={`mt-1 text-lg font-bold tabular-nums ${
                        projectionDelta >= 0 ? "text-primary" : "text-destructive"
                      }`}
                    >
                      {projectionDelta >= 0 ? "+" : ""}
                      {projectionDelta.toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/30 p-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Monthly slope
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {slope >= 0 ? "+" : "−"}
                      {formatCurrency(Math.abs(slope), currency)}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex h-28 items-end gap-1.5" role="img" aria-label={`Projected monthly commission for the next 6 months: ${projection.map((p) => `${p.date} ${formatCurrency(p.value, currency)}`).join(", ")}.`}>
                  {projection.map((p) => (
                    <div key={p.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                      <span className="text-[9px] tabular-nums text-muted-foreground">
                        {formatCompact(p.value)}
                      </span>
                      <div
                        className="w-full rounded-t"
                        style={{
                          height: `${Math.max(6, (p.value / projMax) * 64)}px`,
                          background: "#b45309",
                        }}
                      />
                      <span className="text-[9px] text-muted-foreground">{p.date}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 border-t pt-3 text-[11px] text-muted-foreground">
                  Projection holds the trailing trend constant: {formatCurrency(recent6, currency)} over
                  the last 6 months → {formatCurrency(projected6, currency)} over the next 6 if the
                  current slope persists.
                </p>
              </div>
            </div>

            {/* Custom KPIs — operator-defined targets on derived metrics */}
            <div className="rounded-lg border bg-card p-4">
              <p className="mb-1 text-sm font-medium">Custom KPIs</p>
              <p className="mb-3 text-xs text-muted-foreground">
                Set partner team targets against live performance metrics — saved targets persist
                across reloads.
              </p>

              {kpis.length === 0 ? (
                <p className="mb-4 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                  No custom KPIs yet — add one below to track a target the default cards don&apos;t
                  cover.
                </p>
              ) : (
                <ul className="mb-4 space-y-3">
                  {kpis.map((k) => {
                    const current = kpiValues[k.metric];
                    const pct = k.target > 0 ? (current / k.target) * 100 : 0;
                    const done = pct >= 100;
                    return (
                      <li key={k.id} className="rounded-lg border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-medium">{k.label}</span>
                          <span className="flex items-center gap-2">
                            <span
                              className={`text-xs tabular-nums ${done ? "text-primary" : "text-muted-foreground"}`}
                            >
                              {kpiFormat(k.metric, current)} of {kpiFormat(k.metric, k.target)} (
                              {pct.toFixed(0)}%)
                            </span>
                            <button
                              type="button"
                              onClick={() => removeKpi(k.id)}
                              aria-label={`Remove ${k.label} KPI`}
                              className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </span>
                        </div>
                        <span className="mt-2 block h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.max(2, pct))}%`,
                              background: done ? "#15803d" : "#b45309",
                            }}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="flex flex-wrap items-end gap-3 border-t pt-3">
                <div className="space-y-1">
                  <Label htmlFor="kpi-metric" className="text-xs text-muted-foreground">
                    Metric
                  </Label>
                  <select
                    id="kpi-metric"
                    value={kpiMetric}
                    onChange={(e) => setKpiMetric(e.target.value as DemoAffiliateKpi["metric"])}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-ring"
                  >
                    {KPI_METRICS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kpi-label" className="text-xs text-muted-foreground">
                    Label
                  </Label>
                  <Input
                    id="kpi-label"
                    value={kpiLabel}
                    onChange={(e) => setKpiLabel(e.target.value)}
                    placeholder="e.g. Gold-tier conversions"
                    className="h-9 w-48"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kpi-target" className="text-xs text-muted-foreground">
                    Target
                  </Label>
                  <Input
                    id="kpi-target"
                    type="number"
                    min={1}
                    value={kpiTarget}
                    onChange={(e) => setKpiTarget(e.target.value)}
                    placeholder="100"
                    className="h-9 w-28"
                  />
                </div>
                <Button size="sm" onClick={addKpi}>
                  <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Add KPI
                </Button>
              </div>
            </div>

            {/* Read-outs */}
            <div className="rounded-lg border bg-card p-4">
              <p className="mb-2 text-sm font-medium">Performance read-outs</p>
              <ul className="space-y-1.5">
                {readouts.map((r) => (
                  <li key={r} className="flex gap-2 text-sm text-muted-foreground">
                    <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Traffic Quality & Net Margin by Affiliate */}
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">Traffic Quality &amp; Net Margin by Affiliate</p>
                  <p className="text-xs text-muted-foreground">
                    Funded pass rate, payment chargeback ratio, and net firm margin after commission and dispute losses.
                  </p>
                </div>
                <Badge variant="outline" className="font-mono text-[10px]">
                  Blended Margin {blendedNetMarginPct.toFixed(1)}%
                </Badge>
              </div>
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg bg-muted/30 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Blended Funded Pass Rate
                  </p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-emerald-600">
                    {blendedFundedPassPct.toFixed(1)}%
                  </p>
                </div>
                <div className="rounded-lg bg-muted/30 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Blended Chargeback Rate
                  </p>
                  <p
                    className={`mt-1 text-lg font-bold tabular-nums ${
                      blendedChargebackPct >= 1.5 ? "text-rose-600" : "text-amber-600"
                    }`}
                  >
                    {blendedChargebackPct.toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-lg bg-muted/30 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Gross Partner Revenue
                  </p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    {formatCurrency(totalGrossRevQuality, currency)}
                  </p>
                </div>
                <div className="rounded-lg bg-muted/30 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Net Partner Margin
                  </p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-emerald-600">
                    {formatCurrency(totalNetMarginUsd, currency)}
                  </p>
                </div>
              </div>
              <DataTable
                columns={qualityColumns}
                data={qualityRows}
                rowKey={(q) => q.id}
                searchableText={(q) => `${q.name} ${q.code} ${q.tier} ${q.qualityGrade}`}
                searchPlaceholder="Filter affiliates by quality or tier…"
                emptyTitle="No traffic quality data"
                emptyDescription="Partner traffic quality and net margin metrics appear once referred traders enter evaluations."
                pageSize={10}
              />
            </div>

            {/* Top affiliates */}
            <div className="rounded-lg border bg-card p-4">
              <p className="mb-1 text-sm font-medium">Top affiliates by commission</p>
              <p className="mb-3 text-xs text-muted-foreground">
                Ranked by earned commission — share shows each partner&apos;s weight in the {formatCurrency(earned, currency)} total.
              </p>
              <DataTable
                columns={columns}
                data={top}
                rowKey={(a) => a.id}
                searchableText={(a) => `${a.name} ${a.tier} ${a.status}`}
                searchPlaceholder="Search affiliates…"
                emptyTitle="No affiliates"
                emptyDescription={`${tenant.branding.name} has no affiliate records yet.`}
                pageSize={10}
              />
            </div>
          </>
        )}
      </PageContent>
    </Page>
  );
}
