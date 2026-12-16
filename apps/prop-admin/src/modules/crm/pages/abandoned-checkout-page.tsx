"use client";

/**
 * Abandoned Checkout & Pending Payment CRM Queue (route-only: `abandoned-checkouts`)
 *
 * Surfaces incomplete challenge carts and expiring crypto/bank invoices so
 * support/sales agents can assign ownership, trigger 1-click WhatsApp/Email
 * recovery templates, and attribute recovered revenue.
 */

import { useMemo, useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import { upsertSharedPromoCoupon } from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import {
  assignCheckoutAgent,
  markCheckoutRecovered,
  sendCheckoutRecovery,
  SUPPORT_AGENTS,
  useAbandonedCheckouts,
  type AbandonedCheckoutRecord,
  type AbandonedCheckoutStatus,
} from "@/modules/crm/abandoned-checkout-store";
import {
  CheckCircle2,
  Clock,
  DollarSign,
  Mail,
  MessageCircle,
  Send,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";

const RECOVERY_TEMPLATES = [
  {
    id: "crypto-expiry",
    label: "Crypto Invoice Expiring",
    body: (r: AbandonedCheckoutRecord) =>
      `Hi ${r.traderName.split(" ")[0]}, your ${r.paymentRail} invoice for the ${r.challengeTier} ($${r.cartValueUsd}) is expiring soon. Reply here if you need a refreshed address or TRC-20/ERC-20 switch!`,
  },
  {
    id: "cart-discount",
    label: "10% Recovery Voucher",
    body: (r: AbandonedCheckoutRecord) =>
      `Hi ${r.traderName.split(" ")[0]}, we saved your ${r.challengeTier} cart! Use code RECOVER10 in the next 12 hours for 10% off your evaluation fee.`,
  },
  {
    id: "card-help",
    label: "Card / 3DS Assistance",
    body: (r: AbandonedCheckoutRecord) =>
      `Hi ${r.traderName.split(" ")[0]}, noticed your card checkout for ${r.challengeTier} didn't finish (${r.dropOffStep}). We also support instant Match2Pay USDT or Apple Pay if your bank blocked 3DS.`,
  },
] as const;

function statusTone(s: AbandonedCheckoutStatus) {
  if (s === "recovered") return "success" as const;
  if (s === "whatsapp_sent" || s === "email_sent") return "info" as const;
  if (s === "expired") return "muted" as const;
  return "warning" as const;
}

function statusLabel(s: AbandonedCheckoutStatus): string {
  switch (s) {
    case "not_contacted":
      return "Not Contacted";
    case "email_sent":
      return "Email Sent";
    case "whatsapp_sent":
      return "WhatsApp Sent";
    case "recovered":
      return "Recovered";
    case "expired":
      return "Expired";
  }
}

function formatExpiry(iso?: string): string | null {
  if (!iso) return null;
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return "Expired";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m left`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m left`;
}

export function AbandonedCheckoutsPage() {
  const { runtime } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = runtime.user?.name ?? "Support Agent";
  const records = useAbandonedCheckouts();

  const [queueFilter, setQueueFilter] = useState<"all" | "abandoned_cart" | "pending_crypto_bank" | "recovered">("all");
  const [composerTarget, setComposerTarget] = useState<AbandonedCheckoutRecord | null>(null);
  const [messageText, setMessageText] = useState("");
  const [couponCode, setCouponCode] = useState("RECOVER10");

  const filtered = useMemo(() => {
    if (queueFilter === "all") return records;
    if (queueFilter === "recovered") return records.filter((r) => r.status === "recovered");
    return records.filter((r) => r.kind === queueFilter && r.status !== "recovered");
  }, [records, queueFilter]);

  const unrecoveredValue = records
    .filter((r) => r.status !== "recovered" && r.status !== "expired")
    .reduce((s, r) => s + r.cartValueUsd, 0);
  const recoveredRecords = records.filter((r) => r.status === "recovered");
  const recoveredValue = recoveredRecords.reduce((s, r) => s + r.cartValueUsd, 0);
  const pendingCryptoCount = records.filter(
    (r) => r.kind === "pending_crypto_bank" && r.status !== "recovered",
  ).length;
  const recoveryRate = records.length
    ? Math.round((recoveredRecords.length / records.length) * 100)
    : 0;

  const openComposer = (r: AbandonedCheckoutRecord) => {
    setComposerTarget(r);
    const defaultTpl =
      r.kind === "pending_crypto_bank" ? RECOVERY_TEMPLATES[0] : RECOVERY_TEMPLATES[1];
    setMessageText(defaultTpl.body(r));
    setCouponCode(r.couponOffered ?? "RECOVER10");
  };

  const handleSend = (channel: "email" | "whatsapp") => {
    if (!composerTarget || !messageText.trim()) return;
    const cleanCode = couponCode.trim().toUpperCase();
    if (cleanCode) {
      upsertSharedPromoCoupon({
        code: cleanCode,
        discountPct: 10,
        source: "recovery",
        description: `10% abandoned checkout recovery code for ${composerTarget.challengeTier}`,
        active: true,
      });
    }
    sendCheckoutRecovery(composerTarget.id, channel, messageText, actor, cleanCode || undefined);
    emitLifecycle({
      entity: { kind: "comms", id: `${composerTarget.id}-${Date.now().toString(36)}` },
      name: "comms.message-sent",
      actor: "prop-admin",
      key: `recovery:${composerTarget.id}:${Date.now()}`,
      payload: {
        channel,
        traderName: composerTarget.traderName,
        subject: `Checkout Recovery · ${composerTarget.challengeTier}`,
        body: messageText.trim(),
        couponCode: cleanCode || null,
      },
    });
    toast({
      title: channel === "whatsapp" ? "WhatsApp recovery sent" : "Recovery email sent",
      description: `Delivered to ${composerTarget.traderName}${cleanCode ? ` with live promo ${cleanCode}` : ""}.`,
    });
    setComposerTarget(null);
  };

  const handleExecuteWinBackBatch = () => {
    const targets = records.filter((r) => r.status === "not_contacted");
    if (targets.length === 0) {
      toast({
        title: "No uncontacted carts",
        description: "All pending abandoned checkouts have already received recovery outreach.",
      });
      return;
    }
    const batchCode = "WINBACK15";
    upsertSharedPromoCoupon({
      code: batchCode,
      discountPct: 15,
      source: "winback",
      description: "15% Win-Back Batch recovery offer — valid in Trader Checkout",
      active: true,
      maxRedemptions: 250,
    });
    for (const r of targets) {
      const msg = `Hi ${r.traderName.split(" ")[0]}, complete your ${r.challengeTier} checkout with live code ${batchCode} for 15% off today!`;
      sendCheckoutRecovery(r.id, "email", msg, actor, batchCode);
      emitLifecycle({
        entity: { kind: "comms", id: `winback-${r.id}-${Date.now().toString(36)}` },
        name: "comms.message-sent",
        actor: "prop-admin",
        key: `winback:${r.id}:${batchCode}`,
        payload: {
          channel: "email",
          traderName: r.traderName,
          subject: `15% Win-Back Offer (${batchCode})`,
          body: msg,
          couponCode: batchCode,
        },
      });
    }
    toast({
      title: "Win-Back Batch Executed",
      description: `Sent ${batchCode} (15% off) to ${targets.length} uncontacted trader${targets.length === 1 ? "" : "s"} & registered live in Trader Checkout.`,
    });
  };

  const handleRecover = (r: AbandonedCheckoutRecord) => {
    markCheckoutRecovered(r.id, actor);
    toast({
      title: "Checkout marked recovered",
      description: `${r.id} (${r.traderName}) · ${formatCurrency(r.cartValueUsd, currency)} attributed to recovery queue.`,
    });
    if (composerTarget?.id === r.id) setComposerTarget(null);
  };

  return (
    <Page>
      <PageHeader
        title="Abandoned Checkout & Pending Payment Queue"
        description="Recover high-intent abandoned challenge carts and expiring crypto/bank invoices via 1-click WhatsApp and Email follow-ups."
        icon={ShoppingBag}
        actions={
          <Button size="sm" onClick={handleExecuteWinBackBatch}>
            <Send className="mr-1.5 h-3.5 w-3.5" /> Execute Win-Back Batch (WINBACK15)
          </Button>
        }
      />
      <PageContent className="space-y-4">
        {/* KPI Recovery Summary */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Unrecovered Cart Value"
            value={formatCurrency(unrecoveredValue, currency)}
            icon={DollarSign}
            tone="warning"
          />
          <MetricCard
            label="Pending Crypto / Bank"
            value={pendingCryptoCount}
            icon={Clock}
            tone={pendingCryptoCount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Recovered Revenue"
            value={formatCurrency(recoveredValue, currency)}
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Recovery Rate"
            value={`${recoveryRate}%`}
            icon={TrendingUp}
            tone={recoveryRate >= 20 ? "positive" : "default"}
          />
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "all", label: `All (${records.length})` },
              {
                id: "abandoned_cart",
                label: `Abandoned Carts (${records.filter((r) => r.kind === "abandoned_cart" && r.status !== "recovered").length})`,
              },
              {
                id: "pending_crypto_bank",
                label: `Pending Crypto & Bank (${pendingCryptoCount})`,
              },
              {
                id: "recovered",
                label: `Recovered (${recoveredRecords.length})`,
              },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.id}
              size="sm"
              variant={queueFilter === tab.id ? "default" : "outline"}
              className="h-8 text-xs"
              onClick={() => setQueueFilter(tab.id)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {/* Queue Cards */}
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              No checkout records in this filter.
            </div>
          ) : (
            filtered.map((r) => {
              const expiry = formatExpiry(r.invoiceExpiresAt);
              return (
                <div
                  key={r.id}
                  className="rounded-xl border bg-card p-4 shadow-xs transition-colors hover:border-border"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-foreground">{r.id}</span>
                        <StatusBadge tone={statusTone(r.status)}>{statusLabel(r.status)}</StatusBadge>
                        <Badge variant="outline" className="text-[10px]">
                          {r.kind === "pending_crypto_bank" ? "Pending Invoice" : "Abandoned Cart"}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {r.paymentRail}
                        </Badge>
                        {expiry && r.status !== "recovered" ? (
                          <Badge
                            variant="outline"
                            className="gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
                          >
                            <Clock className="h-3 w-3" /> {expiry}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-sm font-semibold text-foreground">
                        {r.traderName}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          · {r.email} · {r.phone}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <strong className="text-foreground">{r.challengeTier}</strong> · Drop-off:{" "}
                        {r.dropOffStep}
                        {r.followUps.length > 0 ? ` · ${r.followUps.length} follow-up(s)` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="mr-2 text-right">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Cart Value
                        </p>
                        <p className="font-mono text-base font-bold text-foreground">
                          {formatCurrency(r.cartValueUsd, currency)}
                        </p>
                      </div>

                      <Select
                        value={r.assignedAgent}
                        onValueChange={(agent) => {
                          assignCheckoutAgent(r.id, agent, actor);
                          toast({
                            title: "Agent assigned",
                            description: `${r.id} assigned to ${agent}.`,
                          });
                        }}
                      >
                        <SelectTrigger className="h-8 w-36 text-xs" aria-label={`Assign agent for ${r.id}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SUPPORT_AGENTS.map((a) => (
                            <SelectItem key={a} value={a}>
                              {a}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 text-xs"
                        onClick={() => openComposer(r)}
                      >
                        <Send className="h-3.5 w-3.5" /> Follow Up
                      </Button>

                      {r.status !== "recovered" ? (
                        <Button
                          size="sm"
                          className="h-8 gap-1 text-xs"
                          onClick={() => handleRecover(r)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark Recovered
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </PageContent>

      {/* Slide-Over Recovery Composer Sheet */}
      <Sheet open={!!composerTarget} onOpenChange={(o) => !o && setComposerTarget(null)}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Recovery Composer — {composerTarget?.traderName}</SheetTitle>
            <SheetDescription>
              {composerTarget
                ? `${composerTarget.id} · ${composerTarget.challengeTier} (${formatCurrency(composerTarget.cartValueUsd, currency)}) · ${composerTarget.paymentRail}`
                : ""}
            </SheetDescription>
          </SheetHeader>

          {composerTarget ? (
            <div className="flex-1 space-y-4 overflow-y-auto py-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Quick Message Templates</Label>
                <div className="flex flex-wrap gap-1.5">
                  {RECOVERY_TEMPLATES.map((tpl) => (
                    <Button
                      key={tpl.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => setMessageText(tpl.body(composerTarget))}
                    >
                      {tpl.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="recovery-coupon" className="text-xs font-semibold">
                  Incentive Coupon (optional)
                </Label>
                <Input
                  id="recovery-coupon"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="RECOVER10"
                  className="h-8 font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="recovery-msg" className="text-xs font-semibold">
                  Outreach Message
                </Label>
                <Textarea
                  id="recovery-msg"
                  rows={5}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                />
              </div>

              {/* Follow-up history */}
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-semibold text-foreground">
                  Follow-Up History ({composerTarget.followUps.length})
                </p>
                {composerTarget.followUps.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No outreach recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {composerTarget.followUps.map((f) => (
                      <div key={f.id} className="rounded-lg border bg-muted/30 p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {f.channel}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground">
                            {f.sentBy} · {new Date(f.sentAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="mt-1 text-muted-foreground">{f.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          <SheetFooter className="flex-col gap-2 border-t pt-3 sm:flex-row sm:justify-between">
            {composerTarget && composerTarget.status !== "recovered" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => handleRecover(composerTarget)}
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Mark Recovered
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs"
                disabled={!messageText.trim()}
                onClick={() => handleSend("email")}
              >
                <Mail className="h-3.5 w-3.5" /> Send Email
              </Button>
              <Button
                type="button"
                size="sm"
                className="gap-1.5 text-xs"
                disabled={!messageText.trim()}
                onClick={() => handleSend("whatsapp")}
              >
                <MessageCircle className="h-3.5 w-3.5" /> Send WhatsApp
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </Page>
  );
}
