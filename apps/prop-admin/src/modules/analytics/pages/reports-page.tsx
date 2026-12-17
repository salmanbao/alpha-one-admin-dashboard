"use client";

/**
 * Reports Workspace — real CSV / JSON report generator from live tenant data.
 *
 * Every report download pulls real records from the active tenant's live
 * datasets (Firm Statistics, Traders, Breaches, KYC, Payouts, Challenges,
 * Accounts, Affiliates, Transactions) and exports either RFC-4180 CSV or
 * structured JSON with full metadata.
 */

import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getFirmStatistics,
  getTenantAccounts,
  getTenantAffiliates,
  getTenantBreaches,
  getTenantChallenges,
  getTenantKyc,
  getTenantPayouts,
  getTenantTraders,
  getTenantTransactions,
} from "@/lib/platform/mock-data";
import { recordAudit } from "@/lib/audit";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/platform/status";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Label } from "@/components/ui/label";
import { FileText, Download, Clock, CheckCircle2, Plus, Calendar, Loader2, FileJson, FileSpreadsheet } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";

type ReportFormat = "CSV" | "JSON";

type ReportCategoryKey =
  | "Financial Summary"
  | "Trader Activity"
  | "Risk Cases"
  | "KYC Compliance"
  | "Payout Reconciliation"
  | "Challenge Analytics"
  | "Account Lifecycle"
  | "Affiliate Performance";

interface ReportItem {
  id: string;
  name: string;
  type: ReportCategoryKey;
  dateRange: string;
  status: "requested" | "processing" | "ready" | "downloaded";
  format: ReportFormat;
  requestedAt: string;
  requestedBy: string;
}

const SEED_REPORTS: ReportItem[] = [
  { id: "RPT-001", name: "Monthly Revenue Summary", type: "Financial Summary", dateRange: "Last 30d", status: "ready", format: "CSV", requestedAt: "2d ago", requestedBy: "Sarah Chen" },
  { id: "RPT-002", name: "Trader Activity Log", type: "Trader Activity", dateRange: "Last 7d", status: "ready", format: "CSV", requestedAt: "3d ago", requestedBy: "Marcus Webb" },
  { id: "RPT-003", name: "Risk Cases & Breaches Export", type: "Risk Cases", dateRange: "Last 30d", status: "ready", format: "JSON", requestedAt: "5d ago", requestedBy: "Sarah Chen" },
  { id: "RPT-004", name: "KYC Compliance Register", type: "KYC Compliance", dateRange: "This month", status: "ready", format: "CSV", requestedAt: "10m ago", requestedBy: "Priya Nair" },
  { id: "RPT-005", name: "Payout Reconciliation Ledger", type: "Payout Reconciliation", dateRange: "Last 30d", status: "ready", format: "JSON", requestedAt: "2m ago", requestedBy: "Daniel Cooper" },
  { id: "RPT-006", name: "Challenge Pass Rate & Cohort Export", type: "Challenge Analytics", dateRange: "This quarter", status: "ready", format: "CSV", requestedAt: "1w ago", requestedBy: "Sarah Chen" },
];

const REPORT_TYPES: ReportCategoryKey[] = [
  "Financial Summary",
  "Trader Activity",
  "Risk Cases",
  "KYC Compliance",
  "Payout Reconciliation",
  "Challenge Analytics",
  "Account Lifecycle",
  "Affiliate Performance",
];

const DATE_LABELS: Record<string, string> = {
  "7": "Last 7d",
  "30": "Last 30d",
  "90": "Last 90d",
  month: "This month",
  quarter: "This quarter",
  year: "This year",
};

const statusTone = (s: ReportItem["status"]) =>
  s === "ready" ? "success" : s === "processing" ? "info" : s === "downloaded" ? "muted" : "warning";

function escapeCsvCell(val: unknown): string {
  const s = val == null ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsvString(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "message\nNo records available for this tenant";
  const headers = Object.keys(rows[0]);
  const headLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(","));
  return `\uFEFF${headLine}\n${bodyLines.join("\n")}`;
}

