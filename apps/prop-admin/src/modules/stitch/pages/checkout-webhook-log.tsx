"use client";

/**
 * Webhook Log Viewer — Stitch conversion (view-id: `checkout-webhook-log`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type VerificationStatus =
  | "Verified"
  | "Failed Signature"
  | "Failed IP Blocklist"
  | "Gateway Timeout"
  | "IP Quarantined";

interface WebhookEventRecord {
  id: string;
  relativeTime: string;
  utcTime: string;
  windowBucket: "1h" | "24h" | "7d";
  eventType: string;
  eventBadgeClass: string;
  signature: string;
  fullSignatureHeader: string;
  firm: string;
  tenantId: string;
  ip: string;
  country: string;
  asnLabel: string;
  status: VerificationStatus;
  latencyMs: number;
  attempts: number;
  maxAttempts: number;
  algorithm: string;
  signingSecret: string;
  clockSkew: string;
  failureReason?: string;
  cfRay: string;
  payload: Record<string, unknown>;
}

const INITIAL_WEBHOOK_EVENTS: WebhookEventRecord[] = [
  {
    id: "evt_wh_904128",
    relativeTime: "18s ago",
    utcTime: "14:52:12.408 UTC",
    windowBucket: "1h",
    eventType: "checkout.session.completed",
    eventBadgeClass: "bg-primary-fixed text-primary-foreground-fixed",
    signature: "sha256:7f4a...92b1",
    fullSignatureHeader: "t=1716303132,v1=7f4a0a5592b1e4c9",
    firm: "Alpha Capital Media",
    tenantId: "TNT-104",
    ip: "185.190.22.8",
    country: "DE",
    asnLabel: "AS24940 Hetzner / Verified Gateway",
    status: "Verified",
    latencyMs: 12,
    attempts: 1,
    maxAttempts: 5,
    algorithm: "HMAC-SHA256",
    signingSecret: "sec_prod_live_alpha_01",
    clockSkew: "+1.4s (within 300s window)",
    cfRay: "8872af904128-FRA",
    payload: {
      id: "evt_wh_904128",
      object: "event",
      api_version: "2024-03-01",
      created: 1716303132,
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_live_902847a9b1c",
          amount_total: 54000,
          currency: "usd",
          customer_details: {
            email: "elena.althaus@trade.de",
            trader_id: "TRD-88219",
          },
          tier_evaluation: {
            plan: "100k Challenge Scalper",
            drawdown_limit: 0.1,
          },
          metadata: {
            tenant_id: "TNT-104",
            firm: "Alpha Capital Media",
          },
        },
      },
    },
  },
  {
    id: "evt_wh_904127",
    relativeTime: "1m ago",
    utcTime: "14:51:30.114 UTC",
    windowBucket: "1h",
    eventType: "payment.intent.succeeded",
    eventBadgeClass: "bg-secondary-container text-on-secondary-container",
    signature: "sha256:9c2e...44a8",
    fullSignatureHeader: "t=1716303090,v1=9c2e11ab44a809c2",
    firm: "Apex Trader Group",
    tenantId: "TNT-101",
    ip: "162.243.14.88",
    country: "US",
    asnLabel: "AS14061 DigitalOcean / Allowlisted",
    status: "Verified",
    latencyMs: 16,
    attempts: 1,
    maxAttempts: 5,
    algorithm: "HMAC-SHA256",
    signingSecret: "sec_prod_live_apex_03",
    clockSkew: "+0.9s (within 300s window)",
    cfRay: "8872ae441201-EWR",
    payload: {
      id: "evt_wh_904127",
      object: "event",
      api_version: "2024-03-01",
      created: 1716303090,
      type: "payment.intent.succeeded",
      data: {
        object: {
          id: "pi_live_384729bc10",
          amount: 14900,
          currency: "usd",
          payment_method: "card_visa_4242",
          metadata: {
            tenant_id: "TNT-101",
            firm: "Apex Trader Group",
          },
        },
      },
    },
  },
  {
    id: "evt_wh_904124",
    relativeTime: "4m ago",
    utcTime: "14:48:02.890 UTC",
    windowBucket: "1h",
    eventType: "payment.intent.failed",
    eventBadgeClass: "bg-error-container text-destructive-foreground-container",
    signature: "ed25519:mismatch_0x...",
    fullSignatureHeader: "t=1716302882,v1=mismatch_0x8f2d91aa",
    firm: "FundFlow Global",
    tenantId: "TNT-106",
    ip: "84.115.19.42",
    country: "FR",
    asnLabel: "Untrusted Hosting ASN",
    status: "Failed Signature",
    latencyMs: 24,
    attempts: 2,
    maxAttempts: 5,
    algorithm: "Ed25519",
    signingSecret: "sec_prod_live_fundflow_02",
    clockSkew: "+14.2s (Threshold: ±300s)",
    failureReason:
      "Signature verification failed: ed25519 hash mismatch. Header signature 'ed25519:mismatch_0x8f2d...' does not match stored tenant secret 'sec_prod_live_fundflow_02'.",
    cfRay: "8872ab029910-CDG",
    payload: {
      id: "evt_wh_904124",
      object: "event",
      api_version: "2024-03-01",
      created: 1716302882,
      type: "payment.intent.failed",
      data: {
        object: {
          id: "pi_live_910293fail",
          amount: 99000,
          currency: "eur",
          last_payment_error: {
            code: "webhook_signature_mismatch",
            message: "Cryptographic verification rejected by LD4 ingress",
          },
          metadata: {
            tenant_id: "TNT-106",
            firm: "FundFlow Global",
          },
        },
      },
    },
  },
  {
    id: "evt_wh_904119",
    relativeTime: "9m ago",
    utcTime: "14:43:18.042 UTC",
    windowBucket: "1h",
    eventType: "charge.dispute.created",
    eventBadgeClass: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
    signature: "ed25519:3b12...88f4",
    fullSignatureHeader: "t=1716302598,v1=3b12904488f477ab",
    firm: "BlueEdge Funding",
    tenantId: "TNT-108",
    ip: "194.156.98.22",
    country: "DE",
    asnLabel: "AS3320 Deutsche Telekom / Allowlisted",
    status: "Verified",
    latencyMs: 19,
    attempts: 1,
    maxAttempts: 5,
    algorithm: "Ed25519",
    signingSecret: "sec_prod_live_blueedge_04",
    clockSkew: "+0.6s (within 300s window)",
    cfRay: "8872a7118842-FRA",
    payload: {
      id: "evt_wh_904119",
      object: "event",
      api_version: "2024-03-01",
      created: 1716302598,
      type: "charge.dispute.created",
      data: {
        object: {
          id: "dp_live_448290",
          amount: 49900,
          currency: "usd",
          reason: "fraudulent",
          status: "needs_response",
          metadata: {
            tenant_id: "TNT-108",
            firm: "BlueEdge Funding",
          },
        },
      },
    },
  },
  {
    id: "evt_wh_904112",
    relativeTime: "14m ago",
    utcTime: "14:38:40.511 UTC",
    windowBucket: "1h",
    eventType: "checkout.addon.purchased",
    eventBadgeClass: "bg-secondary-container text-on-secondary-container",
    signature: "sha256:1a84...66d2",
    fullSignatureHeader: "t=1716302320,v1=1a8477c066d219ee",
    firm: "TopTier Prop Desk",
    tenantId: "TNT-103",
    ip: "103.253.42.11",
    country: "SG",
    asnLabel: "AS45102 Alibaba Cloud SG / Verified",
    status: "Verified",
    latencyMs: 28,
    attempts: 1,
    maxAttempts: 5,
    algorithm: "HMAC-SHA256",
    signingSecret: "sec_prod_live_toptier_01",
    clockSkew: "+2.1s (within 300s window)",
    cfRay: "8872a4102200-SIN",
    payload: {
      id: "evt_wh_904112",
      object: "event",
      api_version: "2024-03-01",
      created: 1716302320,
      type: "checkout.addon.purchased",
      data: {
        object: {
          id: "addon_992014",
          addon_type: "90_percent_profit_split_boost",
          amount: 8900,
          currency: "usd",
          metadata: {
            tenant_id: "TNT-103",
            firm: "TopTier Prop Desk",
          },
        },
      },
    },
  },
  {
    id: "evt_wh_904106",
    relativeTime: "22m ago",
    utcTime: "14:30:11.903 UTC",
    windowBucket: "1h",
    eventType: "account.provisioning.requested",
    eventBadgeClass: "bg-surface-container-highest text-on-surface",
    signature: "sha256:4d91...09a2",
    fullSignatureHeader: "t=1716301811,v1=4d9133fe09a288b1",
    firm: "Kinetix Capital",
    tenantId: "TNT-112",
    ip: "185.190.22.8",
    country: "DE",
    asnLabel: "AS24940 Hetzner / Verified Gateway",
    status: "Verified",
    latencyMs: 14,
    attempts: 1,
    maxAttempts: 5,
    algorithm: "HMAC-SHA256",
    signingSecret: "sec_prod_live_kinetix_01",
    clockSkew: "+1.0s (within 300s window)",
    cfRay: "88729e112004-FRA",
    payload: {
      id: "evt_wh_904106",
      object: "event",
      api_version: "2024-03-01",
      created: 1716301811,
      type: "account.provisioning.requested",
      data: {
        object: {
          account_group: "MT5-PRO-RAW",
          leverage: 100,
          starting_balance: 200000,
          metadata: {
            tenant_id: "TNT-112",
            firm: "Kinetix Capital",
          },
        },
      },
    },
  },
  {
    id: "evt_wh_904098",
    relativeTime: "38m ago",
    utcTime: "14:14:05.331 UTC",
    windowBucket: "24h",
    eventType: "checkout.session.expired",
    eventBadgeClass: "bg-secondary-fixed text-on-secondary-fixed",
    signature: "sha256:88fa...12cc",
    fullSignatureHeader: "t=1716300845,v1=88fa00b112cc30ef",
    firm: "Apex Trader Group",
    tenantId: "TNT-101",
    ip: "198.51.100.4",
    country: "US",
    asnLabel: "Denylisted Transit ASN",
    status: "Failed IP Blocklist",
    latencyMs: 8,
    attempts: 1,
    maxAttempts: 5,
    algorithm: "HMAC-SHA256",
    signingSecret: "sec_prod_live_apex_03",
    clockSkew: "+4.8s (within 300s window)",
    failureReason:
      "Ingress firewall rejected connection from 198.51.100.4: source IP resides in an unverified proxy CIDR outside tenant allowlist.",
    cfRay: "887294001122-IAD",
    payload: {
      id: "evt_wh_904098",
      object: "event",
      api_version: "2024-03-01",
      created: 1716300845,
      type: "checkout.session.expired",
      data: {
        object: {
          id: "cs_live_expired_4412",
          status: "expired",
          metadata: {
            tenant_id: "TNT-101",
            firm: "Apex Trader Group",
          },
        },
      },
    },
  },
  {
    id: "evt_wh_904085",
    relativeTime: "2h 15m ago",
    utcTime: "12:37:00.119 UTC",
    windowBucket: "7d",
    eventType: "refund.processed",
    eventBadgeClass: "bg-tertiary-container text-on-tertiary-container",
    signature: "sha256:32c8...ef10",
    fullSignatureHeader: "t=1716295020,v1=32c844a9ef102201",
    firm: "Alpha Capital Media",
    tenantId: "TNT-104",
    ip: "185.190.22.8",
    country: "DE",
    asnLabel: "AS24940 Hetzner / Verified Gateway",
    status: "Verified",
    latencyMs: 21,
    attempts: 1,
    maxAttempts: 5,
    algorithm: "HMAC-SHA256",
    signingSecret: "sec_prod_live_alpha_01",
    clockSkew: "+1.1s (within 300s window)",
    cfRay: "887279110023-FRA",
    payload: {
      id: "evt_wh_904085",
      object: "event",
      api_version: "2024-03-01",
      created: 1716295020,
      type: "refund.processed",
      data: {
        object: {
          id: "re_live_881203",
          amount: 29900,
          currency: "usd",
          reason: "requested_by_customer",
          metadata: {
            tenant_id: "TNT-104",
            firm: "Alpha Capital Media",
          },
        },
      },
    },
  },
];

const PAGE_SIZE = 5;

export function CheckoutWebhookLogStitchPage() {
  const { navigate } = usePlatform();
  const [events, setEvents] = React.useState<WebhookEventRecord[]>(INITIAL_WEBHOOK_EVENTS);
  const [blockedIps, setBlockedIps] = React.useState<string[]>([]);
  const [eventTypeFilter, setEventTypeFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [firmFilter, setFirmFilter] = React.useState("all");
  const [timeWindow, setTimeWindow] = React.useState<"24h" | "1h" | "7d">("24h");
  const [page, setPage] = React.useState(1);

  const [selectedId, setSelectedId] = React.useState<string>(INITIAL_WEBHOOK_EVENTS[0].id);
  const [inspectorOpen, setInspectorOpen] = React.useState(true);
  const [inspectorTab, setInspectorTab] = React.useState<"payload" | "headers" | "verification">("payload");

  const [modalEventId, setModalEventId] = React.useState<string | null>(null);
  const [actionMode, setActionMode] = React.useState<"replay" | "block">("block");
  const [overrideReason, setOverrideReason] = React.useState(
    "PSP Key Rotation in Progress / Known Upstream Latency"
  );
  const [justification, setJustification] = React.useState(
    "Suspicious forged ed25519 signature attempt detected on endpoint. Host ASN identified as known VPN/bulletproof proxy."
  );
  const [logToWorm, setLogToWorm] = React.useState(true);

  useEscapeKey(Boolean(modalEventId), () => setModalEventId(null));

  const filteredEvents = React.useMemo(() => {
    return events.filter((ev) => {
      if (eventTypeFilter !== "all" && ev.eventType !== eventTypeFilter) return false;
      if (statusFilter !== "all" && ev.status !== statusFilter) return false;
      if (firmFilter !== "all" && ev.firm !== firmFilter) return false;
      if (timeWindow === "1h" && ev.windowBucket !== "1h") return false;
      if (timeWindow === "24h" && ev.windowBucket === "7d") return false;
      return true;
    });
  }, [events, eventTypeFilter, statusFilter, firmFilter, timeWindow]);

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedEvents = React.useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredEvents.slice(start, start + PAGE_SIZE);
  }, [filteredEvents, currentPage]);

  const selectedEvent =
    events.find((ev) => ev.id === selectedId) ?? filteredEvents[0] ?? events[0];
  const modalEvent = modalEventId ? events.find((ev) => ev.id === modalEventId) ?? null : null;

  const failedEvents = events.filter(
    (ev) => ev.status === "Failed Signature" || ev.status === "Failed IP Blocklist" || ev.status === "Gateway Timeout"
  );
  const verifiedCount = events.filter((ev) => ev.status === "Verified").length;
  const verifiedPct = ((verifiedCount / events.length) * 100).toFixed(2);
  const avgLatency = (
    events.reduce((sum, ev) => sum + ev.latencyMs, 0) / Math.max(1, events.length)
  ).toFixed(1);

  const openReplayModal = (ev: WebhookEventRecord) => {
    setModalEventId(ev.id);
    setActionMode(ev.status === "Verified" ? "replay" : "block");
    setJustification(
      ev.failureReason
        ? `Manual incident inspection for ${ev.id} (${ev.ip} · ${ev.firm}).`
        : `Scheduled diagnostic replay for ${ev.id}.`
    );
  };

  const handleReplayAllFailed = () => {
    if (failedEvents.length === 0) {
      toast({ title: "No failed events in queue", description: "All visible webhook events are verified or quarantined." });
      return;
    }
    const count = failedEvents.length;
    setEvents((prev) =>
      prev.map((ev) =>
        ev.status === "Failed Signature" || ev.status === "Failed IP Blocklist" || ev.status === "Gateway Timeout"
          ? {
              ...ev,
              status: "Verified",
              attempts: Math.min(ev.maxAttempts, ev.attempts + 1),
              failureReason: undefined,
            }
          : ev
      )
    );
    recordAudit({
      action: "webhook.replay_failed_batch",
      entityType: "webhook",
      entityId: "batch-replay",
      reason: `Replayed ${count} failed inbound webhook events into Kafka ingress pipeline`,
    });
    toast({
      title: `Replayed ${count} failed webhook events`,
      description: "Signatures re-verified and queued for downstream tenant dispatch.",
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredEvents.map((ev) => ({
        id: ev.id,
        utcTime: ev.utcTime,
        eventType: ev.eventType,
        firm: ev.firm,
        tenantId: ev.tenantId,
        ip: ev.ip,
        country: ev.country,
        status: ev.status,
        latencyMs: ev.latencyMs,
        attempts: `${ev.attempts}/${ev.maxAttempts}`,
        signature: ev.signature,
      })),
      [
        { key: "id", header: "Event ID" },
        { key: "utcTime", header: "UTC Timestamp" },
        { key: "eventType", header: "Event Type" },
        { key: "firm", header: "Prop Firm" },
        { key: "tenantId", header: "Tenant ID" },
        { key: "ip", header: "Origin IP" },
        { key: "country", header: "Country" },
        { key: "status", header: "Verification Status" },
        { key: "latencyMs", header: "Latency (ms)" },
        { key: "attempts", header: "Attempts" },
        { key: "signature", header: "Signature Digest" },
      ],
      "webhook-ingress-log.csv"
    );
    recordAudit({
      action: "webhook.export_csv",
      entityType: "webhook",
      entityId: "filtered-stream",
      reason: `Exported ${filteredEvents.length} webhook records to CSV`,
    });
    toast({
      title: "Webhook CSV exported",
      description: `${filteredEvents.length} filtered ingress events downloaded.`,
    });
  };

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard?.writeText(value);
      toast({ title: `${label} copied`, description: value.slice(0, 72) });
    } catch {
      toast({ title: `${label} ready`, description: value.slice(0, 72) });
    }
  };

  const handleReplaySingle = (ev: WebhookEventRecord, withOverrideReason?: string) => {
    setEvents((prev) =>
      prev.map((item) =>
        item.id === ev.id
          ? {
              ...item,
              status: "Verified",
              attempts: Math.min(item.maxAttempts, item.attempts + 1),
              failureReason: undefined,
            }
          : item
      )
    );
    recordAudit({
      action: "webhook.replay_single",
      entityType: "webhook",
      entityId: ev.id,
      reason: withOverrideReason || `Manual replay for ${ev.eventType} (${ev.firm})`,
    });
    toast({
      title: `Replayed ${ev.id}`,
      description: `${ev.eventType} dispatched to Kafka ingress.`,
    });
    setModalEventId(null);
  };

  const handleQuarantineIp = (ev: WebhookEventRecord) => {
    if (!justification.trim()) {
      toast({
        title: "Enforcement justification required",
        description: "Enter an audit reason before blocking an IP address globally.",
        variant: "destructive",
      });
      return;
    }
    setBlockedIps((prev) => (prev.includes(ev.ip) ? prev : [...prev, ev.ip]));
    setEvents((prev) =>
      prev.map((item) =>
        item.ip === ev.ip ? { ...item, status: "IP Quarantined" } : item
      )
    );
    recordAudit({
      action: "webhook.ip_quarantine",
      entityType: "security",
      entityId: ev.ip,
      reason: `${justification.trim()}${logToWorm ? " [WORM Attested]" : ""}`,
    });
    toast({
      title: `Blocked IP ${ev.ip}`,
      description: `Global Envoy & Cloudflare WAF quarantine active (${ev.firm}).`,
    });
    setModalEventId(null);
  };

  const resetFilters = () => {
    setEventTypeFilter("all");
    setStatusFilter("all");
    setFirmFilter("all");
    setTimeWindow("24h");
    setPage(1);
    toast({ title: "Filters reset", description: "Showing all logged webhook ingress streams." });
  };

  const statusBadge = (status: VerificationStatus) => {
    if (status === "Verified") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-[11px] font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
          Verified
        </span>
      );
    }
    if (status === "Failed Signature") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error-container text-destructive-foreground-container text-[11px] font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
          Failed Signature
        </span>
      );
    }
    if (status === "IP Quarantined") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error text-destructive-foreground text-[11px] font-bold">
          <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
          IP Quarantined
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error text-destructive-foreground text-[11px] font-bold">
        <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
        {status}
      </span>
    );
  };

  const formattedPayload = React.useMemo(
    () => JSON.stringify(selectedEvent.payload, null, 2),
    [selectedEvent]
  );

  return (
    <>
      <div className="flex flex-col w-full">
        <section className="w-full px-8 py-4 bg-surface-container-low flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-outline uppercase">
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="hover:text-on-surface transition-colors cursor-pointer uppercase"
            >
              Super-Admin
            </button>
            <span className="text-muted-foreground/60 font-mono">/</span>
            <button
              type="button"
              onClick={() => navigate("orders")}
              className="hover:text-on-surface transition-colors cursor-pointer uppercase"
            >
              Checkout &amp; Revenue
            </button>
            <span className="text-muted-foreground/60 font-mono">/</span>
            <span className="text-primary font-bold">Webhook Log</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container text-[11px] font-mono text-on-surface-variant shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
              </span>
              <span className="font-bold text-on-surface">EDGE INGRESS TELEMETRY</span>
              <span className="text-muted-foreground/60 font-normal">·</span>
              <span>{events.length} SAMPLED EVENTS</span>
              <span className="text-muted-foreground/60 font-normal">·</span>
              <span>{blockedIps.length} BLOCKED IPs</span>
              <span className="text-muted-foreground/60 font-normal">·</span>
              <span className="text-primary font-bold">TLS 1.3</span>
              <span className="text-muted-foreground/60 font-normal">·</span>
              <span className="text-tertiary font-bold">WORM: #WH-9041</span>
            </div>
          </div>
        </section>

        <div className="w-full px-8 py-6 space-y-6">
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-2">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-xl bg-surface-container-high text-primary flex items-center justify-center shadow-sm flex-shrink-0">
                <PortalIcon name="webhook" className="text-[30px]" fill />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="font-headline font-semibold text-2xl lg:text-3xl text-on-surface tracking-tight leading-snug">
                    Webhook Log
                  </h1>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-mono font-bold tracking-wide">
                    DIAGNOSTICS &amp; TELEMETRY · REVISION v4.12 · LIVE INGRESS FEED
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant max-w-3xl leading-relaxed">
                  Recent inbound webhook stream with cryptographic signature validation, delivery attempts, latency breakdown, and raw JSON payload inspection for debugging edge integration delivery issues.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 self-start lg:self-center flex-shrink-0">
              <button
                type="button"
                onClick={handleReplayAllFailed}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container text-xs font-bold text-on-surface hover:bg-surface-container-high transition shadow-sm active:scale-95"
                id="btn-replay-failed"
              >
                <PortalIcon name="replay" className="text-[16px] text-tertiary" />
                <span>Replay Failed ({failedEvents.length})</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-xs font-bold text-primary-foreground hover:bg-primary/90 transition shadow-sm active:scale-95"
              >
                <PortalIcon name="file_download" className="text-[16px]" />
                <span>Export CSV ({filteredEvents.length} Events)</span>
              </button>
            </div>
          </header>

          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-surface-container-low shadow-sm hover:shadow-md transition">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-outline">Webhooks (24h Stream)</span>
                <PortalIcon name="stacked_line_chart" className="text-outline text-[18px]" />
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="font-headline font-semibold text-2xl text-on-surface tracking-tight">
                  {(48282 + events.length).toLocaleString()}
                </span>
                <span className="text-[11px] font-bold text-primary flex items-center">
                  <PortalIcon name="arrow_drop_up" className="text-[14px]" />
                  12.4%
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-on-surface-variant font-mono">
                <span>{filteredEvents.length} matching view</span>
                <span className="text-primary font-bold">100% Kafka buffered</span>
              </div>
            </div>
            <div className="p-5 rounded-xl bg-surface-container-low shadow-sm hover:shadow-md transition">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-outline">Verified Ratio</span>
                <PortalIcon name="verified" className="text-primary text-[18px]" />
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="font-headline font-semibold text-2xl text-primary tracking-tight">{verifiedPct}%</span>
                <span className="inline-flex px-1.5 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed text-[10px] font-mono font-bold">
                  Sample Buffer
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-on-surface-variant font-mono">
                <span>{verifiedCount} valid</span>
                <span className="text-error font-medium">{events.length - verifiedCount} flagged</span>
              </div>
            </div>
            <div className="p-5 rounded-xl bg-surface-container-low shadow-sm hover:shadow-md transition">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-outline">Failed / Blocked</span>
                <PortalIcon name="gpp_maybe" className="text-error text-[18px]" />
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="font-headline font-semibold text-2xl text-error tracking-tight">
                  {failedEvents.length}
                </span>
                <span className="inline-flex px-1.5 py-0.5 rounded bg-error-container text-destructive-foreground-container text-[10px] font-mono font-bold">
                  {blockedIps.length} Quarantined
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-on-surface-variant font-mono">
                <span>{events.filter((e) => e.status === "Failed Signature").length} Sig</span>
                <span>·</span>
                <span>{events.filter((e) => e.status === "Failed IP Blocklist").length} IP Denied</span>
                <span>·</span>
                <span>{blockedIps.length} WAF Rules</span>
              </div>
            </div>
            <div className="p-5 rounded-xl bg-surface-container-low shadow-sm hover:shadow-md transition">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-outline">Avg Ingress Latency</span>
                <PortalIcon name="speed" className="text-tertiary text-[18px]" />
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="font-headline font-semibold text-2xl text-on-surface tracking-tight">
                  {avgLatency} ms
                </span>
                <span className="inline-flex px-1.5 py-0.5 rounded bg-secondary-container text-on-secondary-container text-[10px] font-mono font-bold">
                  LD4 Equinix
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-on-surface-variant font-mono">
                <span>P95: 34ms</span>
                <span>P99: 68ms</span>
              </div>
            </div>
          </section>

          <section className="p-4 rounded-xl bg-surface-container-low shadow-sm flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 flex-grow">
              <div className="flex items-center px-3 py-2 rounded-xl bg-surface-container text-xs text-on-surface font-medium shadow-sm">
                <PortalIcon name="filter_alt" className="text-outline text-[16px] me-2" />
                <select
                  aria-label="Event Type"
                  value={eventTypeFilter}
                  onChange={(e) => {
                    setEventTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-transparent focus:outline-none text-xs text-on-surface cursor-pointer"
                >
                  <option value="all">All Events (checkout, refund, dispute...)</option>
                  <option value="checkout.session.completed">checkout.session.completed</option>
                  <option value="payment.intent.succeeded">payment.intent.succeeded</option>
                  <option value="payment.intent.failed">payment.intent.failed</option>
                  <option value="charge.dispute.created">charge.dispute.created</option>
                  <option value="checkout.addon.purchased">checkout.addon.purchased</option>
                  <option value="account.provisioning.requested">account.provisioning.requested</option>
                  <option value="checkout.session.expired">checkout.session.expired</option>
                  <option value="refund.processed">refund.processed</option>
                </select>
              </div>
              <div className="flex items-center px-3 py-2 rounded-xl bg-surface-container text-xs text-on-surface font-medium shadow-sm">
                <PortalIcon name="verified_user" className="text-outline text-[16px] me-2" />
                <select
                  aria-label="Verification Status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-transparent focus:outline-none text-xs text-on-surface cursor-pointer"
                >
                  <option value="all">All Statuses (Verified, Failed Sig...)</option>
                  <option value="Verified">Verified</option>
                  <option value="Failed Signature">Failed Signature</option>
                  <option value="Failed IP Blocklist">Failed IP Blocklist</option>
                  <option value="IP Quarantined">IP Quarantined</option>
                </select>
              </div>
              <div className="flex items-center px-3 py-2 rounded-xl bg-surface-container text-xs text-on-surface font-medium shadow-sm">
                <PortalIcon name="apartment" className="text-outline text-[16px] me-2" />
                <select
                  aria-label="Prop Firm Partition"
                  value={firmFilter}
                  onChange={(e) => {
                    setFirmFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-transparent focus:outline-none text-xs text-on-surface cursor-pointer"
                >
                  <option value="all">All Prop Firms (Alpha, Apex, BlueEdge...)</option>
                  <option value="Alpha Capital Media">Alpha Capital Media</option>
                  <option value="Apex Trader Group">Apex Trader Group</option>
                  <option value="FundFlow Global">FundFlow Global</option>
                  <option value="BlueEdge Funding">BlueEdge Funding</option>
                  <option value="TopTier Prop Desk">TopTier Prop Desk</option>
                  <option value="Kinetix Capital">Kinetix Capital</option>
                </select>
              </div>
              <div className="flex items-center px-3 py-2 rounded-xl bg-surface-container text-xs text-on-surface font-medium shadow-sm">
                <PortalIcon name="schedule" className="text-outline text-[16px] me-2" />
                <select
                  aria-label="Time Window"
                  value={timeWindow}
                  onChange={(e) => {
                    setTimeWindow(e.target.value as "24h" | "1h" | "7d");
                    setPage(1);
                  }}
                  className="w-full bg-transparent focus:outline-none text-xs text-on-surface cursor-pointer"
                >
                  <option value="24h">Last 24 Hours (UTC)</option>
                  <option value="1h">Last 1 Hour (UTC)</option>
                  <option value="7d">Last 7 Days (UTC)</option>
                </select>
              </div>
            </div>
            <div className="flex items-center justify-between xl:justify-end gap-3 flex-shrink-0 pt-2 xl:pt-0">
              <span className="text-xs font-mono text-outline">
                Showing {pagedEvents.length} of {filteredEvents.length} logged events
              </span>
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-2 rounded-xl bg-surface-container text-xs font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition flex items-center gap-1.5 shadow-sm active:scale-95"
              >
                <PortalIcon name="restart_alt" className="text-[14px]" />
                <span>Reset</span>
              </button>
            </div>
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <section
              className={`${inspectorOpen ? "xl:col-span-7" : "xl:col-span-12"} flex flex-col rounded-xl bg-surface-container-low shadow-sm overflow-hidden`}
            >
              <div className="p-4 bg-surface-container flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <h2 className="font-headline font-semibold text-sm text-on-surface tracking-tight">
                    Inbound Webhook Events
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant text-[11px] font-mono font-bold">
                    {filteredEvents.length} matching
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {!inspectorOpen && (
                    <button
                      type="button"
                      onClick={() => setInspectorOpen(true)}
                      className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold"
                    >
                      Open Inspector
                    </button>
                  )}
                  <span className="text-[11px] font-mono text-outline">Feed synced live</span>
                  <div className="w-2 h-2 rounded-full bg-primary animate-pulse"></div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse">
                  <thead>
                    <tr className="bg-surface-container-low text-[10px] font-bold uppercase tracking-wider text-outline font-mono">
                      <th className="py-3 px-4">Received (UTC)</th>
                      <th className="py-3 px-4">Event Signature &amp; Type</th>
                      <th className="py-3 px-4">Origin / Ingress IP</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Latency</th>
                      <th className="py-3 px-4">Attempts</th>
                      <th className="py-3 px-4 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="text-xs divide-y-0" id="events-table-body">
                    {pagedEvents.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-on-surface-variant">
                          No webhook events match your active filters. Click Reset to view all events.
                        </td>
                      </tr>
                    ) : (
                      pagedEvents.map((ev) => {
                        const isSelected = inspectorOpen && ev.id === selectedEvent.id;
                        return (
                          <tr
                            key={ev.id}
                            onClick={() => {
                              setSelectedId(ev.id);
                              setInspectorOpen(true);
                            }}
                            className={`group cursor-pointer transition ${
                              isSelected
                                ? "bg-surface-container-high"
                                : "hover:bg-surface-container"
                            }`}
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="font-semibold text-on-surface block leading-tight">
                                {ev.relativeTime}
                              </span>
                              <span className="text-[10px] font-mono text-outline">
                                {ev.utcTime.replace(".408", "").replace(".114", "")}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex flex-col gap-1">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold w-max ${ev.eventBadgeClass}`}
                                >
                                  {ev.eventType}
                                </span>
                                <span
                                  className={`text-[10px] font-mono flex items-center gap-1 ${
                                    ev.status === "Failed Signature"
                                      ? "text-error font-bold"
                                      : "text-outline"
                                  }`}
                                >
                                  {ev.signature}
                                  <button
                                    type="button"
                                    aria-label={`Copy signature for ${ev.id}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleCopyText(ev.fullSignatureHeader, "Signature");
                                    }}
                                    className="hover:text-on-surface"
                                  >
                                    <PortalIcon name="content_copy" className="text-[12px]" />
                                  </button>
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex flex-col">
                                <span className="font-medium text-on-surface">{ev.firm}</span>
                                <span
                                  className={`text-[10px] font-mono ${
                                    ev.status === "Failed IP Blocklist" || ev.status === "IP Quarantined"
                                      ? "text-error font-bold"
                                      : "text-outline"
                                  }`}
                                >
                                  {ev.ip} [{ev.country}]
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">{statusBadge(ev.status)}</td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-surface-container font-mono text-[11px] font-semibold text-on-surface">
                                {ev.latencyMs} ms
                              </span>
                            </td>
                            <td
                              className={`py-3 px-4 whitespace-nowrap font-mono text-[11px] ${
                                ev.status !== "Verified" ? "text-error font-bold" : "text-on-surface"
                              }`}
                            >
                              {ev.attempts}/{ev.maxAttempts}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap text-end">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedId(ev.id);
                                    setInspectorOpen(true);
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                                    isSelected
                                      ? "bg-primary text-primary-foreground shadow-sm"
                                      : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                                  }`}
                                >
                                  Inspect
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Replay event ${ev.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openReplayModal(ev);
                                  }}
                                  className="p-1 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container-high transition"
                                >
                                  <PortalIcon name="replay" className="text-[16px]" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-surface-container flex items-center justify-between text-xs text-on-surface-variant">
                <div className="flex items-center gap-2">
                  <span>
                    Page {currentPage} of {totalPages}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className={`px-3 py-1.5 rounded-lg bg-surface text-xs font-bold ${
                      currentPage <= 1
                        ? "text-outline cursor-not-allowed opacity-60"
                        : "text-on-surface hover:bg-surface-container-highest shadow-sm"
                    }`}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className={`px-3 py-1.5 rounded-lg bg-surface text-xs font-bold ${
                      currentPage >= totalPages
                        ? "text-outline cursor-not-allowed opacity-60"
                        : "text-on-surface hover:bg-surface-container-highest shadow-sm"
                    }`}
                  >
                    Next Page
                  </button>
                </div>
              </div>
            </section>

            {inspectorOpen && (
              <section className="xl:col-span-5 flex flex-col rounded-xl bg-surface-container-low shadow-md overflow-hidden">
                <div className="p-5 bg-surface-container flex flex-col gap-3">
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-primary text-primary-foreground font-mono text-xs font-bold">
                          {selectedEvent.eventType}
                        </span>
                        {statusBadge(selectedEvent.status)}
                      </div>
                      <p className="text-[11px] font-mono text-on-surface-variant">
                        Received {selectedEvent.relativeTime} ({selectedEvent.utcTime}) · ID:{" "}
                        <span className="font-bold text-on-surface">{selectedEvent.id}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Close inspector panel"
                      onClick={() => setInspectorOpen(false)}
                      className="p-1.5 rounded-lg bg-surface-container-high text-outline hover:text-on-surface hover:bg-surface-container-highest transition"
                    >
                      <PortalIcon name="close" className="text-[18px]" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1 border-b-0 pt-1">
                    <button
                      type="button"
                      onClick={() => setInspectorTab("payload")}
                      className={`px-3.5 py-1.5 rounded-lg text-xs transition ${
                        inspectorTab === "payload"
                          ? "bg-surface font-bold text-primary shadow-sm"
                          : "font-semibold text-outline hover:text-on-surface hover:bg-surface"
                      }`}
                      id="tab-btn-payload"
                    >
                      Payload (JSON)
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab("headers")}
                      className={`px-3.5 py-1.5 rounded-lg text-xs transition ${
                        inspectorTab === "headers"
                          ? "bg-surface font-bold text-primary shadow-sm"
                          : "font-semibold text-outline hover:text-on-surface hover:bg-surface"
                      }`}
                      id="tab-btn-headers"
                    >
                      Headers (6)
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab("verification")}
                      className={`px-3.5 py-1.5 rounded-lg text-xs transition ${
                        inspectorTab === "verification"
                          ? "bg-surface font-bold text-primary shadow-sm"
                          : "font-semibold text-outline hover:text-on-surface hover:bg-surface"
                      }`}
                      id="tab-btn-verification"
                    >
                      Signature Verification
                    </button>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  {inspectorTab === "payload" && (
                    <div className="space-y-4" id="inspector-tab-payload">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-outline">
                          Decoded Payload Body
                        </span>
                        <span className="text-[11px] font-mono text-outline">
                          Content-Length: {formattedPayload.length} B
                        </span>
                      </div>
                      <div className="p-4 rounded-xl bg-inverse-surface text-inverse-on-surface font-mono text-[11px] leading-relaxed overflow-x-auto shadow-inner">
                        <pre className="whitespace-pre">
                          <code>{formattedPayload}</code>
                        </pre>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-container space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-on-surface">
                            Cryptographic Verification Proof
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                              selectedEvent.status === "Verified" ? "text-primary" : "text-error"
                            }`}
                          >
                            <PortalIcon
                              name={selectedEvent.status === "Verified" ? "check_circle" : "gpp_bad"}
                              className="text-[14px]"
                            />
                            {selectedEvent.status === "Verified" ? "Match Validated" : selectedEvent.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-[11px] font-mono">
                          <div>
                            <span className="text-outline block">Algorithm:</span>
                            <span className="font-semibold text-on-surface">{selectedEvent.algorithm}</span>
                          </div>
                          <div>
                            <span className="text-outline block">Signing Secret:</span>
                            <span className="font-semibold text-on-surface">{selectedEvent.signingSecret}</span>
                          </div>
                          <div>
                            <span className="text-outline block">Header Signature:</span>
                            <span className="text-on-surface truncate block" title={selectedEvent.fullSignatureHeader}>
                              {selectedEvent.fullSignatureHeader}
                            </span>
                          </div>
                          <div>
                            <span className="text-outline block">Clock Skew / Window:</span>
                            <span className="font-semibold text-primary">{selectedEvent.clockSkew}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectorTab === "headers" && (
                    <div className="space-y-3" id="inspector-tab-headers">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-outline block">
                        HTTP Ingress Headers
                      </span>
                      <div className="p-4 rounded-xl bg-surface-container font-mono text-[11px] space-y-2 text-on-surface">
                        <div className="flex justify-between border-b pb-1 border-border/30">
                          <span className="text-outline">Host:</span>
                          <span className="font-semibold">ingress-edge.terradesk.trade</span>
                        </div>
                        <div className="flex justify-between border-b pb-1 border-border/30">
                          <span className="text-outline">Content-Type:</span>
                          <span className="font-semibold">application/json; charset=utf-8</span>
                        </div>
                        <div className="flex justify-between border-b pb-1 border-border/30 gap-3">
                          <span className="text-outline">X-Terra-Signature:</span>
                          <span className="font-semibold text-primary truncate">{selectedEvent.fullSignatureHeader}</span>
                        </div>
                        <div className="flex justify-between border-b pb-1 border-border/30">
                          <span className="text-outline">X-Forwarded-For:</span>
                          <span className="font-semibold">{selectedEvent.ip}</span>
                        </div>
                        <div className="flex justify-between border-b pb-1 border-border/30">
                          <span className="text-outline">CF-RAY:</span>
                          <span className="font-semibold">{selectedEvent.cfRay}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-outline">User-Agent:</span>
                          <span className="font-semibold">TerraGateway/4.12 IngressEngine</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {inspectorTab === "verification" && (
                    <div className="space-y-3" id="inspector-tab-verification">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-outline block">
                        Cryptographic Handshake Timeline
                      </span>
                      <div className="space-y-2 text-xs">
                        <div className="p-3 rounded-lg bg-surface-container flex items-center justify-between">
                          <span className="text-on-surface font-medium">1. Secret Decryption &amp; Fetch (HSM Vault)</span>
                          <span className="font-mono text-primary font-bold">0.8 ms</span>
                        </div>
                        <div className="p-3 rounded-lg bg-surface-container flex items-center justify-between">
                          <span className="text-on-surface font-medium">2. Canonical Hash Computation ({selectedEvent.algorithm})</span>
                          <span className="font-mono text-primary font-bold">1.2 ms</span>
                        </div>
                        <div className="p-3 rounded-lg bg-surface-container flex items-center justify-between">
                          <span className="text-on-surface font-medium">3. Constant-Time Digest Comparison</span>
                          <span
                            className={`font-mono font-bold ${
                              selectedEvent.status === "Failed Signature" ? "text-error" : "text-primary"
                            }`}
                          >
                            {selectedEvent.status === "Failed Signature" ? "MISMATCH" : "0.1 ms"}
                          </span>
                        </div>
                        <div className="p-3 rounded-lg bg-surface-container flex items-center justify-between">
                          <span className="text-on-surface font-medium">4. Replay Window &amp; IP Allowlist</span>
                          <span
                            className={`font-mono font-bold ${
                              selectedEvent.status === "Failed IP Blocklist" ||
                              selectedEvent.status === "IP Quarantined"
                                ? "text-error"
                                : "text-primary"
                            }`}
                          >
                            {selectedEvent.status === "Failed IP Blocklist" ||
                            selectedEvent.status === "IP Quarantined"
                              ? "BLOCKED"
                              : `PASS (${selectedEvent.clockSkew.split(" ")[0]})`}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="pt-3 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyText(formattedPayload, "Raw JSON payload")}
                      className="px-3.5 py-2 rounded-xl bg-surface-container text-xs font-bold text-on-surface hover:bg-surface-container-high transition shadow-sm flex items-center gap-1.5 active:scale-95"
                    >
                      <PortalIcon name="content_copy" className="text-[16px]" />
                      <span>Copy Raw JSON</span>
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openReplayModal(selectedEvent)}
                        className="px-3.5 py-2 rounded-xl bg-secondary-container text-on-secondary-container text-xs font-bold hover:bg-secondary-fixed transition flex items-center gap-1.5 shadow-sm active:scale-95"
                      >
                        <PortalIcon name="replay" className="text-[16px]" />
                        <span>Replay Event ↺</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectorOpen(false)}
                        className="px-3.5 py-2 rounded-xl bg-surface text-outline hover:text-on-surface text-xs font-bold transition"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>

          <section className="mt-4 p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-surface-container-high text-tertiary flex items-center justify-center flex-shrink-0">
                <PortalIcon name="policy" className="text-[22px]" />
              </div>
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-on-surface block">
                  SEC Rule 17a-4 &amp; SOC 2 Type II Immutable WORM Attestation
                </span>
                <p className="text-[11px] text-on-surface-variant max-w-4xl leading-relaxed">
                  All inbound webhook payloads and cryptographic handshake attestations are immutably archived in append-only WORM logs with SHA-256 chained digests for 7-year audit retention. Merkle Root:{" "}
                  <span className="font-mono font-bold text-on-surface">0x9f4a...4182</span> · Ingress Gateway Cluster LD4-01.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-container font-mono text-[11px] font-bold text-on-surface shadow-sm">
                <PortalIcon name="format_image_left" className="text-primary text-[14px]" />
                AUDIT SEAL VERIFIED
              </span>
            </div>
          </section>
        </div>
      </div>

      {modalEvent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto"
        >
          <div className="relative w-full max-w-2xl bg-surface-container-lowest rounded-2xl shadow-2xl overflow-hidden my-auto transform transition-all duration-200">
            <div className="h-1.5 w-full bg-gradient-to-r from-error via-tertiary to-error"></div>
            <div className="p-6 pb-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-error/10 text-error text-[10px] font-bold tracking-wider uppercase">
                      <span className="w-1.5 h-1.5 rounded-full bg-error animate-pulse"></span>
                      Security Intervention &amp; Replay
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant text-[10px] font-semibold tracking-wider uppercase">
                      Ingress Gateway LD4
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-container text-primary text-[10px] font-semibold tracking-wider uppercase">
                      <PortalIcon name="verified" className="text-[12px]" />
                      Audit Tracked
                    </span>
                  </div>
                  <h2 className="text-xl font-headline font-bold text-on-surface tracking-tight pt-1">
                    Replay Event &amp; Ingress Quarantine
                  </h2>
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    Simulate replay execution of webhook payload or add originating IP to platform firewall blocklist.
                  </p>
                </div>
                <button
                  aria-label="Close modal"
                  className="w-8 h-8 rounded-full bg-surface-container-low hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-colors shrink-0"
                  type="button"
                  onClick={() => setModalEventId(null)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
            </div>

            <div className="px-6 space-y-5 max-h-[calc(85vh-200px)] overflow-y-auto">
              <div className="bg-surface-container-low rounded-xl p-4 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-outline block mb-0.5">Event ID</span>
                    <span className="font-mono font-bold text-on-surface">{modalEvent.id}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-outline block mb-0.5">Received Time</span>
                    <span className="text-on-surface font-semibold">
                      {modalEvent.utcTime.slice(0, 8)} UTC{" "}
                      <span className="text-[10px] text-outline font-normal">({modalEvent.relativeTime})</span>
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-outline block mb-0.5">Event Type</span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-error text-destructive-foreground uppercase">
                      {modalEvent.eventType}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-outline block mb-0.5">Origin Tenant</span>
                    <span className="text-on-surface font-semibold truncate block">
                      {modalEvent.firm} ({modalEvent.tenantId})
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between bg-surface-container px-3 py-2 rounded-lg text-xs">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="public_off" className="text-[16px] text-error" />
                    <span className="font-semibold text-on-surface">Originating IP:</span>
                    <span className="font-mono font-bold text-error">
                      {modalEvent.ip} ({modalEvent.country})
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-error bg-error-container/60 px-2 py-0.5 rounded">
                    {modalEvent.asnLabel}
                  </span>
                </div>
                {modalEvent.failureReason && (
                  <div className="bg-surface-container-high/60 rounded-lg p-3 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-error font-bold text-[11px]">
                      <PortalIcon name="warning" className="text-[14px]" />
                      Failure Diagnostics ({modalEvent.status})
                    </div>
                    <p className="font-mono text-[11px] text-on-surface-variant leading-relaxed break-all">
                      {modalEvent.failureReason}
                    </p>
                  </div>
                )}
                <div className="flex items-center justify-between text-[11px] text-on-surface-variant pt-0.5 px-1">
                  <div className="flex items-center gap-1.5">
                    <PortalIcon
                      name={modalEvent.status === "Verified" ? "verified" : "gpp_bad"}
                      className={`text-[14px] ${modalEvent.status === "Verified" ? "text-primary" : "text-error"}`}
                    />
                    <span className={`font-bold ${modalEvent.status === "Verified" ? "text-primary" : "text-error"}`}>
                      STATUS: {modalEvent.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span>
                      Clock Skew: <strong className="text-on-surface">{modalEvent.clockSkew}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider font-bold text-outline">
                    Action Configuration
                  </span>
                  <span className="text-[11px] text-outline">Select mitigation workflow</span>
                </div>
                <label className="block p-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors cursor-pointer">
                  <div className="flex items-start gap-3">
                    <input
                      checked={actionMode === "replay"}
                      onChange={() => setActionMode("replay")}
                      className="mt-0.5 text-primary focus:ring-primary accent-primary h-4 w-4"
                      name="action_mode"
                      type="radio"
                      value="replay"
                    />
                    <div className="w-full space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-on-surface">Replay Webhook Event</span>
                        <span className="text-[10px] uppercase font-bold text-outline bg-surface-container px-2 py-0.5 rounded">
                          Retry Safe
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant leading-relaxed">
                        Resend payload to internal Kafka ingress queue with verification override. Requires operator reason.
                      </p>
                      <div className="pt-1">
                        <select
                          disabled={actionMode !== "replay"}
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value)}
                          className={`w-full bg-surface-container px-3 py-1.5 rounded-lg text-xs ${
                            actionMode === "replay"
                              ? "text-on-surface cursor-pointer"
                              : "text-outline opacity-70 cursor-not-allowed"
                          }`}
                        >
                          <option>PSP Key Rotation in Progress / Known Upstream Latency</option>
                          <option>Operator Manual Override (Authorised Ops #7)</option>
                          <option>Dry-run Payload Debug Session</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </label>

                <div className="p-4 rounded-xl bg-surface-container-low shadow-sm space-y-3 relative overflow-hidden">
                  <div className="absolute start-0 top-0 bottom-0 w-1 bg-error"></div>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      checked={actionMode === "block"}
                      onChange={() => setActionMode("block")}
                      className="mt-0.5 text-error focus:ring-error accent-error h-4 w-4"
                      name="action_mode"
                      type="radio"
                      value="block"
                    />
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-on-surface">
                          Block IP Address &amp; Quarantine Host
                        </span>
                        <span className="text-[10px] font-bold uppercase bg-error/15 text-error px-2 py-0.5 rounded">
                          Active Quarantine
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant leading-relaxed">
                        Permanently reject inbound connections from{" "}
                        <span className="font-mono font-bold text-on-surface">{modalEvent.ip}</span> across all platform checkout endpoints.
                      </p>
                    </div>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 ps-7">
                    <div className="bg-surface-container rounded-lg p-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-outline block">
                        Quarantine Scope
                      </span>
                      <span className="text-xs font-semibold text-on-surface flex items-center gap-1.5 mt-0.5">
                        <PortalIcon name="domain" className="text-[14px] text-tertiary" />
                        All 42 Prop Firms (Global Ingress)
                      </span>
                    </div>
                    <div className="bg-surface-container rounded-lg p-2.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-outline block">
                        Enforcement Duration
                      </span>
                      <span className="text-xs font-semibold text-error flex items-center gap-1.5 mt-0.5">
                        <PortalIcon name="lock_clock" className="text-[14px]" />
                        Permanent (Requires Super-Admin Unblock)
                      </span>
                    </div>
                  </div>
                  <div className="ps-7 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold uppercase text-outline">
                        Mandatory Enforcement Justification
                      </label>
                      <span className="text-[10px] text-outline">{justification.length} / 500 chars</span>
                    </div>
                    <textarea
                      maxLength={500}
                      value={justification}
                      onChange={(e) => setJustification(e.target.value)}
                      className="w-full bg-surface-container rounded-lg p-2.5 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-error font-body leading-relaxed resize-none"
                      rows={2}
                    />
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-surface-container rounded-xl space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="fingerprint" className="text-[16px] text-primary" />
                    <span className="text-on-surface-variant">Attestation:</span>
                    <span className="font-bold text-on-surface">Marcus Vance (CRO / Ops Principal)</span>
                  </div>
                  <span className="font-mono text-[11px] text-outline font-semibold">#LD4-WH-882049</span>
                </div>
                <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                  <input
                    checked={logToWorm}
                    onChange={(e) => setLogToWorm(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded text-primary focus:ring-primary accent-primary"
                    type="checkbox"
                  />
                  <span className="text-xs text-on-surface leading-snug">
                    Log incident to <strong className="font-semibold text-on-surface">SEC Rule 17a-4 WORM audit ledger</strong> and notify tenant compliance officer via automated dispatch.
                  </span>
                </label>
              </div>
            </div>

            <div className="mt-4 p-6 pt-4 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                type="button"
                onClick={() => setModalEventId(null)}
              >
                Cancel &amp; Retain Event
              </button>
              <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto">
                <button
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors flex items-center justify-center gap-1.5"
                  type="button"
                  onClick={() => handleReplaySingle(modalEvent, overrideReason)}
                >
                  <PortalIcon name="fast_forward" className="text-[16px] text-outline" />
                  Replay Without Blocking
                </button>
                <button
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold bg-[#c25e38] hover:bg-[#b0532f] text-white shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2"
                  type="button"
                  onClick={() =>
                    actionMode === "replay"
                      ? handleReplaySingle(modalEvent, overrideReason)
                      : handleQuarantineIp(modalEvent)
                  }
                >
                  <span>
                    {actionMode === "replay"
                      ? `Confirm Replay (${modalEvent.id})`
                      : `Confirm & Block IP (${modalEvent.ip})`}
                  </span>
                  <PortalIcon name={actionMode === "replay" ? "replay" : "block"} className="text-[15px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
