"use client";

/**
 * Marketing — VIP Campaigns & Exclusive Coupons.
 *
 * Target live audience segments from `segments-store`, mint per-trader
 * exclusive single-use promo codes registered directly into Trader Checkout
 * via `upsertSharedPromoCoupon()`, control campaign lifecycle (Pause, Resume,
 * Complete), revoke individual coupons, and preview the offer exactly as
 * traders see it.
 */

import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { formatCurrencyValue, upsertSharedPromoCoupon } from "@pfaas/platform-core";
import { listSegments } from "../segments-store";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  Crown,
  Plus,
  Ticket,
  Percent,
  Copy,
  Eye,
  Send,
  Sparkles,
  Users,
  TrendingUp,
  Pause,
  Play,
  CheckCircle2,
  Ban,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & deterministic helpers                                       */
/* ------------------------------------------------------------------ */

type VipStatus = "draft" | "scheduled" | "active" | "completed" | "paused";

interface VipCampaign {
  id: string;
  name: string;
  segment: string;
  segmentId?: string;
  offer: string;
  discountPct?: number;
  status: VipStatus;
  couponsIssued: number;
  couponsRedeemed: number;
  revenue: number;
  startsAt: string;
  endsAt: string;
}

type CouponStatus = "active" | "redeemed" | "expired" | "revoked";

interface ExclusiveCoupon {
  code: string;
  campaignId: string;
  discount: string;
  status: CouponStatus;
  assignedTo: string;
  createdAt: string;
}

