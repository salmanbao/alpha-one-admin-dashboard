"use client";

/**
 * Abandoned Checkout & Pending Payment CRM Queue (route-only: `abandoned-checkouts`)
 *
 * Surfaces incomplete challenge carts and expiring crypto/bank invoices so
 * support/sales agents can assign ownership, trigger 1-click WhatsApp/Email
 * recovery templates, reissue links or switch rails (Crypto ↔ Card), and
 * attribute net recovered revenue after promo discounts.
 */

import { useMemo, useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  listSharedPromoCoupons,
  upsertSharedPromoCoupon,
  type SharedPromoCoupon,
} from "@pfaas/platform-core";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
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
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  Link2,
  Mail,
  MessageCircle,
  Search,
  Send,
  ShoppingBag,
  TrendingUp,
  X,
} from "lucide-react";

type PaymentRail = AbandonedCheckoutRecord["paymentRail"];

interface RailLinkOverride {
  paymentRail?: PaymentRail;
  invoiceExpiresAt?: string;
  reissuedUrl?: string;
  reissuedAt?: string;
  switchedFrom?: PaymentRail;
}

const ALL_RAILS: PaymentRail[] = [
  "Card / Stripe",
  "Match2Pay Crypto",
  "NOWPayments",
  "Bank Wire",
];

const ALL_STATUSES: AbandonedCheckoutStatus[] = [
  "not_contacted",
  "email_sent",
  "whatsapp_sent",
  "recovered",
  "expired",
];

function loadRailOverrides(): Record<string, RailLinkOverride> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem("pfaas:demo:abandoned-checkout-rail-overrides");
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, RailLinkOverride>) : {};
  } catch {
    return {};
  }
}

function saveRailOverrides(next: Record<string, RailLinkOverride>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      "pfaas:demo:abandoned-checkout-rail-overrides",
      JSON.stringify(next),
    );
  } catch {
    /* ignore storage quota errors */
  }
}

function isCryptoRail(rail: PaymentRail): boolean {
  return rail === "Match2Pay Crypto" || rail === "NOWPayments";
}

function buildCheckoutUrl(recordId: string, rail: PaymentRail, token: string): string {
  const railSlug = isCryptoRail(rail)
    ? "crypto-usdt"
    : rail === "Bank Wire"
      ? "wire"
      : "card-stripe";
  return `https://checkout.alphaone.io/resume/${recordId.toLowerCase()}?rail=${railSlug}&t=${token}`;
}

function resolveDiscountPct(code: string | undefined, coupons: SharedPromoCoupon[]): number {
  if (!code?.trim()) return 0;
  const norm = code.trim().toUpperCase();
  const match = coupons.find((c) => c.code.toUpperCase() === norm);
  if (match) return Math.max(0, Math.min(100, match.discountPct));
  const trailing = norm.match(/(\d{1,2})$/);
  if (trailing) {
    const parsed = Number(trailing[1]);
    if (parsed >= 5 && parsed <= 90) return parsed;
  }
  return 0;
}

function computeNetCartValue(
  cartValueUsd: number,
  couponCode: string | undefined,
  coupons: SharedPromoCoupon[],
): { gross: number; discountPct: number; discountUsd: number; net: number } {
  const discountPct = resolveDiscountPct(couponCode, coupons);
  const discountUsd = Number(((cartValueUsd * discountPct) / 100).toFixed(2));
  const net = Number(Math.max(0, cartValueUsd - discountUsd).toFixed(2));
  return { gross: cartValueUsd, discountPct, discountUsd, net };
}

