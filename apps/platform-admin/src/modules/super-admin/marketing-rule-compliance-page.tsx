"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FileSignature,
  Lock,
  Plus,
  Scale,
  ScanSearch,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  scanMarketingCopyForCompliance,
  type MarketingComplianceFinding,
  type RuleVersionSnapshot,
} from "@/lib/platform/prop-ops-logic";
import {
  logMarketingComplianceFinding,
  publishRuleVersionSnapshot,
  updateMarketingFindingStatus,
  usePropOpsStore,
} from "@/lib/platform/prop-ops-store";

export function MarketingRuleCompliancePage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const firmTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  const { ruleSnapshots, marketingFindings } = usePropOpsStore();

  // Live Marketing Claim Compliance Scanner state
  const [scanTenantId, setScanTenantId] = useState<string>(firmTenants[0]?.id ?? "tenant-alpha");
  const [scanSurface, setScanSurface] =
    useState<MarketingComplianceFinding["surface"]>("landing_page");
  const [scanRef, setScanRef] = useState<string>("beta.alpha1.io/promo/summer-pass");
  const [scanCopy, setScanCopy] = useState<string>(
    "Start trading live institutional capital from day 1 with guaranteed payouts in 24 hours and no rules on drawdowns!",
  );

  // Publish Immutable Rule Snapshot Dialog
  const [publishOpen, setPublishOpen] = useState(false);
  const [snapTenantId, setSnapTenantId] = useState<string>(firmTenants[0]?.id ?? "tenant-alpha");
  const [snapProgram, setSnapProgram] = useState<string>("Alpha 2-Step $100k Standard");
  const [snapVersion, setSnapVersion] = useState<string>("v4.3");
  const [snapDailyLoss, setSnapDailyLoss] = useState<string>("5");
  const [snapMaxDd, setSnapMaxDd] = useState<string>("10");
  const [snapConsistency, setSnapConsistency] = useState<string>("35");
  const [snapPayoutDays, setSnapPayoutDays] = useState<string>("14");
  const [snapNewsRestricted, setSnapNewsRestricted] = useState<boolean>(true);
  const [snapSimDisclosure, setSnapSimDisclosure] = useState<boolean>(true);
  const [snapSummary, setSnapSummary] = useState<string>("");

  // Two-operator checkout suspension target
  const [suspendTarget, setSuspendTarget] = useState<MarketingComplianceFinding | null>(null);

  const liveScanResult = useMemo(() => scanMarketingCopyForCompliance(scanCopy), [scanCopy]);

  const summary = useMemo(() => {
    const activeSnapshots = ruleSnapshots.filter((s) => s.status === "active_checkout").length;
    const missingSimDisclosure = ruleSnapshots.filter(
      (s) => !s.simulationDisclosureIncluded,
    ).length;
    const openCriticalFindings = marketingFindings.filter(
      (f) => f.severity === "critical_violation" && f.status !== "resolved",
    ).length;
    const grandfatheredTraders = ruleSnapshots
      .filter((s) => s.status === "grandfathered")
      .reduce((s, x) => s + x.enrolledTradersCount, 0);
    return {
      activeSnapshots,
      missingSimDisclosure,
      openCriticalFindings,
      grandfatheredTraders,
    };
  }, [ruleSnapshots, marketingFindings]);

  const handleLogFindingFromScanner = () => {
    if (!canManage) return;
    if (liveScanResult.hits.length === 0) {
      toast({
        title: "Copy passed all checks",
        description: "No regulatory or simulation-disclosure violations detected to log.",
      });
      return;
    }
    const tenant = firmTenants.find((t) => t.id === scanTenantId);
    const primaryHit = liveScanResult.hits[0];
    const created = logMarketingComplianceFinding(
      {
        tenantId: scanTenantId,
        tenantName: tenant?.name ?? scanTenantId,
        surface: scanSurface,
        urlOrRef: scanRef.trim() || "manual-copy-audit",
        snippet: scanCopy.trim().slice(0, 180),
        regulatorTag: primaryHit.regulator,
        severity: liveScanResult.verdict === "critical_violation" ? "critical_violation" : "warning",
        slaDueAt: new Date(Date.now() + 48 * 3_600_000).toISOString(),
      },
      user.name,
    );
    toast({
      title: `Compliance finding logged (${created.id})`,
      description: `${created.regulatorTag} alert created for ${created.tenantName} with 48h remediation SLA.`,
    });
  };

  const handlePublishSnapshot = () => {
    if (!canManage) return;
    const daily = Number(snapDailyLoss);
    const dd = Number(snapMaxDd);
    const cons = Number(snapConsistency);
    const cycle = Number(snapPayoutDays);
    if (!snapProgram.trim() || !snapVersion.trim() || !Number.isFinite(daily) || !Number.isFinite(dd)) {
      toast({
        title: "Incomplete rule snapshot",
        description: "Provide program name, version tag, and valid numeric risk rules.",
        variant: "destructive",
      });
      return;
    }
    const tenant = firmTenants.find((t) => t.id === snapTenantId);
    const created = publishRuleVersionSnapshot(
      {
        tenantId: snapTenantId,
        tenantName: tenant?.name ?? snapTenantId,
        programName: snapProgram.trim(),
        versionTag: snapVersion.trim(),
        maxDailyLossPct: daily,
        maxTrailingDrawdownPct: dd,
        consistencyRulePct: Number.isFinite(cons) ? cons : 35,
        newsTradingRestricted: snapNewsRestricted,
        payoutCycleDays: Number.isFinite(cycle) ? cycle : 14,
        simulationDisclosureIncluded: snapSimDisclosure,
        publishedBy: user.name,
        changeSummary:
          snapSummary.trim() ||
          `Published ${snapVersion.trim()} checkout contract snapshot with immutable SHA-256 hash.`,
      },
      user.name,
    );
    toast({
      title: `Rule snapshot ${created.versionTag} locked`,
      description: `Hash ${created.contentHash} active at checkout; prior cohorts automatically grandfathered.`,
    });
    setSnapSummary("");
    setPublishOpen(false);
  };

  const handleExportCsv = () => {
    exportToCsv(
      ruleSnapshots,
      [
        { key: "tenant", header: "Prop Firm", value: (r) => r.tenantName },
        { key: "program", header: "Challenge Program", value: (r) => r.programName },
        { key: "version", header: "Version", value: (r) => r.versionTag },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "enrolled", header: "Enrolled Traders", value: (r) => r.enrolledTradersCount },
        { key: "simDisclosure", header: "Simulation Disclosure", value: (r) => (r.simulationDisclosureIncluded ? "Yes" : "MISSING") },
        { key: "hash", header: "Immutable SHA-256 Digest", value: (r) => r.contentHash },
        { key: "effective", header: "Effective UTC", value: (r) => r.effectiveFromUtc },
      ],
      `rule-version-snapshots-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const snapshotColumns: Column<RuleVersionSnapshot>[] = [
    {
      key: "program",
      header: "Firm & Challenge Program",
      sortValue: (s) => `${s.tenantName} ${s.programName}`,
      cell: (s) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-foreground">{s.tenantName}</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {s.versionTag}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">{s.programName}</p>
        </div>
      ),
    },
    {
      key: "terms",
      header: "Locked Contract Rules",
      cell: (s) => (
        <div className="font-mono text-[11px] text-foreground tabular-nums">
          DD {s.maxDailyLossPct}%/{s.maxTrailingDrawdownPct}% · Cons {s.consistencyRulePct}% ·{" "}
          {s.payoutCycleDays}d payout
          <p className="font-sans text-[11px] text-muted-foreground">
            {s.newsTradingRestricted ? "News restricted" : "News allowed"} · {s.enrolledTradersCount.toLocaleString()} traders bound
          </p>
        </div>
      ),
    },
    {
      key: "disclosure",
      header: "Simulated Disclosure",
      sortValue: (s) => (s.simulationDisclosureIncluded ? 1 : 0),
      cell: (s) => (
        <StatusBadge tone={s.simulationDisclosureIncluded ? "success" : "danger"}>
          {s.simulationDisclosureIncluded ? "Verified in ToS" : "Missing Disclosure"}
        </StatusBadge>
      ),
    },
    {
      key: "hash",
      header: "Checkout Hash",
      cell: (s) => (
        <div className="font-mono text-[11px] text-muted-foreground">
          <div className="font-medium text-foreground">{s.contentHash}</div>
          <div>{s.effectiveFromUtc.slice(0, 10)}</div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Cohort Status",
      sortValue: (s) => s.status,
      cell: (s) => (
        <StatusBadge
          tone={
            s.status === "active_checkout"
              ? "success"
              : s.status === "grandfathered"
                ? "info"
                : "muted"
          }
        >
          {s.status.replace(/_/g, " ")}
        </StatusBadge>
      ),
    },
  ];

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
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  summary.openCriticalFindings > 0 || summary.missingSimDisclosure > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.openCriticalFindings > 0 || summary.missingSimDisclosure > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.openCriticalFindings > 0
                  ? `${summary.openCriticalFindings} critical ESMA/FTC/MetaQuotes claim violation${summary.openCriticalFindings === 1 ? "" : "s"}`
                  : "All active checkout rule versions verified"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Marketing Claims &amp; Immutable Rule-Version Ledger
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Enforce ESMA, CFTC, FCA, and MetaQuotes simulated-account disclosures across tenant copy, and cryptographically bind traders to the exact Challenge Rule &amp; ToS snapshot signed at checkout.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export Ledger
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("jurisdiction-matrix")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Scale className="h-3.5 w-3.5" /> Geo-Fence Matrix
            </Button>
            {canManage ? (
              <Button
                size="sm"
                onClick={() => setPublishOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" /> Lock Rule Snapshot
              </Button>
            ) : null}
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

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Marketing and rule compliance metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Active Checkout Snapshots
              </span>
              <FileSignature className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.activeSnapshots}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              SHA-256 contract bindings live
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Grandfathered Cohorts
              </span>
              <FileCheck2 className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.grandfatheredTraders.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Protected against retroactive rule edits
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Open Critical Claim Violations
              </span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.openCriticalFindings > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.openCriticalFindings}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              ESMA / FTC / MetaQuotes enforcement risks
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Missing Sim-Disclosure Snapshots
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.missingSimDisclosure > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.missingSimDisclosure}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Legacy versions requiring disclosure update
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Live Regulatory Marketing Claim Scanner ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ScanSearch className="h-4 w-4 text-primary" />
              Live Marketing Claim &amp; Simulation-Disclosure Compliance Scanner
            </CardTitle>
            <CardDescription>
              Audit tenant landing pages, checkout banners, or affiliate ad copy against ESMA MiFID II, CFTC, FCA Consumer Duty, FTC, and MetaQuotes white-label rules.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Prop Firm</Label>
                  <Select value={scanTenantId} onValueChange={setScanTenantId}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {firmTenants.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Surface</Label>
                  <Select
                    value={scanSurface}
                    onValueChange={(v) => setScanSurface(v as MarketingComplianceFinding["surface"])}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="landing_page">Landing Page</SelectItem>
                      <SelectItem value="checkout_modal">Checkout Modal</SelectItem>
                      <SelectItem value="affiliate_creative">Affiliate Creative</SelectItem>
                      <SelectItem value="social_ad">Social Ad</SelectItem>
                      <SelectItem value="terms_pdf">Terms PDF</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="scan-ref" className="text-xs">
                    URL / Ad Reference
                  </Label>
                  <Input
                    id="scan-ref"
                    value={scanRef}
                    onChange={(e) => setScanRef(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="scan-copy" className="text-xs">
                  Marketing / Checkout Copy to Audit
                </Label>
                <Textarea
                  id="scan-copy"
                  rows={3}
                  value={scanCopy}
                  onChange={(e) => setScanCopy(e.target.value)}
                  placeholder="Paste landing page headline, affiliate script, or checkout disclaimer…"
                  className="text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <StatusBadge
                    tone={
                      liveScanResult.verdict === "critical_violation"
                        ? "danger"
                        : liveScanResult.verdict === "warning"
                          ? "warning"
                          : "success"
                    }
                  >
                    {liveScanResult.verdict.replace(/_/g, " ")} (Risk {liveScanResult.riskScore}/100)
                  </StatusBadge>
                  <span className="text-muted-foreground">
                    {liveScanResult.hasSimulationDisclosure
                      ? "Simulated-account disclosure detected"
                      : "No simulated-account disclosure found"}
                  </span>
                </div>
                {canManage ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={liveScanResult.hits.length === 0}
                    onClick={handleLogFindingFromScanner}
                  >
                    Log Finding to Enforcement Queue
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-border/80 bg-muted/20 p-3.5 lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Detected Regulatory Citations ({liveScanResult.hits.length})
              </p>
              {liveScanResult.hits.length === 0 ? (
                <div className="flex items-center gap-2 py-4 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Copy complies with simulated-trading disclosure and claim rules.
                </div>
              ) : (
                <div className="space-y-2">
                  {liveScanResult.hits.map((hit) => (
                    <div
                      key={`${hit.ruleId}-${hit.matchedText}`}
                      className="rounded-md border border-border bg-card p-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-mono font-semibold text-foreground">
                          {hit.ruleId} · {hit.regulator}
                        </span>
                        <StatusBadge
                          tone={hit.severity === "critical_violation" ? "danger" : "warning"}
                        >
                          {hit.severity === "critical_violation" ? "Critical" : "Warning"}
                        </StatusBadge>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-rose-700 dark:text-rose-400">
                        Matched: &ldquo;{hit.matchedText}&rdquo;
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">{hit.guidance}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Enforcement Queue for Marketing Violations ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Active Marketing &amp; Disclosure Remediation Queue
            </CardTitle>
            <CardDescription>
              Suspending a tenant&apos;s checkout due to unresolved critical marketing violations routes through two-operator Maker-Checker approval.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Prop Firm &amp; Surface</TableHead>
                  <TableHead>Regulator</TableHead>
                  <TableHead>Flagged Snippet</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-end">Enforcement</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {marketingFindings.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="min-w-[160px]">
                      <div className="font-medium text-foreground">{f.tenantName}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {f.surface.replace(/_/g, " ")} · {f.urlOrRef}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10.5px]">
                        {f.regulatorTag}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[320px] whitespace-normal text-xs text-muted-foreground">
                      {f.snippet}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        tone={
                          f.status === "resolved"
                            ? "success"
                            : f.status === "checkout_suspended"
                              ? "danger"
                              : f.severity === "critical_violation"
                                ? "danger"
                                : "warning"
                        }
                      >
                        {f.status.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-end">
                      {canManage && f.status !== "resolved" ? (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs"
                            onClick={() => {
                              updateMarketingFindingStatus(f.id, "resolved", user.name);
                              toast({
                                title: "Finding marked resolved",
                                description: `Verified compliant remediation for ${f.tenantName}.`,
                              });
                            }}
                          >
                            Mark Resolved
                          </Button>
                          {f.status !== "checkout_suspended" ? (
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => setSuspendTarget(f)}
                            >
                              Suspend Checkout
                            </Button>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {f.status === "resolved" ? "Verified" : "Read-only"}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* ══ ZONE 5: Immutable Rule-Version Snapshot Registry ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Immutable Checkout Rule-Version Snapshot Ledger
            </CardTitle>
            <CardDescription>
              Every challenge purchase records its exact SHA-256 rule hash so traders are evaluated strictly against the rules they agreed to at checkout—eliminating retroactive breach disputes and strengthening CE 3.0 chargeback representment.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={snapshotColumns}
              data={ruleSnapshots}
              rowKey={(s) => s.id}
              searchableText={(s) => `${s.tenantName} ${s.programName} ${s.versionTag} ${s.contentHash}`}
              searchPlaceholder="Search firm, program, version, or SHA-256 hash…"
              pageSize={10}
              emptyTitle="No rule snapshots recorded"
              emptyDescription="Publish a rule version snapshot to lock contract terms at checkout."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Lock New Rule-Version Snapshot Dialog */}
      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-serif">Publish Immutable Rule-Version Snapshot</DialogTitle>
            <DialogDescription>
              Locks a new cryptographic SHA-256 rule version for future checkouts and automatically grandfathers existing trader cohorts on prior versions.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Prop Firm</Label>
                <Select value={snapTenantId} onValueChange={setSnapTenantId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {firmTenants.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sn-ver">Version Tag</Label>
                <Input
                  id="sn-ver"
                  value={snapVersion}
                  onChange={(e) => setSnapVersion(e.target.value)}
                  placeholder="e.g. v4.3"
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sn-prog">Challenge Program Name</Label>
              <Input
                id="sn-prog"
                value={snapProgram}
                onChange={(e) => setSnapProgram(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="sn-dl">Daily Loss %</Label>
                <Input
                  id="sn-dl"
                  type="number"
                  value={snapDailyLoss}
                  onChange={(e) => setSnapDailyLoss(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sn-dd">Max DD %</Label>
                <Input
                  id="sn-dd"
                  type="number"
                  value={snapMaxDd}
                  onChange={(e) => setSnapMaxDd(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sn-cons">Consistency %</Label>
                <Input
                  id="sn-cons"
                  type="number"
                  value={snapConsistency}
                  onChange={(e) => setSnapConsistency(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sn-pay">Payout Days</Label>
                <Input
                  id="sn-pay"
                  type="number"
                  value={snapPayoutDays}
                  onChange={(e) => setSnapPayoutDays(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-md border p-2.5">
                <span className="font-medium">News Trading Restricted</span>
                <Switch checked={snapNewsRestricted} onCheckedChange={setSnapNewsRestricted} />
              </div>
              <div className="flex items-center justify-between rounded-md border p-2.5">
                <span className="font-medium">Simulated Account Disclosure</span>
                <Switch checked={snapSimDisclosure} onCheckedChange={setSnapSimDisclosure} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sn-sum">Change Summary</Label>
              <Textarea
                id="sn-sum"
                rows={2}
                value={snapSummary}
                onChange={(e) => setSnapSummary(e.target.value)}
                placeholder="Describe rule changes for audit & trader changelog…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handlePublishSnapshot}>Lock &amp; Publish Snapshot</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Two-Operator Non-Compliant Checkout Suspension */}
      <SensitiveActionDialog
        open={suspendTarget !== null}
        onOpenChange={(o) => !o && setSuspendTarget(null)}
        actionKey="prop_ops.marketing_checkout_suspend"
        twoOperator
        requireReason
        tenantId={suspendTarget?.tenantId}
        title={`Suspend Checkout for Marketing Violation — ${suspendTarget?.tenantName ?? ""}`}
        consequence="Temporarily pauses public challenge checkout on this tenant until prohibited earnings/live-capital claims are removed and mandatory simulated-trading disclosures are verified."
        blastRadius={[
          `Tenant: ${suspendTarget?.tenantName ?? ""}`,
          `Regulator: ${suspendTarget?.regulatorTag ?? ""}`,
          "Requires second operator approval in Approval Center",
        ]}
        approvalPayload={suspendTarget ? { findingId: suspendTarget.id } : undefined}
        beforeState={suspendTarget ? { status: suspendTarget.status } : undefined}
        afterState={{ status: "checkout_suspended" }}
        onExecute={() => {
          // Executed via applyPropOpsApproval upon second-operator approval.
        }}
        onApprovalInitiated={(req) => {
          toast({
            title: "Checkout suspension submitted",
            description: `Approval request ${req.id} queued for second-operator Compliance sign-off.`,
          });
          setSuspendTarget(null);
        }}
      />
    </Page>
  );
}
