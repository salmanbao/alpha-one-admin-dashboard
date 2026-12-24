"use client";

/**
 * Payout Provider Status — Rise (Riseworks) First-Class Rail, Prefunded Treasury
 * Escrow Monitor, Smart Rail Auto-Routing, and Contractor Invite Tracker.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/platform/status";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  DEFAULT_RISE_TREASURY_STATE,
  readRiseTreasuryState,
  writeRiseTreasuryState,
  subscribeRiseTreasury,
  getRiseTreasuryVersion,
  mutateRiseInvite,
  resolveSmartPayoutRail,
  type RiseContractorInvite,
} from "@pfaas/platform-core";
import {
  DollarSign,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Globe,
  Plug,
  Zap,
  ShieldCheck,
  Send,
  ArrowRightLeft,
  Wallet,
  UserCheck,
} from "lucide-react";

interface PayoutProvider {
  id: string;
  name: string;
  type: string;
  mode: "Tenant BYOK" | "Platform Pool";
  status: "operational" | "degraded" | "down";
  latency: string;
  pendingTxns: number;
  failedTxns: number;
  lastSuccess: string;
  currentIncident: string | null;
}

const PROVIDERS: PayoutProvider[] = [
  {
    id: "riseworks",
    name: "Rise (Riseworks)",
    type: "Global Contractor Payroll",
    mode: "Tenant BYOK",
    status: "operational",
    latency: "340ms",
    pendingTxns: 4,
    failedTxns: 0,
    lastSuccess: "4m ago",
    currentIncident: null,
  },
  {
    id: "wise",
    name: "Wise Business",
    type: "Fiat Bank Wire (SEPA / SWIFT)",
    mode: "Tenant BYOK",
    status: "operational",
    latency: "420ms",
    pendingTxns: 1,
    failedTxns: 0,
    lastSuccess: "22m ago",
    currentIncident: null,
  },
  {
    id: "confirmo",
    name: "Confirmo / NOWPayments",
    type: "Instant USDC / USDT",
    mode: "Platform Pool",
    status: "operational",
    latency: "210ms",
    pendingTxns: 2,
    failedTxns: 0,
    lastSuccess: "15m ago",
    currentIncident: null,
  },
  {
    id: "match2pay",
    name: "Match2Pay",
    type: "Crypto / Bank Transfer",
    mode: "Platform Pool",
    status: "operational",
    latency: "180ms",
    pendingTxns: 0,
    failedTxns: 0,
    lastSuccess: "1h ago",
    currentIncident: null,
  },
  {
    id: "paypal",
    name: "PayPal",
    type: "Digital Wallet",
    mode: "Tenant BYOK",
    status: "degraded",
    latency: "850ms",
    pendingTxns: 3,
    failedTxns: 2,
    lastSuccess: "45m ago",
    currentIncident: "PayPal API latency elevated — payouts taking 3–5 min to confirm",
  },
  {
    id: "skrill",
    name: "Skrill",
    type: "Digital Wallet",
    mode: "Tenant BYOK",
    status: "operational",
    latency: "320ms",
    pendingTxns: 1,
    failedTxns: 0,
    lastSuccess: "30m ago",
    currentIncident: null,
  },
];

const statusTone = (s: PayoutProvider["status"]) =>
  s === "operational" ? "success" : s === "degraded" ? "warning" : "danger";

const inviteStageTone = (stage: RiseContractorInvite["stage"]) =>
  stage === "settled"
    ? "success"
    : stage === "contractor_onboarded" || stage === "batch_dispatched"
      ? "info"
      : "warning";

const inviteStageLabel = (stage: RiseContractorInvite["stage"]) =>
  stage === "awaiting_rise_invite"
    ? "Awaiting Trader Onboarding"
    : stage === "contractor_onboarded"
      ? "Onboarded (Ready)"
      : stage === "batch_dispatched"
        ? "Rerouted / Dispatched"
        : "Settled";

export function PayoutProviderStatusPage() {
  const { navigate } = usePlatform();
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const riseVersion = useSyncExternalStore(
    subscribeRiseTreasury,
    getRiseTreasuryVersion,
    () => 0,
  );
  const riseState = useMemo(() => {
    void riseVersion;
    return isHydrated ? readRiseTreasuryState() : DEFAULT_RISE_TREASURY_STATE;
  }, [isHydrated, riseVersion]);

  const [simAmount, setSimAmount] = useState("2400");

  const operational = PROVIDERS.filter((p) => p.status === "operational").length;
  const totalFailed = PROVIDERS.reduce((s, p) => s + p.failedTxns, 0);
  const awaitingInvites = riseState.invites.filter((i) => i.stage === "awaiting_rise_invite").length;
  const availableEscrow = Math.max(0, riseState.escrowBalanceUsd - riseState.reservedBatchUsd);

  const parsedSimAmount = Number(simAmount) || 0;
  const simRail = resolveSmartPayoutRail(parsedSimAmount, riseState.autoCryptoThresholdUsd);

  const handleInviteAction = (
    invite: RiseContractorInvite,
    action: "resend_invite" | "mark_onboarded" | "dispatch_batch" | "switch_to_wise" | "switch_to_usdc",
  ) => {
    mutateRiseInvite(invite.id, action);
    recordAudit({
      action: `riseworks.${action}`,
      entity: "rise-invite",
      entityId: invite.id,
      summary: `Executed ${action.replace(/_/g, " ")} for ${invite.traderName} (${invite.payoutRef}, $${invite.amountUsd.toLocaleString()}).`,
      module: "payouts",
    });
    const labels: Record<typeof action, string> = {
      resend_invite: `Re-sent Rise onboarding invite to ${invite.traderEmail}`,
      mark_onboarded: `${invite.traderName} verified as RiseID contractor`,
      dispatch_batch: `Disbursed $${invite.amountUsd.toLocaleString()} from Riseworks Escrow`,
      switch_to_wise: `Rerouted ${invite.payoutRef} to Wise Business wire`,
      switch_to_usdc: `Rerouted ${invite.payoutRef} to Instant USDC (Confirmo)`,
    };
    toast({ title: "Riseworks Treasury Updated", description: labels[action] });
  };

  const handleThresholdUpdate = (raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 100) return;
    writeRiseTreasuryState({ ...riseState, autoCryptoThresholdUsd: Math.round(val) });
  };

  const handleToggle4Eyes = (checked: boolean) => {
    writeRiseTreasuryState({ ...riseState, fourEyes2faRequired: checked });
    toast({
      title: checked ? "4-Eyes 2FA Checker Guard Enabled" : "4-Eyes 2FA Guard Disabled",
      description: checked
        ? "Dual Finance approval + TOTP required before releasing Riseworks batch disbursements."
        : "Single-approver batch release enabled (not recommended for production).",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Payout Provider Status & Riseworks Treasury"
        description="Live prefunded Riseworks escrow monitor, contractor invite onboarding queue, smart rail auto-routing, and multi-rail health."
        icon={Globe}
      />
      <PageContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-foreground">
            <Plug className="h-4 w-4 text-primary shrink-0" />
            <span>
              <strong>Synced with BYOK Integrations Hub:</strong> Connect additional payout rails (Plane, Deel, Fireblocks, Coinbase Prime, Airwallex) with Step-Up 2FA guards &amp; failover ordering.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs"
            onClick={() => navigate("marketing-integrations")}
          >
            Open Integrations Hub
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Rise Prefunded Escrow"
            value={`$${riseState.escrowBalanceUsd.toLocaleString()}`}
            deltaLabel={`$${availableEscrow.toLocaleString()} unreserved`}
            icon={Wallet}
            tone="positive"
          />
          <MetricCard
            label="Pending Rise Invites"
            value={awaitingInvites}
            deltaLabel="contractor.onboarded gate"
            icon={Clock}
            tone={awaitingInvites > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Operational Rails"
            value={`${operational} / ${PROVIDERS.length}`}
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Smart Crypto Cutoff"
            value={`< $${riseState.autoCryptoThresholdUsd.toLocaleString()}`}
            deltaLabel="Instant USDC vs Rise"
            icon={ArrowRightLeft}
          />
        </div>

        {/* Smart Auto-Routing & 4-Eyes Treasury Policy */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Riseworks Prefunded Treasury &amp; Smart Rail Auto-Routing</span>
                </CardTitle>
                <CardDescription>
                  Prevent batch approval failures before committing payouts and automatically split small instant crypto withdrawals from high-value contractor payroll.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs">
                <span className="font-medium">4-Eyes + 2FA Batch Release</span>
                <Switch
                  checked={riseState.fourEyes2faRequired}
                  onCheckedChange={handleToggle4Eyes}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3 text-xs">
            <div className="rounded-md border bg-muted/20 p-3 space-y-1.5">
              <p className="font-semibold text-foreground">Instant USDC Cutoff ($ USD)</p>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={100}
                  step={100}
                  defaultValue={riseState.autoCryptoThresholdUsd}
                  onBlur={(e) => handleThresholdUpdate(e.target.value)}
                  className="h-8 w-28 font-mono text-xs"
                  aria-label="Smart crypto cutoff USD"
                />
                <span className="text-muted-foreground">
                  Below → Confirmo USDC · At/above → Riseworks
                </span>
              </div>
            </div>
            <div className="rounded-md border bg-muted/20 p-3 space-y-1.5">
              <p className="font-semibold text-foreground">Live Smart-Rail Routing Simulator</p>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={50}
                  value={simAmount}
                  onChange={(e) => setSimAmount(e.target.value)}
                  className="h-8 w-24 font-mono text-xs"
                  aria-label="Simulate payout amount"
                />
                <Badge
                  variant="outline"
                  className={
                    simRail === "usdc_confirmo"
                      ? "border-sky-500/40 text-sky-700 dark:text-sky-400"
                      : "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                  }
                >
                  Routes via {simRail === "usdc_confirmo" ? "Instant USDC (Confirmo)" : "Rise (Riseworks)"}
                </Badge>
              </div>
            </div>
            <div className="rounded-md border bg-muted/20 p-3 space-y-1">
              <p className="font-semibold text-foreground">Escrow Liquidity Headroom</p>
              <p className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                ${availableEscrow.toLocaleString()} available
              </p>
              <p className="text-[11px] text-muted-foreground">
                ${riseState.reservedBatchUsd.toLocaleString()} reserved in active disbursement queue
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Riseworks Contractor Invite Onboarding Queue */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCheck className="h-4 w-4 text-primary" />
              <span>Riseworks Contractor Invite &amp; Onboarding Tracker</span>
            </CardTitle>
            <CardDescription>
              Traders must accept their Riseworks email invite (`contractor.onboarded`) before funds can settle. Syncs live with Trader Portal `/payout-request`.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-y bg-muted/40 text-start text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5">Trader &amp; Payout Ref</th>
                    <th className="px-4 py-2.5">Amount</th>
                    <th className="px-4 py-2.5">Active Rail</th>
                    <th className="px-4 py-2.5">Onboarding Stage</th>
                    <th className="px-4 py-2.5">Last Webhook / Note</th>
                    <th className="px-4 py-2.5 text-end">Operator Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {riseState.invites.map((inv) => (
                    <tr key={inv.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-foreground">{inv.traderName}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">
                          {inv.payoutRef} · {inv.traderEmail}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold">
                        ${inv.amountUsd.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {inv.rail === "usdc_confirmo" ? "Instant USDC" : inv.rail}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-col gap-0.5">
                          <StatusBadge tone={inviteStageTone(inv.stage)}>
                            {inviteStageLabel(inv.stage)}
                          </StatusBadge>
                          {inv.riseId && (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {inv.riseId}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 max-w-[260px] text-[11px] text-muted-foreground">
                        {inv.lastActionNote}
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {inv.stage === "awaiting_rise_invite" && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] gap-1"
                                onClick={() => handleInviteAction(inv, "resend_invite")}
                              >
                                <Send className="h-3 w-3" /> Re-send Invite
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 text-[11px]"
                                onClick={() => handleInviteAction(inv, "mark_onboarded")}
                              >
                                Mark Onboarded
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-[11px]"
                                onClick={() => handleInviteAction(inv, "switch_to_wise")}
                              >
                                Switch to Wise
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-[11px]"
                                onClick={() => handleInviteAction(inv, "switch_to_usdc")}
                              >
                                Switch to USDC
                              </Button>
                            </>
                          )}
                          {inv.stage === "contractor_onboarded" && (
                            <Button
                              size="sm"
                              className="h-7 text-[11px] gap-1"
                              onClick={() => handleInviteAction(inv, "dispatch_batch")}
                            >
                              <CheckCircle2 className="h-3 w-3" /> Dispatch Batch
                            </Button>
                          )}
                          {(inv.stage === "settled" || inv.stage === "batch_dispatched") && (
                            <span className="text-[11px] text-muted-foreground">Completed</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {totalFailed > 0 && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-50/50 p-3 dark:bg-rose-950/20">
            <p className="flex items-center gap-2 text-sm font-medium text-rose-700 dark:text-rose-400">
              <AlertTriangle className="h-4 w-4" />
              {totalFailed} failed transaction{totalFailed === 1 ? "" : "s"} across legacy wallet rails — consider shifting traffic to Riseworks or Confirmo USDC.
            </p>
          </div>
        )}

        {/* Rail Health Cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PROVIDERS.map((p) => (
            <Card
              key={p.id}
              className={
                p.status === "degraded"
                  ? "border-amber-500/40"
                  : p.status === "down"
                    ? "border-rose-500/40"
                    : ""
              }
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <DollarSign className="h-4 w-4 text-muted-foreground" />
                      <h3 className="text-sm font-semibold">{p.name}</h3>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px]">
                        {p.type}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {p.mode}
                      </Badge>
                    </div>
                  </div>
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      p.status === "operational"
                        ? "bg-emerald-500"
                        : p.status === "degraded"
                          ? "bg-amber-500"
                          : "bg-rose-500"
                    }`}
                  />
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Latency</p>
                    <p className="font-medium tabular-nums">{p.latency}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Last success</p>
                    <p className="font-medium">{p.lastSuccess}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Pending txns</p>
                    <p className={`font-medium tabular-nums ${p.pendingTxns > 0 ? "text-amber-600" : ""}`}>
                      {p.pendingTxns}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Failed txns</p>
                    <p className={`font-medium tabular-nums ${p.failedTxns > 0 ? "text-rose-600" : ""}`}>
                      {p.failedTxns}
                    </p>
                  </div>
                </div>

                {p.currentIncident && (
                  <div className="mt-2 rounded-md border border-amber-500/20 bg-amber-50/30 p-2 dark:bg-amber-950/10">
                    <p className="flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      <Zap className="h-3 w-3" /> Active incident
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{p.currentIncident}</p>
                  </div>
                )}

                <div className="mt-2 flex items-center justify-between border-t pt-2">
                  <StatusBadge tone={statusTone(p.status)}>{p.status}</StatusBadge>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </PageContent>
    </Page>
  );
}
