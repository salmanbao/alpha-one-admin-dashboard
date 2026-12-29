"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  computeMirroredRiskPreview,
  formatDisplayCurrency,
  getCopyMirrorRulesVersion,
  getUiPreferencesVersion,
  readCopyMirrorRules,
  readUiPreferences,
  resetCopyMirrorRules,
  subscribeCopyMirrorRules,
  subscribeUiPreferences,
  updateCopyMirrorRule,
  type CopyMirrorTraderRule,
} from "@pfaas/platform-core";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  Copy,
  DollarSign,
  Download,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

const MULTIPLIER_STEPS = [0.5, 1.0, 1.5, 2.0, 2.5];
const LP_TARGETS: CopyMirrorTraderRule["lpTarget"][] = [
  "PrimeXM-LD4",
  "LMAX-NY4",
  "OneZero-TY3",
  "Finalto-LD4",
];

export function CopyMirroringPage() {
  const version = useSyncExternalStore(
    subscribeCopyMirrorRules,
    getCopyMirrorRulesVersion,
    () => 0,
  );
  const uiVersion = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => 0,
  );

  const [search, setSearch] = useState("");
  const [lpFilter, setLpFilter] = useState<string>("all");
  const [resetOpen, setResetOpen] = useState(false);

  const rules = useMemo(() => {
    void version;
    return readCopyMirrorRules();
  }, [version]);

  const currency = useMemo(() => {
    void uiVersion;
    return readUiPreferences().currency;
  }, [uiVersion]);

  const enriched = useMemo(
    () =>
      rules.map((r) => ({
        ...r,
        preview: computeMirroredRiskPreview(r),
      })),
    [rules],
  );

  const visibleRules = useMemo(() => {
    return enriched.filter((r) => {
      if (lpFilter !== "all" && r.lpTarget !== lpFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          r.traderName.toLowerCase().includes(q) ||
          r.accountId.toLowerCase().includes(q) ||
          r.primaryStyle.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [enriched, lpFilter, search]);

  const activeCount = enriched.filter((r) => r.enabled).length;
  const totalMirroredExposureUsd = enriched.reduce(
    (sum, r) => sum + r.preview.mirroredExposureUsd,
    0,
  );
  const projectedDailyPnlUsd = enriched.reduce(
    (sum, r) => sum + r.preview.projectedDailyPnlUsd,
    0,
  );
  const avgSharpe =
    activeCount > 0
      ? (
          enriched.filter((r) => r.enabled).reduce((s, r) => s + r.sharpe, 0) / activeCount
        ).toFixed(2)
      : "0.00";

  const lpChartData = useMemo(() => {
    return LP_TARGETS.map((lp) => {
      const group = enriched.filter((r) => r.lpTarget === lp && r.enabled);
      const notionalK = Math.round(
        group.reduce((s, r) => s + r.preview.mirroredExposureUsd, 0) / 1_000,
      );
      const maxRiskK = Math.round(
        group.reduce((s, r) => s + r.maxDailyRiskUsd, 0) / 1_000,
      );
      return { lp, notionalK, maxRiskK };
    });
  }, [enriched]);

  const handleExportCsv = () => {
    exportToCsv(
      visibleRules,
      [
        { key: "trader", header: "Trader", value: (r) => r.traderName },
        { key: "account", header: "Account ID", value: (r) => r.accountId },
        { key: "style", header: "Style", value: (r) => r.primaryStyle },
        { key: "enabled", header: "Active", value: (r) => (r.enabled ? "Yes" : "Paused") },
        { key: "multiplier", header: "Multiplier", value: (r) => `${r.multiplier}x` },
        { key: "lp", header: "LP Venue", value: (r) => r.lpTarget },
        { key: "sharpe", header: "Sharpe", value: (r) => r.sharpe.toFixed(2) },
        { key: "winRate", header: "Win Rate (%)", value: (r) => r.winRatePct },
        { key: "exposure", header: "Mirrored Book ($)", value: (r) => Math.round(r.preview.mirroredExposureUsd) },
        { key: "dailyVar", header: "Daily Risk Cap ($)", value: (r) => r.maxDailyRiskUsd },
        { key: "riskPct", header: "VaR Util (%)", value: (r) => r.preview.riskUtilizationPct },
      ],
      `copy-mirroring-rules-${Date.now()}.csv`,
    );
    recordAudit({
      action: "Exported A-Book copy-mirroring matrix CSV",
      entity: "copy-mirror",
      module: "trading",
      summary: `Exported ${visibleRules.length} mirrored trader rule(s)`,
      severity: "info",
    });
    toast({ title: "Copy-mirroring rules exported", description: `${visibleRules.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="A-Book Copy-Mirroring Studio"
        description="Automatically mirror high-Sharpe funded traders onto live liquidity provider books with per-trader multipliers and daily VaR caps."
        icon={Copy}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv} className="gap-1.5">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setResetOpen(true)}
              className="gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Defaults
            </Button>
          </div>
        }
      />

      <PageContent>
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Mirrored Traders"
            value={`${activeCount} / ${enriched.length}`}
            deltaLabel="Live LP execution"
            icon={Copy}
            tone="positive"
          />
          <MetricCard
            label="Total Mirrored Notional"
            value={formatDisplayCurrency(totalMirroredExposureUsd, currency, {
              compact: true,
            })}
            deltaLabel="Across 4 prime LPs"
            icon={DollarSign}
          />
          <MetricCard
            label="Projected Daily Alpha"
            value={formatDisplayCurrency(projectedDailyPnlUsd, currency, {
              signed: true,
              decimals: 0,
            })}
            deltaLabel="Weighted by multiplier"
            icon={TrendingUp}
            tone="positive"
          />
          <MetricCard
            label="Mirrored Cohort Sharpe"
            value={avgSharpe}
            deltaLabel="Target ≥ 2.00"
            icon={ShieldCheck}
          />
        </div>

        {/* Interactive Recharts LP Allocation BarChart */}
        <Card className="mb-5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-primary" />
              Mirrored Exposure &amp; Daily Risk Budget by Liquidity Venue ($K)
            </CardTitle>
            <CardDescription className="text-xs">
              Live breakdown of mirrored notional book ($K) versus configured daily risk cap ($K) per LP bridge.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div data-testid="copy-mirror-lp-chart" className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={lpChartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
                  <XAxis
                    dataKey="lp"
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    tickFormatter={(v) => `$${v}k`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      borderColor: "hsl(var(--border))",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                    formatter={(val: number, name: string) => [
                      `$${val}K`,
                      name === "notionalK" ? "Mirrored Notional" : "Daily Risk Cap",
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar
                    dataKey="notionalK"
                    name="Mirrored Notional ($K)"
                    fill="#10b981"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="maxRiskK"
                    name="Daily Risk Cap ($K)"
                    fill="#3b82f6"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Per-Trader Mirroring Controls */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Eligible A-Book Signal Traders</CardTitle>
                <CardDescription className="text-xs">
                  Adjust lot multiplier, route to preferred LP bridge, or pause live mirroring immediately. Every change is audit-logged.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search trader or account…"
                  className="h-8 w-44 text-xs"
                />
                <Select value={lpFilter} onValueChange={setLpFilter}>
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <SelectValue placeholder="All LP Venues" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All LP Venues</SelectItem>
                    {LP_TARGETS.map((lp) => (
                      <SelectItem key={lp} value={lp}>
                        {lp}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {visibleRules.map((rule) => (
              <div
                key={rule.id}
                data-testid={`copy-mirror-rule-${rule.id}`}
                className={cn(
                  "flex flex-col gap-3 rounded-lg border p-4 transition-colors lg:flex-row lg:items-center lg:justify-between",
                  rule.enabled ? "border-border bg-card" : "border-border/60 bg-muted/30 opacity-80",
                )}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {rule.traderName}
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                      {rule.accountId}
                    </span>
                    <span className="text-xs text-muted-foreground">· {rule.primaryStyle}</span>
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 text-[10px] font-semibold",
                        rule.preview.status === "Optimal"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : rule.preview.status === "Elevated"
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-rose-500/15 text-rose-700 dark:text-rose-300",
                      )}
                    >
                      {rule.enabled ? `${rule.preview.status} (${rule.preview.riskUtilizationPct}% VaR)` : "Paused"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                    <span>
                      Sharpe <strong className="text-foreground">{rule.sharpe.toFixed(2)}</strong>
                    </span>
                    <span>
                      Win Rate <strong className="text-foreground">{rule.winRatePct}%</strong>
                    </span>
                    <span>
                      Mirrored Book{" "}
                      <strong className="text-foreground">
                        {formatDisplayCurrency(rule.preview.mirroredExposureUsd, currency, {
                          decimals: 0,
                        })}
                      </strong>
                    </span>
                    <span>
                      Proj. Daily{" "}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {formatDisplayCurrency(rule.preview.projectedDailyPnlUsd, currency, {
                          signed: true,
                          decimals: 0,
                        })}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Multiplier Selector */}
                  <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5">
                    {MULTIPLIER_STEPS.map((mult) => (
                      <button
                        key={mult}
                        type="button"
                        onClick={() => {
                          updateCopyMirrorRule(rule.id, { multiplier: mult });
                          recordAudit({
                            action: "Updated A-Book copy-mirror multiplier",
                            entity: "copy-mirror",
                            entityId: rule.accountId,
                            module: "trading",
                            summary: `${rule.traderName} (${rule.accountId}) multiplier changed to ${mult}x on ${rule.lpTarget}`,
                            severity: mult >= 2 ? "warning" : "info",
                          });
                          toast({
                            title: `Updated ${rule.traderName} multiplier`,
                            description: `A-Book mirror ratio set to ${mult}x on ${rule.lpTarget}.`,
                          });
                        }}
                        className={cn(
                          "rounded px-2 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors",
                          rule.multiplier === mult
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {mult}x
                      </button>
                    ))}
                  </div>

                  {/* Shadcn LP Selector */}
                  <Select
                    value={rule.lpTarget}
                    onValueChange={(nextLp) => {
                      const typedLp = nextLp as CopyMirrorTraderRule["lpTarget"];
                      updateCopyMirrorRule(rule.id, { lpTarget: typedLp });
                      recordAudit({
                        action: "Rerouted A-Book copy-mirror liquidity venue",
                        entity: "copy-mirror",
                        entityId: rule.accountId,
                        module: "trading",
                        summary: `${rule.traderName} (${rule.accountId}) routed to ${typedLp}`,
                        severity: "info",
                      });
                      toast({
                        title: `Rerouted ${rule.traderName}`,
                        description: `Mirrored fills routed to ${typedLp}.`,
                      });
                    }}
                  >
                    <SelectTrigger
                      aria-label={`Liquidity venue for ${rule.traderName}`}
                      className="h-8 w-[148px] text-xs font-medium"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LP_TARGETS.map((lp) => (
                        <SelectItem key={lp} value={lp}>
                          {lp}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <div className="flex items-center gap-2">
                    <Switch
                      checked={rule.enabled}
                      onCheckedChange={(enabled) => {
                        updateCopyMirrorRule(rule.id, { enabled });
                        recordAudit({
                          action: enabled ? "Resumed A-Book copy-mirroring" : "Paused A-Book copy-mirroring",
                          entity: "copy-mirror",
                          entityId: rule.accountId,
                          module: "trading",
                          summary: `${rule.traderName} (${rule.accountId}) mirroring ${enabled ? `resumed at ${rule.multiplier}x` : "paused (B-Book fallback)"}`,
                          severity: "warning",
                        });
                        toast({
                          title: enabled
                            ? `Resumed mirroring ${rule.traderName}`
                            : `Paused mirroring ${rule.traderName}`,
                          description: enabled
                            ? `Live A-Book fills active at ${rule.multiplier}x.`
                            : "New signal fills will remain internal B-Book only.",
                        });
                      }}
                      aria-label={`Toggle mirroring for ${rule.traderName}`}
                    />
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </PageContent>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset A-Book copy-mirroring allocations?</AlertDialogTitle>
            <AlertDialogDescription>
              This restores default multipliers, liquidity venues, and active states for all mirrored signal traders.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                resetCopyMirrorRules();
                recordAudit({
                  action: "Reset A-Book copy-mirroring rules to defaults",
                  entity: "copy-mirror",
                  module: "trading",
                  summary: "Restored default A-Book copy-mirroring multipliers and LP assignments",
                  severity: "warning",
                });
                toast({
                  title: "Mirroring rules reset",
                  description: "Restored default A-Book copy-mirroring allocations.",
                });
                setResetOpen(false);
              }}
            >
              Reset Defaults
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