function attributedChannelFor(r: AbandonedCheckoutRecord): "whatsapp" | "email" | "direct" {
  const outreach = r.followUps.find((f) => f.channel === "whatsapp" || f.channel === "email");
  if (outreach?.channel === "whatsapp") return "whatsapp";
  if (outreach?.channel === "email") return "email";
  if (r.status === "whatsapp_sent") return "whatsapp";
  if (r.status === "email_sent") return "email";
  return "direct";
}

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
  const rawRecords = useAbandonedCheckouts();

  const [railOverrides, setRailOverrides] = useState<Record<string, RailLinkOverride>>(
    () => loadRailOverrides(),
  );
  const [couponRefreshTick, setCouponRefreshTick] = useState(0);
  const [queueFilter, setQueueFilter] = useState<
    "all" | "abandoned_cart" | "pending_crypto_bank" | "recovered"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [railFilter, setRailFilter] = useState<"all" | PaymentRail>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | AbandonedCheckoutStatus>("all");

  const [composerTargetId, setComposerTargetId] = useState<string | null>(null);
  const [messageText, setMessageText] = useState("");
  const [couponCode, setCouponCode] = useState("RECOVER10");

  const sharedCoupons = useMemo(() => {
    void couponRefreshTick;
    return listSharedPromoCoupons();
  }, [couponRefreshTick]);

  // Merge rail/link overrides on top of store records so switched rails & reissued expiry stay live
  const records = useMemo(() => {
    return rawRecords.map((r) => {
      const ov = railOverrides[r.id];
      if (!ov) return r;
      return {
        ...r,
        paymentRail: ov.paymentRail ?? r.paymentRail,
        invoiceExpiresAt: ov.invoiceExpiresAt ?? r.invoiceExpiresAt,
      };
    });
  }, [rawRecords, railOverrides]);

  const composerTarget = useMemo(
    () => (composerTargetId ? records.find((r) => r.id === composerTargetId) ?? null : null),
    [records, composerTargetId],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (queueFilter === "recovered" && r.status !== "recovered") return false;
      if (
        (queueFilter === "abandoned_cart" || queueFilter === "pending_crypto_bank") &&
        (r.kind !== queueFilter || r.status === "recovered")
      ) {
        return false;
      }
      if (railFilter !== "all" && r.paymentRail !== railFilter) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (q) {
        const hay =
          `${r.id} ${r.traderName} ${r.email} ${r.phone} ${r.challengeTier} ${r.dropOffStep} ${r.paymentRail} ${r.couponOffered ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, queueFilter, railFilter, statusFilter, searchQuery]);

  const hasActiveFilters =
    searchQuery.trim() !== "" || railFilter !== "all" || statusFilter !== "all";

  // KPI metrics including Net Recovered Revenue after promo discount
  const unrecoveredValue = records
    .filter((r) => r.status !== "recovered" && r.status !== "expired")
    .reduce((s, r) => s + r.cartValueUsd, 0);
  const recoveredRecords = records.filter((r) => r.status === "recovered");
  const recoveryTotals = useMemo(() => {
    let gross = 0;
    let net = 0;
    let discountTotal = 0;
    for (const r of recoveredRecords) {
      const calc = computeNetCartValue(r.cartValueUsd, r.couponOffered, sharedCoupons);
      gross += calc.gross;
      net += calc.net;
      discountTotal += calc.discountUsd;
    }
    return {
      gross: Number(gross.toFixed(2)),
      net: Number(net.toFixed(2)),
      discountTotal: Number(discountTotal.toFixed(2)),
    };
  }, [recoveredRecords, sharedCoupons]);

  const pendingCryptoCount = records.filter(
    (r) => r.kind === "pending_crypto_bank" && r.status !== "recovered",
  ).length;
  const recoveryRate = records.length
    ? Math.round((recoveredRecords.length / records.length) * 100)
    : 0;

  // Recovery Funnel & Channel Attribution (WhatsApp vs Email)
  const funnelStats = useMemo(() => {
    const total = records.length;
    const contacted = records.filter(
      (r) =>
        r.status === "email_sent" ||
        r.status === "whatsapp_sent" ||
        r.status === "recovered" ||
        r.followUps.some((f) => f.channel === "email" || f.channel === "whatsapp"),
    );
    const recovered = records.filter((r) => r.status === "recovered");

    const buildChannelStats = (ch: "whatsapp" | "email") => {
      const touched = records.filter(
        (r) =>
          r.followUps.some((f) => f.channel === ch) ||
          (ch === "whatsapp" && r.status === "whatsapp_sent") ||
          (ch === "email" && r.status === "email_sent"),
      );
      const attributed = recovered.filter((r) => attributedChannelFor(r) === ch);
      const netRev = attributed.reduce(
        (sum, r) => sum + computeNetCartValue(r.cartValueUsd, r.couponOffered, sharedCoupons).net,
        0,
      );
      const convPct = touched.length > 0 ? Math.round((attributed.length / touched.length) * 100) : 0;
      return {
        touched: touched.length,
        recovered: attributed.length,
        convPct,
        netRev: Number(netRev.toFixed(2)),
      };
    };

    const whatsapp = buildChannelStats("whatsapp");
    const email = buildChannelStats("email");
    const contactedPct = total > 0 ? Math.round((contacted.length / total) * 100) : 0;
    const recoveredOfContactedPct =
      contacted.length > 0 ? Math.round((recovered.length / contacted.length) * 100) : 0;

    return {
      total,
      contacted: contacted.length,
      recovered: recovered.length,
      contactedPct,
      recoveredOfContactedPct,
      whatsapp,
      email,
    };
  }, [records, sharedCoupons]);

  // Existing promo preview inside composer (never silently downgrades existing codes)
  const composerCouponMatch = useMemo(() => {
    const clean = couponCode.trim().toUpperCase();
    if (!clean) return undefined;
    return sharedCoupons.find((c) => c.code.toUpperCase() === clean);
  }, [couponCode, sharedCoupons]);

  const openComposer = (r: AbandonedCheckoutRecord) => {
    setComposerTargetId(r.id);
    const defaultTpl =
      r.kind === "pending_crypto_bank" ? RECOVERY_TEMPLATES[0] : RECOVERY_TEMPLATES[1];
    const ov = railOverrides[r.id];
    const baseMsg = defaultTpl.body(r);
    setMessageText(ov?.reissuedUrl ? `${baseMsg}\n\nResume link: ${ov.reissuedUrl}` : baseMsg);
    setCouponCode(r.couponOffered ?? "RECOVER10");
  };

  const handleReissueLink = (r: AbandonedCheckoutRecord) => {
    const token = Date.now().toString(36).slice(-6);
    const url = buildCheckoutUrl(r.id, r.paymentRail, token);
    const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();
    const nextOverrides: Record<string, RailLinkOverride> = {
      ...railOverrides,
      [r.id]: {
        ...railOverrides[r.id],
        paymentRail: r.paymentRail,
        invoiceExpiresAt: expiresAt,
        reissuedUrl: url,
        reissuedAt: new Date().toISOString(),
      },
    };
    setRailOverrides(nextOverrides);
    saveRailOverrides(nextOverrides);

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url);
    }

    recordAudit({
      action: "Reissued checkout payment link",
      entity: "abandoned-checkout",
      entityId: r.id,
      summary: `${actor} reissued ${r.paymentRail} payment link for ${r.id} (${r.traderName}, valid 60m).`,
      module: "crm",
      severity: "info",
      actor,
    });
    emitLifecycle({
      entity: { kind: "comms", id: `reissue-${r.id}-${token}` },
      name: "comms.message-sent",
      actor: "prop-admin",
      key: `reissue:${r.id}:${token}`,
      payload: {
        channel: "system",
        traderName: r.traderName,
        subject: `Reissued ${r.paymentRail} payment link · ${r.challengeTier}`,
        body: `Reissued 60m checkout link (${url})`,
        paymentRail: r.paymentRail,
        url,
        expiresAt,
      },
    });
    toast({
      title: "Payment link reissued & copied",
      description: `Fresh 60m ${r.paymentRail} link created for ${r.traderName}: ${url}`,
    });
  };

  const handleSwitchRail = (r: AbandonedCheckoutRecord) => {
    const nextRail: PaymentRail = isCryptoRail(r.paymentRail)
      ? "Card / Stripe"
      : "Match2Pay Crypto";
    const token = Date.now().toString(36).slice(-6);
    const url = buildCheckoutUrl(r.id, nextRail, token);
    const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();
    const nextOverrides: Record<string, RailLinkOverride> = {
      ...railOverrides,
      [r.id]: {
        ...railOverrides[r.id],
        paymentRail: nextRail,
        switchedFrom: r.paymentRail,
        invoiceExpiresAt: expiresAt,
        reissuedUrl: url,
        reissuedAt: new Date().toISOString(),
      },
    };
    setRailOverrides(nextOverrides);
    saveRailOverrides(nextOverrides);

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url);
    }

    recordAudit({
      action: "Switched checkout payment rail",
      entity: "abandoned-checkout",
      entityId: r.id,
      summary: `${actor} switched ${r.id} (${r.traderName}) from ${r.paymentRail} to ${nextRail} and reissued checkout link.`,
      module: "crm",
      severity: "info",
      actor,
    });
    emitLifecycle({
      entity: { kind: "comms", id: `rail-switch-${r.id}-${token}` },
      name: "comms.message-sent",
      actor: "prop-admin",
      key: `rail-switch:${r.id}:${nextRail}:${token}`,
      payload: {
        channel: "system",
        traderName: r.traderName,
        subject: `Switched rail ${r.paymentRail} → ${nextRail} · ${r.challengeTier}`,
        body: `Switched checkout rail to ${nextRail} with refreshed link (${url})`,
        fromRail: r.paymentRail,
        toRail: nextRail,
        url,
        expiresAt,
      },
    });
    toast({
      title: `Switched to ${nextRail}`,
      description: `${r.id} moved from ${r.paymentRail} → ${nextRail}. New payment link copied to clipboard.`,
    });
  };

  const handleSend = (channel: "email" | "whatsapp") => {
    if (!composerTarget || !messageText.trim()) return;
    const cleanCode = couponCode.trim().toUpperCase();
    let appliedDiscountPct = 0;

    if (cleanCode) {
      const existing = listSharedPromoCoupons().find(
        (c) => c.code.toUpperCase() === cleanCode,
      );
      if (existing) {
        // Preserve existing promo discount % — never silently downgrade to 10%!
        appliedDiscountPct = existing.discountPct;
        if (!existing.active) {
          upsertSharedPromoCoupon({
            code: existing.code,
            discountPct: existing.discountPct,
            source: existing.source,
            description: existing.description,
            affiliateCode: existing.affiliateCode,
            maxRedemptions: existing.maxRedemptions,
            active: true,
          });
        }
      } else {
        appliedDiscountPct = 10;
        upsertSharedPromoCoupon({
          code: cleanCode,
          discountPct: 10,
          source: "recovery",
          description: `10% abandoned checkout recovery code for ${composerTarget.challengeTier}`,
          active: true,
        });
      }
      setCouponRefreshTick((n) => n + 1);
    }

    sendCheckoutRecovery(
      composerTarget.id,
      channel,
      messageText,
      actor,
      cleanCode || undefined,
    );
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
        discountPct: appliedDiscountPct || null,
      },
    });
    toast({
      title: channel === "whatsapp" ? "WhatsApp recovery sent" : "Recovery email sent",
      description: `Delivered to ${composerTarget.traderName}${
        cleanCode ? ` with live promo ${cleanCode} (${appliedDiscountPct}% off)` : ""
      }.`,
    });
    setComposerTargetId(null);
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
    const existingBatch = listSharedPromoCoupons().find(
      (c) => c.code.toUpperCase() === batchCode,
    );
    const batchDiscountPct = existingBatch?.discountPct ?? 15;
    if (!existingBatch || !existingBatch.active) {
      upsertSharedPromoCoupon({
        code: batchCode,
        discountPct: batchDiscountPct,
        source: existingBatch?.source ?? "winback",
        description:
          existingBatch?.description ??
          `${batchDiscountPct}% Win-Back Batch recovery offer — valid in Trader Checkout`,
        active: true,
        maxRedemptions: existingBatch?.maxRedemptions ?? 250,
      });
      setCouponRefreshTick((n) => n + 1);
    }
    for (const r of targets) {
      const msg = `Hi ${r.traderName.split(" ")[0]}, complete your ${r.challengeTier} checkout with live code ${batchCode} for ${batchDiscountPct}% off today!`;
      sendCheckoutRecovery(r.id, "email", msg, actor, batchCode);
      emitLifecycle({
        entity: { kind: "comms", id: `winback-${r.id}-${Date.now().toString(36)}` },
        name: "comms.message-sent",
        actor: "prop-admin",
        key: `winback:${r.id}:${batchCode}`,
        payload: {
          channel: "email",
          traderName: r.traderName,
          subject: `${batchDiscountPct}% Win-Back Offer (${batchCode})`,
          body: msg,
          couponCode: batchCode,
        },
      });
    }
    toast({
      title: "Win-Back Batch Executed",
      description: `Sent ${batchCode} (${batchDiscountPct}% off) to ${targets.length} uncontacted trader${
        targets.length === 1 ? "" : "s"
      } & verified live in Trader Checkout.`,
    });
  };

  const handleRecover = (r: AbandonedCheckoutRecord) => {
    markCheckoutRecovered(r.id, actor);
    const calc = computeNetCartValue(r.cartValueUsd, r.couponOffered, sharedCoupons);
    toast({
      title: "Checkout marked recovered",
      description: `${r.id} (${r.traderName}) · ${formatCurrency(calc.net, currency)} net attributed${
        calc.discountPct > 0
          ? ` (${formatCurrency(calc.gross, currency)} gross − ${calc.discountPct}% promo)`
          : ""
      }.`,
    });
    if (composerTargetId === r.id) setComposerTargetId(null);
  };

  return (
    <Page>
      <PageHeader
        title="Abandoned Checkout & Pending Payment Queue"
        description="Recover high-intent abandoned challenge carts and expiring crypto/bank invoices via 1-click WhatsApp/Email outreach and rail switching."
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
            deltaLabel={`${records.filter((r) => r.status !== "recovered" && r.status !== "expired").length} open carts`}
          />
          <MetricCard
            label="Pending Crypto / Bank"
            value={pendingCryptoCount}
            icon={Clock}
            tone={pendingCryptoCount > 0 ? "warning" : "positive"}
            deltaLabel="expiring invoices"
          />
          <MetricCard
            label="Net Recovered Revenue"
            value={formatCurrency(recoveryTotals.net, currency)}
            icon={CheckCircle2}
            tone="positive"
            deltaLabel={
              recoveryTotals.discountTotal > 0
                ? `${formatCurrency(recoveryTotals.gross, currency)} gross − ${formatCurrency(recoveryTotals.discountTotal, currency)} disc.`
                : `${recoveredRecords.length} recovered`
            }
          />
          <MetricCard
            label="Recovery Rate"
            value={`${recoveryRate}%`}
            icon={TrendingUp}
            tone={recoveryRate >= 20 ? "positive" : "default"}
            deltaLabel={`${recoveredRecords.length} of ${records.length} checkouts`}
          />
        </div>

        {/* Recovery Funnel & Channel Attribution (WhatsApp vs Email) */}
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border bg-card p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-semibold text-foreground">Recovery Funnel</h2>
              </div>
              <span className="text-[11px] text-muted-foreground">
                Contact → Recover: {funnelStats.recoveredOfContactedPct}%
              </span>
            </div>
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">1. Abandoned / Pending</span>
                  <span className="font-mono font-semibold">{funnelStats.total} (100%)</span>
                </div>
                <Progress value={100} className="h-2" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">2. Recovery Outreach Sent</span>
                  <span className="font-mono font-semibold">
                    {funnelStats.contacted} ({funnelStats.contactedPct}%)
                  </span>
                </div>
                <Progress value={funnelStats.contactedPct} className="h-2" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">3. Recovered &amp; Provisioned</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {funnelStats.recovered} ({recoveryRate}%)
                  </span>
                </div>
                <Progress value={recoveryRate} className="h-2" />
              </div>
            </div>
          </div>

          <div className="rounded-xl border bg-card p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                Channel Attribution (WhatsApp vs Email)
              </h2>
              <Badge variant="outline" className="text-[10px]">
                Net after promo
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border bg-emerald-500/5 p-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                  </span>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {funnelStats.whatsapp.convPct}% conv
                  </Badge>
                </div>
                <p className="mt-2 font-mono text-lg font-bold text-foreground">
                  {formatCurrency(funnelStats.whatsapp.netRev, currency)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {funnelStats.whatsapp.recovered} recovered / {funnelStats.whatsapp.touched} contacted
                </p>
              </div>

              <div className="rounded-lg border bg-sky-500/5 p-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                    <Mail className="h-3.5 w-3.5" /> Email
                  </span>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {funnelStats.email.convPct}% conv
                  </Badge>
                </div>
                <p className="mt-2 font-mono text-lg font-bold text-foreground">
                  {formatCurrency(funnelStats.email.netRev, currency)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {funnelStats.email.recovered} recovered / {funnelStats.email.touched} contacted
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Queue Tabs + Search / Rail / Status Filters */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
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

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search trader, ID, tier…"
                aria-label="Search abandoned checkouts"
                className="h-8 w-52 pl-8 text-xs"
              />
            </div>

            <Select
              value={railFilter}
              onValueChange={(v) => setRailFilter(v as "all" | PaymentRail)}
            >
              <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by payment rail">
                <SelectValue placeholder="All rails" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All rails</SelectItem>
                {ALL_RAILS.map((rail) => (
                  <SelectItem key={rail} value={rail}>
                    {rail}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "all" | AbandonedCheckoutStatus)}
            >
              <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {ALL_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {statusLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasActiveFilters && (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs"
                onClick={() => {
                  setSearchQuery("");
                  setRailFilter("all");
                  setStatusFilter("all");
                }}
              >
                <X className="mr-1 h-3.5 w-3.5" /> Clear
              </Button>
            )}
          </div>
        </div>

        {/* Queue Cards */}
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              No checkout records match the current filters.
            </div>
          ) : (
            filtered.map((r) => {
              const expiry = formatExpiry(r.invoiceExpiresAt);
              const ov = railOverrides[r.id];
              const calc = computeNetCartValue(r.cartValueUsd, r.couponOffered, sharedCoupons);
              const switchTargetLabel = isCryptoRail(r.paymentRail)
                ? "Switch → Card"
                : "Switch → Crypto";

              return (
                <div
                  key={r.id}
                  className="rounded-xl border bg-card p-4 shadow-xs transition-colors hover:border-border"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-foreground">{r.id}</span>
                        <StatusBadge tone={statusTone(r.status)}>
                          {statusLabel(r.status)}
                        </StatusBadge>
                        <Badge variant="outline" className="text-[10px]">
                          {r.kind === "pending_crypto_bank" ? "Pending Invoice" : "Abandoned Cart"}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {r.paymentRail}
                        </Badge>
                        {ov?.switchedFrom && (
                          <Badge
                            variant="outline"
                            className="border-primary/40 bg-primary/5 text-[10px] text-primary"
                          >
                            Switched from {ov.switchedFrom}
                          </Badge>
                        )}
                        {r.couponOffered && (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {r.couponOffered}
                            {calc.discountPct > 0 ? ` (-${calc.discountPct}%)` : ""}
                          </Badge>
                        )}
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
                      {ov?.reissuedUrl && r.status !== "recovered" && (
                        <div className="flex items-center gap-1.5 pt-0.5 text-[11px] text-muted-foreground">
                          <Link2 className="h-3 w-3 text-primary" />
                          <code className="max-w-xs truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                            {ov.reissuedUrl}
                          </code>
                          <button
                            type="button"
                            className="rounded p-0.5 hover:bg-muted hover:text-foreground"
                            aria-label={`Copy payment link for ${r.id}`}
                            onClick={() => {
                              if (typeof navigator !== "undefined" && navigator.clipboard) {
                                void navigator.clipboard.writeText(ov.reissuedUrl!);
                              }
                              toast({ title: "Payment link copied", description: ov.reissuedUrl });
                            }}
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="mr-2 text-right">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          {r.status === "recovered" && calc.discountPct > 0
                            ? "Net Recovered"
                            : "Cart Value"}
                        </p>
                        <p className="font-mono text-base font-bold text-foreground">
                          {formatCurrency(
                            r.status === "recovered" ? calc.net : r.cartValueUsd,
                            currency,
                          )}
                        </p>
                        {calc.discountPct > 0 && (
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {r.status === "recovered"
                              ? `Gross ${formatCurrency(calc.gross, currency)} (−${calc.discountPct}%)`
                              : `Net w/ promo: ${formatCurrency(calc.net, currency)}`}
                          </p>
                        )}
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
                        <SelectTrigger
                          className="h-8 w-36 text-xs"
                          aria-label={`Assign agent for ${r.id}`}
                        >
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

                      {r.status !== "recovered" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 text-xs"
                            onClick={() => handleReissueLink(r)}
                            title="Generate and copy a fresh 60-minute checkout payment link"
                          >
                            <Link2 className="h-3.5 w-3.5" /> Reissue Link
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 text-xs"
                            onClick={() => handleSwitchRail(r)}
                            title="Switch payment rail between Crypto and Card and reissue link"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" /> {switchTargetLabel}
                          </Button>
                        </>
                      )}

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
      <Sheet
        open={!!composerTarget}
        onOpenChange={(o) => !o && setComposerTargetId(null)}
      >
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
              {/* 1-click link reissue / rail switch right inside composer */}
              {composerTarget.status !== "recovered" && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-2.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11px]"
                    onClick={() => handleReissueLink(composerTarget)}
                  >
                    <Link2 className="h-3 w-3" /> Reissue Payment Link
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-[11px]"
                    onClick={() => handleSwitchRail(composerTarget)}
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    {isCryptoRail(composerTarget.paymentRail)
                      ? "Switch Rail → Card"
                      : "Switch Rail → Crypto"}
                  </Button>
                </div>
              )}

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
                {couponCode.trim() && (
                  <p className="text-[11px] text-muted-foreground">
                    {composerCouponMatch ? (
                      <>
                        Existing promo{" "}
                        <strong className="font-mono text-foreground">
                          {composerCouponMatch.code}
                        </strong>{" "}
                        detected — preserving its{" "}
                        <strong className="text-foreground">
                          {composerCouponMatch.discountPct}%
                        </strong>{" "}
                        discount (net cart:{" "}
                        {formatCurrency(
                          computeNetCartValue(
                            composerTarget.cartValueUsd,
                            composerCouponMatch.code,
                            sharedCoupons,
                          ).net,
                          currency,
                        )}
                        ).
                      </>
                    ) : (
                      <>
                        New recovery code will be registered at{" "}
                        <strong className="text-foreground">10% off</strong> (net cart:{" "}
                        {formatCurrency(
                          Number((composerTarget.cartValueUsd * 0.9).toFixed(2)),
                          currency,
                        )}
                        ).
                      </>
                    )}
                  </p>
                )}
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
