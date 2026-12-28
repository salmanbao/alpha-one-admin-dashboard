"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  Clock,
  Download,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  calculateClawbackDeduction,
  evaluateAffiliateRisk,
  type EvaluatedAffiliateRisk,
  type FleetAffiliatePartner,
} from "@/lib/platform/prop-ops-logic";
import {
  executeAffiliateClawback,
  updateAffiliateHoldback,
  usePropOpsStore,
} from "@/lib/platform/prop-ops-store";

interface AffiliateRow {
  partner: FleetAffiliatePartner;
  risk: EvaluatedAffiliateRisk;
}

export function AffiliateIbGovernancePage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly &&
    can(["*", "platform.security.manage", "platform.billing.manage", "platform.tenants.manage"], user);

  const { affiliates, clawbackEvents } = usePropOpsStore();

  const [riskFilter, setRiskFilter] = useState<string>("all");

  // Clawback Dialog state
  const [clawbackTarget, setClawbackTarget] = useState<FleetAffiliatePartner | null>(null);
  const [disputedFeesInput, setDisputedFeesInput] = useState<string>("12000");
  const [clawbackReason, setClawbackReason] = useState<string>("");

  // Two-operator Network-Wide Affiliate Ban state
  const [banTarget, setBanTarget] = useState<FleetAffiliatePartner | null>(null);

  const evaluatedRows = useMemo<AffiliateRow[]>(
    () =>
      affiliates.map((partner) => ({
        partner,
        risk: evaluateAffiliateRisk(partner),
      })),
    [affiliates],
  );

  const filteredRows = useMemo(() => {
    if (riskFilter === "all") return evaluatedRows;
    return evaluatedRows.filter((r) => r.risk.riskTier === riskFilter);
  }, [evaluatedRows, riskFilter]);

  const summary = useMemo(() => {
    const totalPending = affiliates.reduce((s, a) => s + a.pendingCommissionUsd, 0);
    const totalClawedBack = affiliates.reduce((s, a) => s + a.clawedBackYtdUsd, 0);
    const highRiskCount = evaluatedRows.filter(
      (r) =>
        r.risk.riskTier === "clawback_hold" || r.risk.riskTier === "network_ban_recommended",
    ).length;
    const totalFraudHits = affiliates.reduce((s, a) => s + a.consortiumFraudHits30d, 0);
    return { totalPending, totalClawedBack, highRiskCount, totalFraudHits };
  }, [affiliates, evaluatedRows]);

  const previewClawback = useMemo(() => {
    if (!clawbackTarget) return null;
    const fees = Number(disputedFeesInput);
    if (!Number.isFinite(fees) || fees <= 0) return null;
    return calculateClawbackDeduction(
      clawbackTarget.pendingCommissionUsd,
      fees,
      clawbackTarget.commissionRatePct,
    );
  }, [clawbackTarget, disputedFeesInput]);

  const handleConfirmClawback = () => {
    if (!clawbackTarget || !canManage) return;
    const fees = Number(disputedFeesInput);
    if (!Number.isFinite(fees) || fees <= 0 || !clawbackReason.trim()) {
      toast({
        title: "Invalid clawback details",
        description: "Enter a positive disputed challenge fee amount and an audit reason.",
        variant: "destructive",
      });
      return;
    }
    const ev = executeAffiliateClawback(
      clawbackTarget.id,
      Math.round(fees),
      clawbackReason.trim(),
      user.name,
    );
    if (ev) {
      toast({
        title: `Clawed back ${formatCurrency(ev.clawbackAmountUsd)}`,
        description: `Deducted from ${ev.partnerName} (${ev.affiliateCode})${ev.carryForwardBalanceUsd > 0 ? ` · ${formatCurrency(ev.carryForwardBalanceUsd)} carry-forward debt` : ""}.`,
      });
    }
    setClawbackReason("");
    setClawbackTarget(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "code", header: "Affiliate Code", value: (r) => r.partner.affiliateCode },
        { key: "name", header: "Partner Name", value: (r) => r.partner.partnerName },
        { key: "channel", header: "Channel", value: (r) => r.partner.channel },
        { key: "firms", header: "Active Prop Firms", value: (r) => r.partner.activeTenantNames.join("; ") },
        { key: "cbRate", header: "Referred Chargeback %", value: (r) => r.risk.chargebackRatePct },
        { key: "fraudRate", header: "Consortium Fraud Hit %", value: (r) => r.risk.fraudHitRatePct },
        { key: "holdback", header: "Holdback Days", value: (r) => r.partner.holdbackDays },
        { key: "pending", header: "Pending Commission USD", value: (r) => r.partner.pendingCommissionUsd },
        { key: "clawed", header: "Clawed Back YTD USD", value: (r) => r.partner.clawedBackYtdUsd },
        { key: "tier", header: "Risk Tier", value: (r) => r.risk.riskTier },
      ],
      `affiliate-ib-governance-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<AffiliateRow>[] = [
    {
      key: "partner",
      header: "Affiliate / IB & Channels",
      sortValue: (r) => r.partner.partnerName,
      cell: ({ partner }) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-foreground">{partner.partnerName}</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {partner.affiliateCode}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {partner.channel} · {partner.activeTenantNames.join(", ")}
          </p>
        </div>
      ),
    },
    {
      key: "quality",
      header: "Cohort CB / Fraud Rate",
      numeric: true,
      sortValue: (r) => r.risk.chargebackRatePct + r.risk.fraudHitRatePct,
      cell: ({ partner, risk }) => (
        <div className="font-mono text-xs tabular-nums">
          <div
            className={cn(
              "font-semibold",
              risk.chargebackRatePct >= 1.5
                ? "text-rose-700 dark:text-rose-400"
                : "text-foreground",
            )}
          >
            {risk.chargebackRatePct.toFixed(2)}% CB / {risk.fraudHitRatePct.toFixed(2)}% fraud
          </div>
          <div className="text-[10.5px] text-muted-foreground">
            {partner.referredChargebacks30d} CB · {partner.consortiumFraudHits30d} hits /{" "}
            {partner.referredOrders30d} orders
          </div>
        </div>
      ),
    },
    {
      key: "promo",
      header: "Promo Copy",
      sortValue: (r) => r.partner.promoComplianceStatus,
      cell: ({ partner }) => (
        <StatusBadge
          tone={
            partner.promoComplianceStatus === "prohibited_copy"
              ? "danger"
              : partner.promoComplianceStatus === "unverified_claims"
                ? "warning"
                : "success"
          }
        >
          {partner.promoComplianceStatus.replace(/_/g, " ")}
        </StatusBadge>
      ),
    },
    {
      key: "holdback",
      header: "Maturity Holdback",
      cell: ({ partner }) => (
        <div className="flex items-center gap-1.5">
          <Input
            type="number"
            min={7}
            max={90}
            disabled={!canManage || partner.status === "network_banned"}
            defaultValue={partner.holdbackDays}
            onBlur={(e) => {
              const days = Number(e.target.value);
              if (Number.isFinite(days) && days >= 7 && days !== partner.holdbackDays) {
                updateAffiliateHoldback(partner.id, days, user.name);
                toast({
                  title: "Commission holdback updated",
                  description: `${partner.partnerName} maturity window set to ${Math.round(days)} days.`,
                });
              }
            }}
            className="h-7 w-16 font-mono text-xs tabular-nums"
            aria-label={`Holdback days for ${partner.partnerName}`}
          />
          <span className="text-[11px] text-muted-foreground">days</span>
        </div>
      ),
    },
    {
      key: "pending",
      header: "Pending / Clawed",
      numeric: true,
      sortValue: (r) => r.partner.pendingCommissionUsd,
      cell: ({ partner }) => (
        <div className="font-mono text-xs tabular-nums">
          <div className="font-semibold text-foreground">
            {formatCurrency(partner.pendingCommissionUsd)}
          </div>
          <div className="text-[10.5px] text-rose-700 dark:text-rose-400">
            -{formatCurrency(partner.clawedBackYtdUsd)} YTD
          </div>
        </div>
      ),
    },
    {
      key: "risk",
      header: "Governance Status",
      sortValue: (r) => r.risk.riskTier,
      cell: ({ partner, risk }) => (
        <StatusBadge
          tone={
            partner.status === "network_banned" || risk.riskTier === "network_ban_recommended"
              ? "danger"
              : risk.riskTier === "clawback_hold"
                ? "warning"
                : risk.riskTier === "watch"
                  ? "info"
                  : "success"
          }
        >
          {partner.status === "network_banned"
            ? "Network Banned"
            : risk.riskTier.replace(/_/g, " ")}
        </StatusBadge>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: ({ partner }) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {canManage && partner.status !== "network_banned" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                onClick={() => {
                  setClawbackTarget(partner);
                  setDisputedFeesInput("12000");
                  setClawbackReason("");
                }}
              >
                <RotateCcw className="me-1 h-3 w-3" /> Clawback
              </Button>
              <Button
                size="sm"
                variant="destructive"
                className="h-7 px-2.5 text-xs"
                onClick={() => setBanTarget(partner)}
              >
                <Ban className="me-1 h-3 w-3" /> Network Ban
              </Button>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">
              {partner.status === "network_banned" ? "Banned" : "Read-only"}
            </span>
          )}
        </div>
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
                  summary.highRiskCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.highRiskCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.highRiskCount} high-risk affiliate/IB network
                {summary.highRiskCount === 1 ? "" : "s"} flagged across fleet
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Affiliate / IB Fraud &amp; Commission Clawback Governance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Monitor cross-tenant affiliate traffic quality, enforce commission maturity holdbacks, execute chargeback/fraud clawbacks, and issue network-wide bans synced to the Fraud Consortium Shield.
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
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("fraud-consortium")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Fraud Consortium
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("marketing-rule-compliance")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Promo Compliance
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

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Affiliate governance metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Held Pending Commissions
              </span>
              <Clock className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.totalPending)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Subject to maturity holdback &amp; clawback
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Clawed Back YTD
              </span>
              <RotateCcw className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.totalClawedBack)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Recovered from chargeback &amp; fraud cohorts
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setRiskFilter((p) =>
                p === "network_ban_recommended" ? "all" : "network_ban_recommended",
              )
            }
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                High-Risk / Ban Queue
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.highRiskCount > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.highRiskCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              CB ≥1.5% or Fraud ≥2.0% · click to filter
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Consortium Fraud Hits (30d)
              </span>
              <Users className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.totalFraudHits}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Referred traders matching consortium banlist
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Cross-Tenant Affiliate & IB Risk Directory ══ */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Cross-Tenant Affiliate &amp; Introducing Broker Risk Directory
              </CardTitle>
              <CardDescription>
                Adjust commission maturity windows inline, deduct clawbacks from pending balances, or initiate a two-operator network-wide affiliate ban.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: "All Partners" },
                  { id: "network_ban_recommended", label: "Ban Recommended" },
                  { id: "clawback_hold", label: "Clawback Hold" },
                  { id: "watch", label: "Watch" },
                  { id: "trusted", label: "Trusted" },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  size="sm"
                  variant={riskFilter === tab.id ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setRiskFilter(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="min-w-0">
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(r) => r.partner.id}
              searchableText={(r) =>
                `${r.partner.partnerName} ${r.partner.affiliateCode} ${r.partner.channel} ${r.partner.activeTenantNames.join(" ")}`
              }
              searchPlaceholder="Search affiliate code, partner, channel, or firm…"
              pageSize={10}
              emptyTitle="No affiliates match this risk tier"
              emptyDescription="Reset the risk filter to view all fleet affiliate & IB partners."
            />
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Commission Clawback Ledger ══ */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Immutable Commission Clawback &amp; Deduction Ledger
            </CardTitle>
            <CardDescription>
              Audit trail of affiliate commission reversals triggered by chargebacks, friendly-fraud rings, or prohibited promotional claims.
            </CardDescription>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Event ID</TableHead>
                  <TableHead>Affiliate / IB</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-end">Disputed Fees</TableHead>
                  <TableHead className="text-end">Commission Clawed</TableHead>
                  <TableHead className="text-end">Carry-Forward Debt</TableHead>
                  <TableHead>Executed By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {clawbackEvents.map((ev) => (
                  <TableRow key={ev.id}>
                    <TableCell className="font-mono text-xs">{ev.id}</TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">{ev.partnerName}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {ev.affiliateCode}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[280px] whitespace-normal text-xs text-muted-foreground">
                      {ev.reason}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {formatCurrency(ev.disputedFeeUsd)}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                      -{formatCurrency(ev.clawbackAmountUsd)}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {formatCurrency(ev.carryForwardBalanceUsd)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{ev.executedBy}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      {/* Execute Commission Clawback Dialog */}
      <Dialog open={Boolean(clawbackTarget)} onOpenChange={(o) => !o && setClawbackTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif">
              Execute Commission Clawback — {clawbackTarget?.partnerName}
            </DialogTitle>
            <DialogDescription>
              Reverses commission at {clawbackTarget?.commissionRatePct ?? 0}% against pending balance (
              {clawbackTarget ? formatCurrency(clawbackTarget.pendingCommissionUsd) : "$0"}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="clw-fees">Disputed / Chargeback Challenge Fees (USD)</Label>
              <Input
                id="clw-fees"
                type="number"
                min={1}
                value={disputedFeesInput}
                onChange={(e) => setDisputedFeesInput(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            {previewClawback ? (
              <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-border/80 bg-muted/20 p-3">
                <div>
                  <p className="text-[11px] text-muted-foreground">Commission Reversal</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                    -{formatCurrency(previewClawback.clawbackAmountUsd)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Remaining Pending / Debt</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-foreground tabular-nums">
                    {formatCurrency(previewClawback.remainingPendingCommissionUsd)}
                    {previewClawback.carryForwardDebtUsd > 0
                      ? ` (${formatCurrency(previewClawback.carryForwardDebtUsd)} debt)`
                      : ""}
                  </p>
                </div>
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="clw-reason">Audit Reason</Label>
              <Textarea
                id="clw-reason"
                rows={2}
                value={clawbackReason}
                onChange={(e) => setClawbackReason(e.target.value)}
                placeholder="e.g. 12 Visa chargebacks on referred cohort + synthetic KYC hit…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClawbackTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmClawback}>
              Execute Clawback
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Two-Operator Cross-Tenant Affiliate Network Ban */}
      <SensitiveActionDialog
        open={banTarget !== null}
        onOpenChange={(o) => !o && setBanTarget(null)}
        actionKey="prop_ops.affiliate_network_ban"
        twoOperator
        requireReason
        confirmPhrase={banTarget?.affiliateCode}
        title={`Network-Ban Affiliate/IB — ${banTarget?.partnerName ?? ""}`}
        consequence="Suspends this affiliate partner across ALL active prop firms on the platform, freezes pending commission payouts, and publishes its salted identifier to the Fraud Consortium Shield."
        blastRadius={[
          `Affiliate Code: ${banTarget?.affiliateCode ?? ""}`,
          `Active Prop Firms: ${banTarget?.activeTenantNames.join(", ") ?? ""}`,
          `Frozen Pending Commissions: ${banTarget ? formatCurrency(banTarget.pendingCommissionUsd) : "$0"}`,
          "Requires second operator approval in Approval Center",
        ]}
        approvalPayload={banTarget ? { affiliateId: banTarget.id } : undefined}
        beforeState={banTarget ? { status: banTarget.status } : undefined}
        afterState={{ status: "network_banned", publishedToConsortium: true }}
        onExecute={() => {
          // Executed via applyPropOpsApproval upon second-operator approval.
        }}
        onApprovalInitiated={(req) => {
          toast({
            title: "Network-wide affiliate ban queued",
            description: `Approval request ${req.id} awaits peer Risk sign-off.`,
          });
          setBanTarget(null);
        }}
      />
    </Page>
  );
}
