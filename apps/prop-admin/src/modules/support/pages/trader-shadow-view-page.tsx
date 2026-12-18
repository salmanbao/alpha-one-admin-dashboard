"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts, getTenantKyc, getTenantTraders } from "@/lib/platform/mock-data";
import {
  logShadowSession,
  useTraderDeskStore,
} from "@/lib/platform/trader-desk-store";

export function TraderShadowViewPage() {
  const { tenant, user } = usePlatform();
  const store = useTraderDeskStore();
  const traders = useMemo(() => getTenantTraders(tenant.id), [tenant.id]);
  const accounts = useMemo(() => getTenantAccounts(tenant.id), [tenant.id]);
  const kycRecords = useMemo(() => getTenantKyc(tenant.id), [tenant.id]);

  const [selectedTraderId, setSelectedTraderId] = useState<string>(traders[0]?.id ?? "TR-1001");
  const [reason, setReason] = useState("Support ticket troubleshooting — verify drawdown meter & payout lock");
  const [sessionActive, setSessionActive] = useState(true);

  const activeTrader = useMemo(
    () => traders.find((t) => t.id === selectedTraderId) ?? traders[0],
    [traders, selectedTraderId],
  );
  const traderAccounts = useMemo(
    () => accounts.filter((a) => a.traderId === activeTrader?.id),
    [accounts, activeTrader],
  );
  const primaryAccount = traderAccounts[0];
  const activeKycStatus = useMemo(() => {
    if (!activeTrader) return "pending";
    const match = kycRecords.find((k) => k.traderId === activeTrader.id);
    return match?.status ?? (activeTrader.status === "active" ? "approved" : "pending");
  }, [kycRecords, activeTrader]);

  const handleStartShadow = () => {
    if (!activeTrader) return;
    logShadowSession(
      activeTrader.id,
      activeTrader.name,
      user.name,
      reason.trim() || "Read-only portal verification",
    );
    setSessionActive(true);
    toast({
      title: `Shadow Session Audited (${activeTrader.name})`,
      description: "Read-only Trader Portal mirror active. All order & payout mutations are structurally locked.",
    });
  };

  return (
    <Page>
      <PageHeader
        title='Read-Only "View As Trader" Portal Shadowing'
        description="Audited read-only mirror of any trader's exact Trader Portal dashboard, trading objectives, drawdown headroom, and payout eligibility — with all mutations structurally blocked."
        icon={Eye}
      />
      <PageContent className="space-y-5">
        {/* Read-Only Guard Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            READ-ONLY SHADOW MODE ACTIVE — Order Placement, Withdrawals, Resets &amp; Profile Edits Structurally Disabled
          </div>
          <Badge variant="outline" className="border-amber-500/40 font-mono text-[10px]">
            Audited as {user.name}
          </Badge>
        </div>

        {/* Trader Selector & Session Logger */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Select Trader &amp; Log Support Shadow Session</CardTitle>
            <CardDescription className="text-xs">
              Every shadow inspection writes an immutable entry to the firm audit log before mirroring the trader view.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-xs sm:grid-cols-[240px_1fr_auto] sm:items-end">
            <div className="space-y-1">
              <Label className="text-xs">Trader Profile</Label>
              <Select value={selectedTraderId} onValueChange={setSelectedTraderId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {traders.slice(0, 15).map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.challengePhase})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="shadow-reason" className="text-xs">Audit Reason / Ticket ID</Label>
              <Input
                id="shadow-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <Button size="sm" onClick={handleStartShadow} className="h-9 gap-1.5 text-xs">
              <Eye className="h-3.5 w-3.5" />
              Log &amp; Mirror View
            </Button>
          </CardContent>
        </Card>

        {/* Mirrored Trader Portal Frame */}
        {sessionActive && activeTrader ? (
          <Card className="border-2 border-dashed border-primary/40">
            <CardHeader className="border-b bg-muted/30 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Trader Portal Mirror · {activeTrader.name}
                  </CardTitle>
                  <CardDescription className="font-mono text-xs">
                    {activeTrader.email} · {activeTrader.country} · Phase: {(activeTrader.challengePhase ?? "evaluation").toUpperCase()} · KYC:{" "}
                    {activeKycStatus.toUpperCase()}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" disabled className="h-7 gap-1 text-[11px] opacity-60">
                    <Lock className="h-3 w-3" /> Place Order (Blocked)
                  </Button>
                  <Button size="sm" variant="outline" disabled className="h-7 gap-1 text-[11px] opacity-60">
                    <Lock className="h-3 w-3" /> Request Payout (Blocked)
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard
                  label="Primary Equity"
                  value={formatCurrency(primaryAccount?.equity ?? 104250, tenant.currency)}
                  deltaLabel={`Balance ${formatCurrency(primaryAccount?.balance ?? 103800, tenant.currency)}`}
                  tone="positive"
                  icon={Wallet}
                />
                <MetricCard
                  label="Daily Loss Headroom"
                  value="3.82% left"
                  deltaLabel="Used 1.18% of 5.0% limit"
                  tone="positive"
                  icon={ShieldCheck}
                />
                <MetricCard
                  label="Max Drawdown Headroom"
                  value="7.90% left"
                  deltaLabel="Used 2.10% of 10.0% limit"
                  tone="positive"
                  icon={ShieldAlert}
                />
                <MetricCard
                  label="Payout Eligibility"
                  value={activeKycStatus === "approved" ? "Eligible" : "KYC Gate Locked"}
                  deltaLabel="Min 4/4 trading days · Consistency 21%"
                  tone={activeKycStatus === "approved" ? "positive" : "warning"}
                  icon={CheckCircle2}
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-md border p-3.5 text-xs">
                  <p className="font-semibold text-foreground">Active Challenge Rules Seen by Trader</p>
                  <ul className="mt-2 space-y-1.5 text-muted-foreground">
                    <li className="flex justify-between">
                      <span>Daily Drawdown Model</span>
                      <span className="font-mono text-foreground">5.0% Equity-Based (00:00 UTC reset)</span>
                    </li>
                    <li className="flex justify-between">
                      <span>Max Trailing / Static DD</span>
                      <span className="font-mono text-foreground">10.0% Static from Initial Balance</span>
                    </li>
                    <li className="flex justify-between">
                      <span>Consistency Cap</span>
                      <span className="font-mono text-foreground">&le; 30% single-day profit share</span>
                    </li>
                    <li className="flex justify-between">
                      <span>News Trading Window</span>
                      <span className="font-mono text-foreground">±2m Red-Folder Auto-Deduct</span>
                    </li>
                  </ul>
                </div>

                <div className="rounded-md border p-3.5 text-xs">
                  <p className="font-semibold text-foreground">Recent Audited Shadow Sessions ({store.shadowLogs.length})</p>
                  <div className="mt-2 space-y-1.5">
                    {store.shadowLogs.slice(0, 4).map((log) => (
                      <div key={log.id} className="rounded bg-muted/40 px-2.5 py-1.5">
                        <div className="flex items-center justify-between font-medium text-foreground">
                          <span>{log.traderName}</span>
                          <span className="font-mono text-[10px] text-muted-foreground">{log.id}</span>
                        </div>
                        <div className="text-[10.5px] text-muted-foreground">
                          {log.operatorName} · {log.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </PageContent>
    </Page>
  );
}