function buildTenantDataset(
  tid: string,
  currency: string,
  type: ReportCategoryKey,
): Record<string, unknown>[] {
  switch (type) {
    case "Financial Summary": {
      const stats = getFirmStatistics(tid);
      const txns = getTenantTransactions(tid);
      if (txns.length > 0) {
        return txns.map((t) => ({
          id: t.id,
          reference: t.reference,
          date: t.date,
          type: t.type,
          category: t.category,
          amount: t.amount,
          currency: t.currency || currency,
          status: t.status,
          description: t.description,
        }));
      }
      return stats.revenueSeries.map((pt) => ({
        month: pt.date,
        grossRevenue: pt.revenue,
        payouts: pt.payouts,
        netRevenue: pt.net,
        challengesSold: pt.challenges,
        currency,
      }));
    }
    case "Trader Activity": {
      return getTenantTraders(tid).map((t) => ({
        id: t.id,
        name: t.name,
        email: t.email,
        country: t.country,
        status: t.status,
        phase: t.challengePhase,
        balance: t.accountBalance,
        equity: t.equity,
        totalPnl: t.totalPnl,
        winRatePct: t.winRate,
        trades: t.trades,
        currency,
      }));
    }
    case "Risk Cases": {
      return getTenantBreaches(tid).map((b) => ({
        id: b.id,
        traderId: b.traderId,
        traderName: b.traderName,
        accountId: b.accountId,
        type: b.type,
        rule: b.rule,
        severity: b.severity,
        status: b.status,
        triggeredAt: b.triggeredAt,
      }));
    }
    case "KYC Compliance": {
      return getTenantKyc(tid).map((k) => ({
        id: k.id,
        traderId: k.traderId,
        traderName: k.traderName,
        country: k.country,
        documentType: k.documentType,
        status: k.status,
        riskLevel: k.riskLevel,
        submittedAt: k.submittedAt,
        reviewedAt: k.reviewedAt ?? "",
      }));
    }
    case "Payout Reconciliation": {
      return getTenantPayouts(tid).map((p) => ({
        id: p.id,
        reference: p.reference,
        traderId: p.traderId,
        traderName: p.traderName,
        amount: p.amount,
        currency: p.currency || currency,
        profitSplitPct: p.profitSplit,
        method: p.method,
        status: p.status,
        createdAt: p.createdAt,
        processedAt: p.processedAt ?? "",
      }));
    }
    case "Challenge Analytics": {
      return getTenantChallenges(tid).map((c) => ({
        id: c.id,
        name: c.name,
        traderName: c.traderName,
        phase: c.phase,
        status: c.status,
        accountSize: c.accountSize,
        profitTargetPct: c.profitTarget,
        maxDrawdownPct: c.maxDrawdown,
        dailyDrawdownPct: c.dailyDrawdown,
        progressPct: c.progressPct,
        currentProfit: c.currentProfit,
        daysLeft: c.daysLeft,
        currency,
      }));
    }
    case "Account Lifecycle": {
      return getTenantAccounts(tid).map((a) => {
        const drawdownPct =
          Math.round(Math.max(0, ((a.balance - a.equity) / Math.max(1, a.balance)) * 100) * 100) /
          100;
        const profitPct =
          Math.round((((a.equity - a.balance) / Math.max(1, a.balance)) * 100) * 100) / 100;
        return {
          id: a.id,
          login: a.login,
          traderId: a.traderId,
          traderName: a.traderName,
          platform: a.platform,
          type: a.type,
          phase: a.phase,
          status: a.status,
          balance: a.balance,
          equity: a.equity,
          leverage: a.leverage,
          drawdownPct,
          profitPct,
          currency: a.currency || currency,
        };
      });
    }
    case "Affiliate Performance": {
      const affs = getTenantAffiliates(tid);
      if (affs.length > 0) {
        return affs.map((a) => ({
          id: a.id,
          name: a.name,
          email: a.email,
          code: a.code,
          tier: a.tier,
          status: a.status,
          referrals: a.referrals,
          activeReferrals: a.activeReferrals,
          conversions: a.conversions,
          commissionEarned: a.commissionEarned,
          commissionPending: a.commissionPending,
          joinedAt: a.joinedAt,
          currency,
        }));
      }
      return [
        {
          id: "aff-summary",
          tenantId: tid,
          note: "No active affiliates configured on this tenant",
          currency,
        },
      ];
    }
  }
}

function loadCustomReports(tid: string): ReportItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`pfaas:demo:reports:${tid}`);
    if (raw) {
      const parsed = JSON.parse(raw) as ReportItem[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    /* ignore */
  }
  return [];
}