function formatDisplayDate(input: Date | string): string {
  const d =
    typeof input === "string"
      ? /^\d{4}-\d{2}-\d{2}$/.test(input)
        ? new Date(`${input}T12:00:00`)
        : new Date(input)
      : input;
  if (Number.isNaN(d.getTime())) return String(input);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function isoDateOffset(daysOffset: number): string {
  const d = new Date(Date.now() + daysOffset * 86_400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function relativeDisplayDate(daysOffset: number): string {
  return formatDisplayDate(new Date(Date.now() + daysOffset * 86_400_000));
}

function parseDiscountPct(text: string): number {
  const match = text.match(/(\d+(?:\.\d+)?)\s*%/);
  return match ? Math.min(90, Math.max(1, Number(match[1]))) : 15;
}

function buildSeedCampaigns(): VipCampaign[] {
  return [
    {
      id: "VIP-001",
      name: "Funded Champions Loyalty Pass",
      segment: "Funded traders",
      segmentId: "seg-funded",
      offer: "30% off challenge fee",
      discountPct: 30,
      status: "active",
      couponsIssued: 40,
      couponsRedeemed: 17,
      revenue: 5083,
      startsAt: relativeDisplayDate(-12),
      endsAt: relativeDisplayDate(14),
    },
    {
      id: "VIP-002",
      name: "VIP Withdrawals Scaling Boost",
      segment: "VIP withdrawals",
      segmentId: "seg-vip",
      offer: "25% off reset fee",
      discountPct: 25,
      status: "active",
      couponsIssued: 25,
      couponsRedeemed: 6,
      revenue: 1194,
      startsAt: relativeDisplayDate(-6),
      endsAt: relativeDisplayDate(20),
    },
    {
      id: "VIP-003",
      name: "Dormant 60-Day Reactivation",
      segment: "Dormant 60 days",
      segmentId: "seg-dormant",
      offer: "20% off challenge fee",
      discountPct: 20,
      status: "scheduled",
      couponsIssued: 60,
      couponsRedeemed: 0,
      revenue: 0,
      startsAt: relativeDisplayDate(4),
      endsAt: relativeDisplayDate(30),
    },
    {
      id: "VIP-004",
      name: "KYC Verified Welcome Bundle",
      segment: "KYC pending",
      segmentId: "seg-kyc-pending",
      offer: "15% off first challenge",
      discountPct: 15,
      status: "completed",
      couponsIssued: 30,
      couponsRedeemed: 21,
      revenue: 3759,
      startsAt: relativeDisplayDate(-45),
      endsAt: relativeDisplayDate(-15),
    },
  ];
}

function buildSeedCoupons(): ExclusiveCoupon[] {
  return [
    { code: "VIP-CHM-001-9F2K1", campaignId: "VIP-001", discount: "30% off", status: "redeemed", assignedTo: "m.okafor@trader.io", createdAt: relativeDisplayDate(-12) },
    { code: "VIP-CHM-002-3B7QX", campaignId: "VIP-001", discount: "30% off", status: "redeemed", assignedTo: "l.marchetti@trader.io", createdAt: relativeDisplayDate(-12) },
    { code: "VIP-CHM-003-M4T8Z", campaignId: "VIP-001", discount: "30% off", status: "active", assignedTo: "s.novak@trader.io", createdAt: relativeDisplayDate(-11) },
    { code: "VIP-CHM-004-P2V6C", campaignId: "VIP-001", discount: "30% off", status: "active", assignedTo: "Unassigned", createdAt: relativeDisplayDate(-11) },
    { code: "VIP-VIP-001-R8J3W", campaignId: "VIP-002", discount: "25% off", status: "redeemed", assignedTo: "d.kim@trader.io", createdAt: relativeDisplayDate(-6) },
    { code: "VIP-VIP-002-X5N9B", campaignId: "VIP-002", discount: "25% off", status: "active", assignedTo: "r.almeida@trader.io", createdAt: relativeDisplayDate(-6) },
    { code: "VIP-VIP-003-K7D4F", campaignId: "VIP-002", discount: "25% off", status: "revoked", assignedTo: "Unassigned", createdAt: relativeDisplayDate(-5) },
    { code: "VIP-KYC-001-H6S2P", campaignId: "VIP-004", discount: "15% off", status: "redeemed", assignedTo: "a.haddad@trader.io", createdAt: relativeDisplayDate(-45) },
    { code: "VIP-KYC-002-T9W5M", campaignId: "VIP-004", discount: "15% off", status: "redeemed", assignedTo: "j.tanaka@trader.io", createdAt: relativeDisplayDate(-44) },
    { code: "VIP-KYC-003-C3L8Q", campaignId: "VIP-004", discount: "15% off", status: "expired", assignedTo: "Unassigned", createdAt: relativeDisplayDate(-43) },
  ];
}

/**
 * Deterministic exclusive coupon codes — FNV-1a over seed and segment
 * label, base-36 encoded.
 */
function couponCode(seed: number, label: string): string {
  const seg = label
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 3)
    .padEnd(3, "X");
  let hash = 2166136261 ^ seed;
  for (let i = 0; i < label.length; i++) {
    hash ^= label.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const tail = (hash >>> 0)
    .toString(36)
    .toUpperCase()
    .slice(0, 5)
    .padStart(5, "0");
  return `VIP-${seg}-${String(seed).padStart(3, "0")}-${tail}`;
}

function vipStatusTone(
  status: VipStatus,
): "default" | "success" | "warning" | "danger" | "info" | "muted" {
  switch (status) {
    case "active":
      return "success";
    case "scheduled":
      return "info";
    case "draft":
      return "muted";
    case "completed":
      return "default";
    case "paused":
      return "warning";
    default:
      return "muted";
  }
}

function couponStatusTone(
  status: CouponStatus,
): "default" | "success" | "warning" | "danger" | "info" | "muted" {
  switch (status) {
    case "active":
      return "info";
    case "redeemed":
      return "success";
    case "expired":
      return "muted";
    case "revoked":
      return "danger";
    default:
      return "muted";
  }
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

const VIP_SLOT = "vip-campaigns";
const vipSchema = z.object({
  campaigns: z.array(z.any()),
  coupons: z.array(z.any()),
}) as unknown as z.ZodType<{ campaigns: VipCampaign[]; coupons: ExclusiveCoupon[] }>;

export function MarketingVipCampaignsPage() {
  const persisted = useMemo(
    () =>
      loadDemoState(VIP_SLOT, vipSchema, {
        campaigns: buildSeedCampaigns(),
        coupons: buildSeedCoupons(),
      }),
    [],
  );
  const [campaigns, setCampaigns] = useState<VipCampaign[]>(() => persisted.campaigns);
  const [coupons, setCoupons] = useState<ExclusiveCoupon[]>(() => persisted.coupons);
  const [previewCampaignId, setPreviewCampaignId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Live segments from segments-store
  const segments = useMemo(() => {
    void sheetOpen;
    return listSegments();
  }, [sheetOpen]);

  // Create form
  const [name, setName] = useState("");
  const [segmentId, setSegmentId] = useState<string>(() => segments[0]?.id ?? "seg-funded");
  const [offerPct, setOfferPct] = useState("20");
  const [couponCount, setCouponCount] = useState("10");
  const [startDate, setStartDate] = useState(() => isoDateOffset(0));
  const [endDate, setEndDate] = useState(() => isoDateOffset(14));
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    saveDemoState(VIP_SLOT, { campaigns, coupons });
  }, [campaigns, coupons]);

  const selectedSegment = useMemo(
    () => segments.find((s) => s.id === segmentId) ?? segments[0],
    [segments, segmentId],
  );
  const selectedSegmentName = selectedSegment?.name ?? "Funded traders";

  const activeCampaigns = campaigns.filter((c) => c.status === "active").length;
  const activeCouponsCount = coupons.filter((c) => c.status === "active").length;
  const redeemed = coupons.filter((c) => c.status === "redeemed").length;
  const redemptionRate = coupons.length > 0 ? Math.round((redeemed / coupons.length) * 100) : 0;
  const attributedRevenue = campaigns.reduce((s, c) => s + c.revenue, 0);

  const nextSeed = useMemo(() => 500 + campaigns.length * 10, [campaigns.length]);

  const syncCampaignCouponsInCheckout = (
    campaign: VipCampaign,
    targetCoupons: ExclusiveCoupon[],
    activeFlag: boolean,
  ) => {
    const pct = campaign.discountPct ?? parseDiscountPct(campaign.offer);
    for (const c of targetCoupons) {
      upsertSharedPromoCoupon({
        code: c.code,
        discountPct: pct,
        source: "prop-admin",
        description: `${campaign.name} (${campaign.segment}) — ${c.discount} exclusive VIP coupon`,
        active: activeFlag,
        maxRedemptions: 1,
      });
    }
  };

  const handleTogglePause = (c: VipCampaign) => {
    const nextStatus: VipStatus = c.status === "paused" ? "active" : "paused";
    setCampaigns((prev) =>
      prev.map((item) => (item.id === c.id ? { ...item, status: nextStatus } : item)),
    );
    const affected = coupons.filter((x) => x.campaignId === c.id && x.status === "active");
    syncCampaignCouponsInCheckout(c, affected, nextStatus === "active");
    recordAudit({
      action: nextStatus === "paused" ? "vip.campaign.pause" : "vip.campaign.resume",
      entity: "vip-campaign",
      entityId: c.id,
      summary: `${nextStatus === "paused" ? "Paused" : "Resumed"} VIP campaign "${c.name}" (${affected.length} active codes synced).`,
      module: "marketing",
    });
    toast({
      title: nextStatus === "paused" ? "Campaign paused" : "Campaign resumed",
      description: `${c.name} is now ${nextStatus}. ${affected.length} coupon(s) ${
        nextStatus === "paused" ? "deactivated" : "re-enabled"
      } in checkout.`,
    });
  };

  const handleCompleteCampaign = (c: VipCampaign) => {
    setCampaigns((prev) =>
      prev.map((item) => (item.id === c.id ? { ...item, status: "completed" } : item)),
    );
    const activeForCampaign = coupons.filter(
      (x) => x.campaignId === c.id && x.status === "active",
    );
    setCoupons((prev) =>
      prev.map((x) =>
        x.campaignId === c.id && x.status === "active" ? { ...x, status: "expired" } : x,
      ),
    );
    syncCampaignCouponsInCheckout(c, activeForCampaign, false);
    recordAudit({
      action: "vip.campaign.complete",
      entity: "vip-campaign",
      entityId: c.id,
      summary: `Completed VIP campaign "${c.name}" and expired ${activeForCampaign.length} unused coupon(s).`,
      module: "marketing",
    });
    toast({
      title: "Campaign completed",
      description: `${c.name} marked completed; ${activeForCampaign.length} unused coupon(s) expired.`,
    });
  };

  const handleRevokeCoupon = (coupon: ExclusiveCoupon) => {
    setCoupons((prev) =>
      prev.map((item) =>
        item.code === coupon.code ? { ...item, status: "revoked" } : item,
      ),
    );
    const parent = campaigns.find((c) => c.id === coupon.campaignId);
    upsertSharedPromoCoupon({
      code: coupon.code,
      discountPct: parent?.discountPct ?? parseDiscountPct(coupon.discount),
      source: "prop-admin",
      description: `Revoked VIP coupon (${coupon.campaignId})`,
      active: false,
      maxRedemptions: 1,
    });
    recordAudit({
      action: "vip.coupon.revoke",
      entity: "coupon",
      entityId: coupon.code,
      summary: `Revoked exclusive coupon ${coupon.code} (${coupon.campaignId}).`,
      module: "marketing",
      severity: "warning",
    });
    toast({
      title: "Coupon revoked",
      description: `${coupon.code} has been disabled in Trader Checkout.`,
    });
  };

  const campaignColumns: Column<VipCampaign>[] = [
    {
      key: "id",
      header: "ID",
      cell: (c) => <span className="font-mono text-xs">{c.id}</span>,
      width: "84px",
    },
    {
      key: "name",
      header: "Campaign",
      cell: (c) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{c.name}</p>
          <p className="text-[11px] text-muted-foreground">{c.segment}</p>
        </div>
      ),
      sortValue: (c) => c.name,
    },
    {
      key: "offer",
      header: "Offer",
      cell: (c) => <span className="text-sm">{c.offer}</span>,
      sortValue: (c) => c.offer,
    },
    {
      key: "status",
      header: "Status",
      cell: (c) => (
        <StatusBadge tone={vipStatusTone(c.status)}>
          <span className="capitalize">{c.status}</span>
        </StatusBadge>
      ),
      sortValue: (c) => c.status,
    },
    {
      key: "redemptions",
      header: "Redeemed",
      cell: (c) => (
        <span className="text-sm tabular-nums">
          {c.couponsRedeemed}/{c.couponsIssued}
        </span>
      ),
      numeric: true,
      sortValue: (c) => c.couponsRedeemed,
    },
    {
      key: "revenue",
      header: "Revenue",
      cell: (c) => <span className="text-sm tabular-nums">{formatCurrency(c.revenue)}</span>,
      numeric: true,
      sortValue: (c) => c.revenue,
    },
    {
      key: "window",
      header: "Window",
      cell: (c) => (
        <span className="text-xs text-muted-foreground">
          {c.startsAt} → {c.endsAt}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      width: "164px",
      cell: (c) => (
        <div
          className="flex items-center justify-end gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {(c.status === "active" || c.status === "scheduled" || c.status === "paused") && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              onClick={() => handleTogglePause(c)}
            >
              {c.status === "paused" ? (
                <>
                  <Play className="mr-1 h-3 w-3" /> Resume
                </>
              ) : (
                <>
                  <Pause className="mr-1 h-3 w-3" /> Pause
                </>
              )}
            </Button>
          )}
          {c.status !== "completed" && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[11px]"
              onClick={() => handleCompleteCampaign(c)}
              title="Mark campaign completed and expire unused codes"
            >
              <CheckCircle2 className="mr-1 h-3 w-3" /> Complete
            </Button>
          )}
        </div>
      ),
    },
  ];

  const couponColumns: Column<ExclusiveCoupon>[] = [
    {
      key: "code",
      header: "Code",
      cell: (c) => (
        <div className="flex items-center gap-1.5">
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{c.code}</code>
          <button
            type="button"
            aria-label={`Copy coupon ${c.code}`}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => {
              if (typeof navigator !== "undefined" && navigator.clipboard) {
                void navigator.clipboard.writeText(c.code);
              }
              toast({ title: "Coupon code copied", description: c.code });
            }}
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
      sortValue: (c) => c.code,
    },
    {
      key: "campaign",
      header: "Campaign",
      cell: (c) => <span className="font-mono text-xs">{c.campaignId}</span>,
    },
    { key: "discount", header: "Discount", cell: (c) => <span className="text-sm">{c.discount}</span> },
    {
      key: "status",
      header: "Status",
      cell: (c) => (
        <StatusBadge tone={couponStatusTone(c.status)}>
          <span className="capitalize">{c.status}</span>
        </StatusBadge>
      ),
      sortValue: (c) => c.status,
    },
    {
      key: "assigned",
      header: "Assigned to",
      cell: (c) => (
        <span className={c.assignedTo === "Unassigned" ? "text-xs text-muted-foreground" : "text-sm"}>
          {c.assignedTo}
        </span>
      ),
      sortValue: (c) => c.assignedTo,
    },
    {
      key: "created",
      header: "Created",
      cell: (c) => <span className="text-xs text-muted-foreground">{c.createdAt}</span>,
    },
    {
      key: "actions",
      header: "",
      width: "96px",
      cell: (c) => (
        <div className="flex justify-end">
          {c.status === "active" && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[11px] text-destructive hover:text-destructive"
              onClick={() => handleRevokeCoupon(c)}
            >
              <Ban className="mr-1 h-3 w-3" /> Revoke
            </Button>
          )}
        </div>
      ),
    },
  ];

  const resetForm = () => {
    setName("");
    setSegmentId(segments[0]?.id ?? "seg-funded");
    setOfferPct("20");
    setCouponCount("10");
    setStartDate(isoDateOffset(0));
    setEndDate(isoDateOffset(14));
    setFormError(null);
  };

  const createCampaign = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError("Campaign name is required — traders see it as the headline.");
      return;
    }
    const pct = Number(offerPct);
    if (!Number.isFinite(pct) || pct < 1 || pct > 90 || !Number.isInteger(pct)) {
      setFormError("Offer must be a whole percentage between 1 and 90.");
      return;
    }
    if (!startDate || !endDate) {
      setFormError("Select both start and end dates for the campaign window.");
      return;
    }
    if (endDate < startDate) {
      setFormError("End date must be on or after the start date.");
      return;
    }

    const count = Number(couponCount);
    const id = `VIP-${String(campaigns.length + 1).padStart(3, "0")}`;
    const todayIso = isoDateOffset(0);
    const initialStatus: VipStatus = startDate > todayIso ? "scheduled" : "active";
    const createdDisplay = formatDisplayDate(new Date());
    const startsDisplay = formatDisplayDate(startDate);
    const endsDisplay = formatDisplayDate(endDate);

    const minted: ExclusiveCoupon[] = Array.from({ length: count }, (_, i) => ({
      code: couponCode(nextSeed + i, selectedSegmentName),
      campaignId: id,
      discount: `${pct}% off`,
      status: "active" as const,
      assignedTo: "Unassigned",
      createdAt: createdDisplay,
    }));

    // Register every minted exclusive code in Trader Checkout's shared promo catalog
    for (const c of minted) {
      upsertSharedPromoCoupon({
        code: c.code,
        discountPct: pct,
        source: "prop-admin",
        description: `${trimmed} (${selectedSegmentName}) — ${pct}% off exclusive VIP coupon`,
        active: initialStatus === "active",
        maxRedemptions: 1,
      });
    }

    const nextCampaign: VipCampaign = {
      id,
      name: trimmed,
      segment: selectedSegmentName,
      segmentId: selectedSegment?.id,
      offer: `${pct}% off challenge fee`,
      discountPct: pct,
      status: initialStatus,
      couponsIssued: count,
      couponsRedeemed: 0,
      revenue: 0,
      startsAt: startsDisplay,
      endsAt: endsDisplay,
    };

    setCampaigns([nextCampaign, ...campaigns]);
    setCoupons([...minted, ...coupons]);
    setPreviewCampaignId(id);

    recordAudit({
      action: "vip.campaign.create",
      entity: "vip-campaign",
      entityId: id,
      summary: `Created VIP campaign "${trimmed}" targeting "${selectedSegmentName}" with ${count} exclusive ${pct}% codes registered in checkout.`,
      module: "marketing",
    });

    toast({
      title: "VIP campaign created",
      description: `${count} exclusive ${pct}% codes minted and registered live in Trader Checkout for "${trimmed}".`,
    });
    resetForm();
    setSheetOpen(false);
  };

  const previewCampaign =
    campaigns.find((c) => c.id === previewCampaignId) ?? campaigns[0];
  const previewCode = previewCampaign
    ? (coupons.find((c) => c.campaignId === previewCampaign.id && c.status === "active")?.code ??
      coupons.find((c) => c.campaignId === previewCampaign.id)?.code ??
      coupons[0]?.code ??
      "VIP-CHM-000-00000")
    : "VIP-CHM-000-00000";

  return (
    <Page>
      <PageHeader
        title="VIP Campaigns & Exclusive Coupons"
        description="Target saved audience segments, mint per-trader exclusive coupons registered directly in checkout, and preview the offer as traders see it."
        icon={Crown}
        actions={
          <Button
            size="sm"
            onClick={() => {
              resetForm();
              setSheetOpen(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" /> New VIP Campaign
          </Button>
        }
      />
      <PageContent>
        {/* KPI row */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Campaigns"
            value={String(activeCampaigns)}
            deltaLabel={`${campaigns.length} total`}
            icon={Crown}
            tone="positive"
          />
          <MetricCard
            label="Coupons Issued"
            value={String(coupons.length)}
            deltaLabel={`${activeCouponsCount} active`}
            icon={Ticket}
          />
          <MetricCard
            label="Redemption Rate"
            value={`${redemptionRate}%`}
            deltaLabel={`${redeemed} redeemed`}
            icon={Percent}
            tone="positive"
          />
          <MetricCard
            label="Attributed Revenue"
            value={formatCurrencyValue(attributedRevenue, "USD")}
            deltaLabel="gross attributed"
            icon={TrendingUp}
            tone="positive"
          />
        </div>

        {/* Campaign list */}
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium text-foreground">VIP Campaigns</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Segmented offers with issued / redeemed coupon tracking and lifecycle controls.
                Click any row to update the Trader Preview below.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                resetForm();
                setSheetOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Create
            </Button>
          </div>
          <DataTable
            columns={campaignColumns}
            data={campaigns}
            rowKey={(c) => c.id}
            searchableText={(c) => `${c.id} ${c.name} ${c.segment} ${c.offer} ${c.status}`}
            searchPlaceholder="Search campaigns…"
            pageSize={6}
            onRowClick={(c) => setPreviewCampaignId(c.id)}
            emptyTitle="No VIP campaigns yet"
            emptyDescription="Create a segmented campaign to issue exclusive coupons to your best traders."
          />
        </div>

        {/* Exclusive coupons */}
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium text-foreground">Exclusive Coupons</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                One single-use code per trader — synced with Trader Checkout and individually
                revocable.
              </p>
            </div>
            <StatusBadge tone="info">{activeCouponsCount} active</StatusBadge>
          </div>
          <DataTable
            columns={couponColumns}
            data={coupons}
            rowKey={(c) => c.code}
            searchableText={(c) => `${c.code} ${c.campaignId} ${c.status} ${c.assignedTo}`}
            searchPlaceholder="Search codes or traders…"
            pageSize={8}
            emptyTitle="No coupons minted yet"
            emptyDescription="Coupons appear here as soon as a VIP campaign is created."
          />
        </div>

        {/* Trader preview */}
        {previewCampaign && (
          <div className="rounded-xl border bg-card p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Eye className="h-4 w-4 text-muted-foreground" />
              <div>
                <h2 className="text-sm font-medium text-foreground">Trader Preview</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  How &ldquo;{previewCampaign.name}&rdquo; appears on the trader&apos;s dashboard.
                </p>
              </div>
            </div>
            <div className="mx-auto max-w-lg rounded-xl border border-amber-400/50 bg-gradient-to-br from-amber-50 to-orange-50 p-5 shadow-sm dark:from-amber-950/30 dark:to-orange-950/30">
              <div className="flex items-start gap-3">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white"
                  aria-hidden="true"
                >
                  <Sparkles className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                    {previewCampaign.segment} exclusive
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-foreground">
                    {previewCampaign.name}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Enjoy <strong className="text-foreground">{previewCampaign.offer}</strong> on
                    your next challenge — this code is reserved for you alone.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <code className="rounded-lg border border-dashed border-amber-500/60 bg-white px-3 py-1.5 font-mono text-sm font-bold tracking-wide text-amber-800 dark:bg-black/30 dark:text-amber-300">
                      {previewCode}
                    </code>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() => {
                        if (typeof navigator !== "undefined" && navigator.clipboard) {
                          void navigator.clipboard.writeText(previewCode);
                        }
                        toast({ title: "Coupon code copied", description: previewCode });
                      }}
                    >
                      <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy
                    </Button>
                  </div>
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    Valid {previewCampaign.startsAt} → {previewCampaign.endsAt} · Applies
                    automatically at checkout · Single use per trader.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Create campaign sheet ── */}
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-600" /> New VIP Campaign
              </SheetTitle>
              <SheetDescription>
                Pick a saved audience segment, set the discount and validity window, and mint
                single-use coupon codes live in Trader Checkout.
              </SheetDescription>
            </SheetHeader>

            <div className="mt-4 space-y-4 px-4">
              <div className="space-y-1.5">
                <Label htmlFor="vip-name">Campaign name</Label>
                <Input
                  id="vip-name"
                  placeholder="e.g. Funded Champions Loyalty Pass"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFormError(null);
                  }}
                  aria-invalid={Boolean(formError) || undefined}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="vip-segment">Target segment (from Audience Segments)</Label>
                <Select value={segmentId} onValueChange={setSegmentId}>
                  <SelectTrigger id="vip-segment" aria-label="Target segment">
                    <SelectValue placeholder="Select segment" />
                  </SelectTrigger>
                  <SelectContent>
                    {segments.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        <span className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5" /> {s.name} ({s.size.toLocaleString()})
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="vip-offer">Offer (% off)</Label>
                  <Input
                    id="vip-offer"
                    type="number"
                    min={1}
                    max={90}
                    value={offerPct}
                    onChange={(e) => {
                      setOfferPct(e.target.value);
                      setFormError(null);
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vip-count">Coupons to mint</Label>
                  <Select value={couponCount} onValueChange={setCouponCount}>
                    <SelectTrigger id="vip-count" aria-label="Coupons to mint">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="5">5 codes</SelectItem>
                      <SelectItem value="10">10 codes</SelectItem>
                      <SelectItem value="25">25 codes</SelectItem>
                      <SelectItem value="50">50 codes</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="vip-start">Start date</Label>
                  <Input
                    id="vip-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setFormError(null);
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vip-end">End date</Label>
                  <Input
                    id="vip-end"
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setFormError(null);
                    }}
                  />
                </div>
              </div>

              {/* Live code preview */}
              <div className="rounded-lg border border-dashed p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  First code in this batch
                </p>
                <code className="mt-1 block font-mono text-sm font-bold">
                  {couponCode(nextSeed, selectedSegmentName)}
                </code>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Deterministic single-use codes are registered immediately in Trader Checkout.
                </p>
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  {formError}
                </p>
              )}
            </div>

            <Separator className="my-4" />

            <SheetFooter>
              <Button
                variant="outline"
                onClick={() => {
                  resetForm();
                  setSheetOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button onClick={createCampaign}>
                <Send className="mr-1.5 h-4 w-4" /> Create &amp; mint coupons
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </PageContent>
    </Page>
  );
}