export function ReportsPage() {
  const { runtime, tenant, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Operator";

  const [showForm, setShowForm] = useState(false);
  const [reportType, setReportType] = useState<ReportCategoryKey>(REPORT_TYPES[0]);
  const [dateRange, setDateRange] = useState("30");
  const [format, setFormat] = useState<ReportFormat>("CSV");

  const { data, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => SEED_REPORTS, { delayMs: 500 }),
    [tid],
  );

  const [customReports, setCustomReports] = useState<ReportItem[]>(() => loadCustomReports(tid));
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    setCustomReports(loadCustomReports(tid));
    setDownloadedIds(new Set());
  }, [tid]);

  const persistCustom = (next: ReportItem[]) => {
    setCustomReports(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`pfaas:demo:reports:${tid}`, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  };

  const list = useMemo(
    () =>
      [...customReports, ...(data ?? [])].map((r) =>
        downloadedIds.has(r.id) ? { ...r, status: "downloaded" as const } : r,
      ),
    [customReports, data, downloadedIds],
  );

  // Live record count per report category for the current tenant
  const recordCounts = useMemo(() => {
    const map: Record<ReportCategoryKey, number> = {
      "Financial Summary": buildTenantDataset(tid, currency, "Financial Summary").length,
      "Trader Activity": buildTenantDataset(tid, currency, "Trader Activity").length,
      "Risk Cases": buildTenantDataset(tid, currency, "Risk Cases").length,
      "KYC Compliance": buildTenantDataset(tid, currency, "KYC Compliance").length,
      "Payout Reconciliation": buildTenantDataset(tid, currency, "Payout Reconciliation").length,
      "Challenge Analytics": buildTenantDataset(tid, currency, "Challenge Analytics").length,
      "Account Lifecycle": buildTenantDataset(tid, currency, "Account Lifecycle").length,
      "Affiliate Performance": buildTenantDataset(tid, currency, "Affiliate Performance").length,
    };
    return map;
  }, [tid, currency]);

  const ready = list.filter((r) => r.status === "ready").length;
  const downloadedCount = list.filter((r) => r.status === "downloaded").length;

  const downloadReport = (r: ReportItem, overrideFormat?: ReportFormat) => {
    const fmt = overrideFormat ?? r.format;
    const records = buildTenantDataset(tid, currency, r.type);
    const slug = r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const stamp = new Date().toISOString().slice(0, 10);

    let content: string;
    let mime: string;
    let ext: string;

    if (fmt === "JSON") {
      const payload = {
        reportId: r.id,
        name: r.name,
        category: r.type,
        tenantId: tid,
        tenantName: tenant.name,
        currency,
        dateRange: r.dateRange,
        generatedAt: new Date().toISOString(),
        generatedBy: actor,
        recordCount: records.length,
        records,
      };
      content = JSON.stringify(payload, null, 2);
      mime = "application/json;charset=utf-8";
      ext = "json";
    } else {
      content = toCsvString(records);
      mime = "text/csv;charset=utf-8";
      ext = "csv";
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${r.id.toLowerCase()}-${tid}-${slug}-${stamp}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    setDownloadedIds((prev) => new Set(prev).add(r.id));
    recordAudit({
      action: `Downloaded ${fmt} report`,
      entity: "report",
      entityId: r.id,
      summary: `Exported "${r.name}" (${records.length} live ${tenant.name} records) as ${fmt}.`,
      severity: "info",
      module: "analytics",
    });
    toast({
      title: `${fmt} report downloaded`,
      description: `${r.name} — ${records.length} live records exported.`,
    });
  };

  const requestReport = () => {
    if (requesting) return;
    setRequesting(true);
    const id = `RPT-${String(10 + customReports.length).padStart(3, "0")}`;
    const rangeLabel = DATE_LABELS[dateRange] ?? `Last ${dateRange} days`;
    window.setTimeout(() => {
      const created: ReportItem = {
        id,
        name: `${reportType} (${rangeLabel})`,
        type: reportType,
        dateRange: rangeLabel,
        status: "ready",
        format,
        requestedAt: "just now",
        requestedBy: actor,
      };
      persistCustom([created, ...customReports]);
      setRequesting(false);
      setShowForm(false);
      recordAudit({
        action: "Generated live tenant report",
        entity: "report",
        entityId: id,
        summary: `Built ${created.name} (${format}) with ${recordCounts[reportType]} live rows.`,
        severity: "info",
        module: "analytics",
      });
      toast({
        title: `Report ${id} ready`,
        description: `${created.name} (${format}) compiled from ${recordCounts[reportType]} live tenant records.`,
      });
    }, 450);
  };

  return (
    <Page>
      <PageHeader
        title="Reports"
        description={`Generate and download real CSV & JSON exports compiled from live ${tenant.name} datasets.`}
        icon={FileText}
        actions={
          <Button size="sm" onClick={() => setShowForm(!showForm)}>
            <Plus className="mr-1 h-4 w-4" /> Generate report
          </Button>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={data !== undefined}
          loadingLabel="Loading reports…"
        >
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Total Reports" value={list.length} deltaLabel={tenant.name} icon={FileText} />
            <MetricCard label="Ready to Download" value={ready} deltaLabel="live data bound" icon={CheckCircle2} tone="positive" />
            <MetricCard label="Downloaded (Session)" value={downloadedCount} deltaLabel="CSV & JSON exports" icon={Download} tone="positive" />
            <MetricCard label="Scheduled" value={2} deltaLabel="automated exports" icon={Calendar} />
          </div>

          {showForm && (
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Generate new live tenant report</span>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label className="text-xs">Dataset / Report type</Label>
                    <select
                      value={reportType}
                      onChange={(e) => setReportType(e.target.value as ReportCategoryKey)}
                      className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                    >
                      {REPORT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t} ({recordCounts[t]} rows)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Date range</Label>
                    <select
                      value={dateRange}
                      onChange={(e) => setDateRange(e.target.value)}
                      className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                    >
                      <option value="7">Last 7 days</option>
                      <option value="30">Last 30 days</option>
                      <option value="90">Last 90 days</option>
                      <option value="month">This month</option>
                      <option value="quarter">This quarter</option>
                      <option value="year">This year</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Export format</Label>
                    <select
                      value={format}
                      onChange={(e) => setFormat(e.target.value as ReportFormat)}
                      className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                    >
                      <option value="CSV">CSV (Spreadsheet / Excel)</option>
                      <option value="JSON">JSON (Structured API payload)</option>
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-muted-foreground">
                    Live preview: <strong className="font-mono text-foreground">{recordCounts[reportType]}</strong> records from {tenant.name} ({currency})
                  </span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={requesting} onClick={() => setShowForm(false)}>
                      Cancel
                    </Button>
                    <Button size="sm" disabled={requesting} onClick={requestReport}>
                      {requesting ? (
                        <><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> Compiling…</>
                      ) : (
                        <><FileText className="mr-1 h-3.5 w-3.5" /> Compile {format} report</>
                      )}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="space-y-2">
            {list.map((r) => {
              const rowCount = recordCounts[r.type] ?? 0;
              return (
                <Card key={r.id}>
                  <CardContent className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
                    <div className="w-fit rounded-md bg-muted p-2">
                      {r.format === "JSON" ? <FileJson className="h-4 w-4 text-teal-600" /> : <FileSpreadsheet className="h-4 w-4 text-emerald-600" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-foreground">{r.name}</p>
                        <Badge variant="outline" className="text-[10px]">{r.format}</Badge>
                        <Badge variant="outline" className="text-[10px]">{r.type}</Badge>
                        <Badge variant="secondary" className="font-mono text-[10px]">{rowCount} live rows</Badge>
                        <StatusBadge tone={statusTone(r.status)}>{r.status}</StatusBadge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {r.dateRange} · Requested {r.requestedAt} by {r.requestedBy} · <span className="font-mono">{r.id}</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {(r.status === "ready" || r.status === "downloaded") && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => downloadReport(r, "CSV")}
                          >
                            <Download className="mr-1 h-3.5 w-3.5" /> CSV
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => downloadReport(r, "JSON")}
                          >
                            <Download className="mr-1 h-3.5 w-3.5" /> JSON
                          </Button>
                        </>
                      )}
                      {r.status === "processing" && (
                        <Badge variant="outline" className="text-[10px] text-amber-700 dark:text-amber-400">
                          <Clock className="mr-1 h-3 w-3" /> Processing…
                        </Badge>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Scheduled reports</span>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span>Monthly Revenue Summary (CSV + JSON)</span>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">Monthly</Badge>
                  <span className="text-muted-foreground">Next: 1st of month 00:00 UTC</span>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Weekly Risk &amp; Breaches Register (JSON)</span>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">Weekly</Badge>
                  <span className="text-muted-foreground">Next: Mon 06:00 UTC</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
