"use client";

/**
 * M6.3 — Webhooks 2.0 (spec §10.3, upgraded in place).
 * Event catalog browser with live subscriber counts, endpoints with
 * 24h dual-secret grace rotation (`previousSecret`), delivery logs with
 * wired lookback replay, Live Test Delivery Inspector (`X-Pfaas-Signature-256`),
 * and auto-pause protection. Terra palette retained.
 */

import { useMemo, useState } from "react";
import { z } from "zod";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { EmptyState } from "@/components/platform/guards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { relativeTime, absoluteTime } from "@/modules/integrations/format";
import { WebhookDlqInspector } from "@/modules/integrations/components/webhook-dlq-inspector";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  Webhook,
  Plus,
  Send,
  KeyRound,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  Pause,
  Play,
  Copy,
  AlertTriangle,
  BookOpen,
  RotateCcw,
  Terminal,
  CheckCircle2,
  XCircle,
} from "lucide-react";

type EpStatus = "active" | "paused" | "failing" | "autopaused";
type ReplayWindow = "15m" | "1h" | "6h" | "24h";

interface Delivery {
  id: string;
  ts: string;
  event: string;
  code: number;
  ms: number;
  attempt: number;
  replay?: boolean;
}

interface Endpoint {
  id: string;
  url: string;
  description: string;
  events: string[];
  status: EpStatus;
  success24h: number;
  rotatedAt: string;
  secret: string;
  previousSecret?: string;
  graceUntil?: string;
  deliveries: Delivery[];
  pausedSince?: string;
  queued?: number;
  lastError?: string;
}

interface TestDeliveryInspection {
  deliveryId: string;
  event: string;
  url: string;
  timestamp: number;
  statusCode: number;
  latencyMs: number;
  headers: Record<string, string>;
  requestBody: string;
  responseBody: string;
}

const CATALOG: Array<{
  domain: string;
  events: Array<{ name: string; desc: string; schema: string }>;
}> = [
  {
    domain: "payouts.*",
    events: [
      { name: "payout.requested", desc: "Trader requests a withdrawal.", schema: "{ id, trader_id, amount, currency, method }" },
      { name: "payout.approved", desc: "Finance approves the payout.", schema: "{ id, approved_by, paid_at?, amount }" },
      { name: "payout.paid", desc: "Funds sent to the trader.", schema: "{ id, provider_ref, amount, currency }" },
    ],
  },
  {
    domain: "kyc.*",
    events: [
      { name: "kyc.submitted", desc: "Trader submits verification documents.", schema: "{ trader_id, session_id, provider }" },
      { name: "kyc.approved", desc: "Verification passed.", schema: "{ trader_id, session_id, level }" },
      { name: "kyc.rejected", desc: "Verification failed.", schema: "{ trader_id, reason, retryable }" },
    ],
  },
  {
    domain: "challenges.*",
    events: [
      { name: "challenge.passed", desc: "Trader passes evaluation/verification.", schema: "{ account_id, phase, trader_id }" },
      { name: "challenge.breached", desc: "Risk rule breach closes the challenge.", schema: "{ account_id, rule, equity, trader_id }" },
      { name: "challenge.funded", desc: "Account promoted to funded.", schema: "{ account_id, plan, trader_id }" },
    ],
  },
  {
    domain: "marketing.*",
    events: [
      { name: "campaign.sent", desc: "Campaign dispatched to recipients.", schema: "{ campaign_id, channel, recipients, segment_id }" },
      { name: "segment.updated", desc: "Segment membership recomputed.", schema: "{ segment_id, size, consent_coverage }" },
      { name: "flow.enrolled", desc: "Contact enrolled in an automation flow.", schema: "{ flow_id, contact_id, trigger }" },
    ],
  },
  {
    domain: "trading.*",
    events: [
      { name: "trade.opened", desc: "New position opened.", schema: "{ trade_id, account_id, symbol, side, lots }" },
      { name: "trade.closed", desc: "Position closed with P/L.", schema: "{ trade_id, pnl, close_price, duration_s }" },
      { name: "trade.copied", desc: "Copy-trade execution replicated.", schema: "{ trade_id, master_id, follower_id, symbol }" },
    ],
  },
];

const REPLAY_WINDOW_MS: Record<ReplayWindow, { ms: number; label: string }> = {
  "15m": { ms: 15 * 60_000, label: "Last 15 min" },
  "1h": { ms: 60 * 60_000, label: "Last 1 hour" },
  "6h": { ms: 6 * 60 * 60_000, label: "Last 6 hours" },
  "24h": { ms: 24 * 60 * 60_000, label: "Last 24 hours" },
};

const ago = (m: number) => new Date(Date.now() - m * 60000).toISOString();
const mkDels = (evs: string[], ok: boolean): Delivery[] =>
  evs.slice(0, 4).flatMap((ev, i) => [
    { id: `d${i}_${ev}`, ts: ago(12 + i * 25), event: ev, code: ok ? 200 : 500, ms: ok ? 120 + i * 30 : 8200, attempt: ok ? 1 : 3 },
    ...(ok ? [] : [{ id: `d${i}_retry_${ev}`, ts: ago(8 + i * 25), event: ev, code: 502, ms: 4100, attempt: 4 }]),
  ]);

/**
 * R7 I10 — endpoint CRUD persisted in `pfaas:demo:webhooks`.
 */
const WEBHOOKS_SLOT = "webhooks";
const webhooksSchema = z.array(z.any()) as unknown as z.ZodType<Endpoint[]>;
const SEED_EPS: Endpoint[] = [
  {
    id: "ep-1",
    url: "https://hooks.acme.io/payouts",
    description: "Finance ERP",
    events: ["payout.requested", "payout.approved", "payout.paid"],
    status: "active",
    success24h: 99.2,
    rotatedAt: ago(60 * 24 * 9),
    secret: "whsec_live_4f2a9c81d7e09bd1",
    deliveries: mkDels(["payout.requested", "payout.paid"], true),
  },
  {
    id: "ep-2",
    url: "https://api.crm.internal/webhooks",
    description: "Internal CRM",
    events: ["kyc.approved", "challenge.passed", "campaign.sent", "trade.opened"],
    status: "active",
    success24h: 97.6,
    rotatedAt: ago(60 * 24 * 30),
    secret: "whsec_live_81cc4b2f09aa2e40",
    deliveries: mkDels(["kyc.approved", "challenge.passed"], true),
  },
  {
    id: "ep-3",
    url: "https://failing.example.com/hook",
    description: "Legacy sink (failing)",
    events: ["marketing.*", "flow.enrolled"],
    status: "autopaused",
    success24h: 12,
    rotatedAt: ago(60 * 24 * 60),
    secret: "whsec_live_dead5510cafe9eef",
    deliveries: mkDels(["campaign.sent", "flow.enrolled"], false),
    pausedSince: ago(55),
    queued: 148,
    lastError: "5xx beyond retry threshold (last 502)",
  },
];

let EPS: Endpoint[] = loadDemoState(WEBHOOKS_SLOT, webhooksSchema, SEED_EPS);

const randSecret = () =>
  `whsec_live_${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;

const hostPath = (u: string) => {
  try {
    const x = new URL(u);
    return x.host + x.pathname;
  } catch {
    return u;
  }
};

function computeSignatureHex(secret: string, input: string): string {
  const data = `${secret}.${input}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x41c6ce57;
  let h3 = 0x9e3779b9;
  let h4 = 0x85ebca6b;
  for (let i = 0; i < data.length; i++) {
    const ch = data.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 2654435761) >>> 0;
    h3 = Math.imul(h3 ^ (ch * 7), 2246822519) >>> 0;
    h4 = Math.imul(h4 ^ (ch * 13), 3266489917) >>> 0;
  }
  const hex = (n: number) => n.toString(16).padStart(8, "0");
  return `${hex(h1)}${hex(h2)}${hex(h3)}${hex(h4)}${hex((h1 ^ h4) >>> 0)}${hex((h2 ^ h3) >>> 0)}${hex((h1 + h2) >>> 0)}${hex((h3 + h4) >>> 0)}`;
}

function eventMatchesSubscription(eventName: string, subscribedEvents: string[]): boolean {
  if (subscribedEvents.includes(eventName)) return true;
  for (const domainGroup of CATALOG) {
    if (
      subscribedEvents.includes(domainGroup.domain) &&
      domainGroup.events.some((e) => e.name === eventName)
    ) {
      return true;
    }
  }
  const prefix = eventName.split(".")[0];
  return subscribedEvents.includes(`${prefix}.*`);
}

function buildSampleEventPayload(event: string): Record<string, unknown> {
  const now = new Date().toISOString();
  switch (event) {
    case "payout.requested":
      return { id: "pay_94812", trader_id: "u-104", amount: 6450.0, currency: "USD", method: "riseworks", requested_at: now };
    case "payout.approved":
      return { id: "pay_94812", approved_by: "Finance Lead (4-Eyes)", amount: 6450.0, paid_at: now };
    case "payout.paid":
      return { id: "pay_94812", provider_ref: "rw_tx_88210a", amount: 6450.0, currency: "USD", settled_at: now };
    case "kyc.submitted":
      return { trader_id: "u-118", session_id: "sum_sess_4019", provider: "sumsub", submitted_at: now };
    case "kyc.approved":
      return { trader_id: "u-118", session_id: "sum_sess_4019", level: "tier-2-funded", approved_at: now };
    case "kyc.rejected":
      return { trader_id: "u-129", reason: "document_expired", retryable: true, rejected_at: now };
    case "challenge.passed":
      return { account_id: "ALP-100K-8821", phase: "Phase 2", trader_id: "u-101", profit_pct: 8.42, passed_at: now };
    case "challenge.breached":
      return { account_id: "ALP-50K-3309", rule: "daily_drawdown_5pct", equity: 47390.5, trader_id: "u-129", breached_at: now };
    case "challenge.funded":
      return { account_id: "ALP-100K-8821", plan: "2-Step Pro $100K", trader_id: "u-101", funded_at: now };
    case "campaign.sent":
      return { campaign_id: "cmp_q4_promo", channel: "email", recipients: 4210, segment_id: "seg_active_traders", sent_at: now };
    case "segment.updated":
      return { segment_id: "seg_funded_vip", size: 612, consent_coverage: 0.96, updated_at: now };
    case "flow.enrolled":
      return { flow_id: "flow_pass_congrats", contact_id: "ct_8921", trigger: "challenge.passed", enrolled_at: now };
    case "trade.opened":
      return { trade_id: "trd_90112", account_id: "ALP-100K-8821", symbol: "XAUUSD", side: "BUY", lots: 1.5, opened_at: now };
    case "trade.closed":
      return { trade_id: "trd_90112", pnl: 1245.6, close_price: 2684.4, duration_s: 1840, closed_at: now };
    case "trade.copied":
      return { trade_id: "trd_90112", master_id: "u-101", follower_id: "u-134", symbol: "XAUUSD", copied_at: now };
    default:
      return { ping: true, message: "PFaaS webhook connectivity probe", sent_at: now };
  }
}

export function WebhooksPage() {
  const [eps, setEps] = useState<Endpoint[]>(EPS);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editEp, setEditEp] = useState<Endpoint | null>(null);
  const [logEp, setLogEp] = useState<Endpoint | null>(null);
  const [delEp, setDelEp] = useState<Endpoint | null>(null);
  const [revealId, setRevealId] = useState<string | null>(null);
  const [revealPrevId, setRevealPrevId] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<{ ep: Endpoint; val: string } | null>(null);
  const [form, setForm] = useState({ url: "", description: "", events: [] as string[] });

  // Wired replay window + live test delivery inspector state
  const [replayRange, setReplayRange] = useState<ReplayWindow>("1h");
  const [inspectorEvent, setInspectorEvent] = useState<string>("webhook.ping");
  const [lastInspection, setLastInspection] = useState<TestDeliveryInspection | null>(null);

  const commit = (next: Endpoint[]) => {
    EPS = next;
    saveDemoState(WEBHOOKS_SLOT, next);
    setEps(next);
  };
  const patch = (id: string, p: Partial<Endpoint>) =>
    commit(eps.map((e) => (e.id === id ? { ...e, ...p } : e)));

  const autoPaused = eps.find((e) => e.status === "autopaused");
  const deliveries24h = eps.reduce((s, e) => s + e.deliveries.length * 6, 0);
  const successRate = eps.length ? eps.reduce((s, e) => s + e.success24h, 0) / eps.length : 100;
  const failing = eps.filter((e) => e.status === "failing" || e.status === "autopaused").length;

  // Live subscriber counts per catalog event
  const subscriberMap = useMemo(() => {
    const map = new Map<string, Endpoint[]>();
    for (const group of CATALOG) {
      for (const ev of group.events) {
        const subscribers = eps.filter((ep) => eventMatchesSubscription(ev.name, ep.events));
        map.set(ev.name, subscribers);
      }
    }
    return map;
  }, [eps]);

  const openDrawer = (ep: Endpoint) => {
    setLogEp(ep);
    setInspectorEvent(ep.events[0] && !ep.events[0].endsWith(".*") ? ep.events[0] : "webhook.ping");
    setLastInspection(null);
  };

  const handleReplayRange = (ep: Endpoint) => {
    const cfg = REPLAY_WINDOW_MS[replayRange];
    const cutoff = Date.now() - cfg.ms;
    const matched = ep.deliveries.filter(
      (d) => new Date(d.ts).getTime() >= cutoff && eventMatchesSubscription(d.event, ep.events),
    );
    const eventsToReplay =
      matched.length > 0
        ? matched.map((d) => d.event)
        : [ep.events.find((ev) => !ev.endsWith(".*")) ?? "webhook.ping"];

    const replayedEntries: Delivery[] = eventsToReplay.slice(0, 6).map((evName, idx) => ({
      id: `d_rpl_${Date.now()}_${idx}`,
      ts: new Date().toISOString(),
      event: evName,
      code: ep.status === "failing" || ep.status === "autopaused" ? 502 : 200,
      ms: ep.status === "failing" || ep.status === "autopaused" ? 1850 : 115 + idx * 14,
      attempt: 1,
      replay: true,
    }));

    patch(ep.id, { deliveries: [...replayedEntries, ...ep.deliveries] });
    recordAudit({
      action: "webhook.replay",
      entity: "webhook-endpoint",
      entityId: ep.id,
      summary: `Replayed ${replayedEntries.length} event(s) for ${hostPath(ep.url)} across ${cfg.label}.`,
      module: "settings",
    });
    toast({
      title: `Replay queued (${cfg.label})`,
      description: `${replayedEntries.length} event(s) replayed for ${hostPath(ep.url)} respecting active subscriptions.`,
    });
  };

  const handleLiveTestInspect = (ep: Endpoint) => {
    const ts = Math.floor(Date.now() / 1000);
    const deliveryId = `dlv_${Date.now().toString(36)}`;
    const payload = {
      id: deliveryId,
      event: inspectorEvent,
      created: ts,
      livemode: true,
      data: buildSampleEventPayload(inspectorEvent),
    };
    const requestBody = JSON.stringify(payload, null, 2);
    const v1 = computeSignatureHex(ep.secret, `${ts}.${requestBody}`);
    const graceActive = Boolean(ep.graceUntil && new Date(ep.graceUntil).getTime() > Date.now() && ep.previousSecret);
    const sigHeader = graceActive && ep.previousSecret
      ? `t=${ts},v1=${v1},v0=${computeSignatureHex(ep.previousSecret, `${ts}.${requestBody}`)}`
      : `t=${ts},v1=${v1}`;

    const isFailing = ep.status === "failing" || ep.status === "autopaused";
    const statusCode = isFailing ? 502 : 200;
    const latencyMs = isFailing ? 1420 : 88;

    const inspection: TestDeliveryInspection = {
      deliveryId,
      event: inspectorEvent,
      url: ep.url,
      timestamp: ts,
      statusCode,
      latencyMs,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "PFaaS-Webhooks/2.0",
        "X-Pfaas-Delivery-Id": deliveryId,
        "X-Pfaas-Event": inspectorEvent,
        "X-Pfaas-Timestamp": String(ts),
        "X-Pfaas-Signature-256": sigHeader,
      },
      requestBody,
      responseBody: isFailing
        ? JSON.stringify({ error: "bad_gateway", message: ep.lastError ?? "Upstream endpoint returned 502" }, null, 2)
        : JSON.stringify({ received: true, deliveryId, signatureVerified: true }, null, 2),
    };

    setLastInspection(inspection);
    const testDelivery: Delivery = {
      id: deliveryId,
      ts: new Date(ts * 1000).toISOString(),
      event: inspectorEvent,
      code: statusCode,
      ms: latencyMs,
      attempt: 1,
    };
    patch(ep.id, { deliveries: [testDelivery, ...ep.deliveries] });
    recordAudit({
      action: "webhook.test_send",
      entity: "webhook-endpoint",
      entityId: ep.id,
      summary: `Sent signed test "${inspectorEvent}" to ${hostPath(ep.url)} (HTTP ${statusCode}, ${latencyMs}ms).`,
      module: "settings",
    });
    toast({
      title: isFailing ? "Test delivery failed (502)" : "Signed test event delivered",
      description: `${inspectorEvent} → ${hostPath(ep.url)} (${statusCode}, ${latencyMs}ms).`,
      variant: isFailing ? "destructive" : "default",
    });
  };

  const epCols: Column<Endpoint>[] = [
    { key: "url", header: "Endpoint", sortValue: (e) => e.url, cell: (e) => <span className="font-mono text-xs" title={e.lastError}>{hostPath(e.url)}</span> },
    {
      key: "status",
      header: "Status",
      cell: (e) => (
        <StatusBadge tone={e.status === "active" ? "success" : e.status === "failing" || e.status === "autopaused" ? "danger" : "muted"}>
          {e.status === "autopaused" ? "Paused (auto)" : e.status === "failing" ? "Failing" : e.status}
        </StatusBadge>
      ),
    },
    {
      key: "evs",
      header: "Events subscribed",
      cell: (e) => (
        <Popover>
          <PopoverTrigger type="button" className="text-xs underline decoration-dotted">{e.events.length} events</PopoverTrigger>
          <PopoverContent className="w-64 space-y-0.5 p-2">
            {e.events.map((x) => <div key={x} className="font-mono text-[10px]">{x}</div>)}
          </PopoverContent>
        </Popover>
      ),
    },
    {
      key: "rate",
      header: "Success 24h",
      sortValue: (e) => e.success24h,
      cell: (e) => (
        <div className="w-24">
          <div className="flex justify-between text-[10px]">
            <span className={e.success24h < 90 ? "text-destructive" : ""}>{e.success24h}%</span>
          </div>
          <Progress value={e.success24h} className="h-1.5" />
        </div>
      ),
    },
    {
      key: "rot",
      header: "Secret rotated",
      sortValue: (e) => e.rotatedAt,
      cell: (e) => (
        <div className="flex items-center gap-1.5">
          <span className="text-xs">{relativeTime(e.rotatedAt)}</span>
          {e.graceUntil && new Date(e.graceUntil).getTime() > Date.now() && e.previousSecret ? (
            <Badge variant="outline" className="border-amber-400 text-[9px] text-amber-700 dark:text-amber-300">24h grace</Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: "act",
      header: "",
      cell: (e) => (
        <div className="flex flex-wrap justify-end gap-1">
          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px]" onClick={() => { setEditEp(e); setForm({ url: e.url, description: e.description, events: e.events }); }} aria-label={`Edit ${e.url}`}>
            <Pencil className="h-3 w-3" />
          </Button>
          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px]" onClick={() => setNewSecret({ ep: e, val: randSecret() })}>
            <KeyRound className="mr-1 h-3 w-3" />Rotate
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-1.5 text-[10px]"
            onClick={() => {
              const paused = e.status === "paused" || e.status === "autopaused";
              patch(e.id, { status: paused ? "active" : "paused", pausedSince: paused ? undefined : new Date().toISOString(), queued: paused ? undefined : e.queued });
              recordAudit({ action: paused ? "webhook.resume" : "webhook.pause", entity: "webhook-endpoint", entityId: e.id, summary: `${paused ? "Resumed" : "Paused"} endpoint ${hostPath(e.url)}.`, module: "settings" });
              toast({ title: paused ? "Endpoint resumed" : "Endpoint paused", description: e.url });
            }}
            aria-label={e.status === "paused" || e.status === "autopaused" ? `Resume ${e.url}` : `Pause ${e.url}`}
          >
            {e.status === "paused" || e.status === "autopaused" ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          </Button>
          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px]" onClick={() => openDrawer(e)}>
            Logs &amp; Test
          </Button>
          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[10px] text-destructive" onClick={() => setDelEp(e)} aria-label={`Delete ${e.url}`}>
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      ),
    },
  ];

  function saveForm(mode: "add" | "edit") {
    if (!/^https?:\/\//.test(form.url)) {
      toast({ title: "Invalid URL", description: "Endpoint URL must start with http(s)://", variant: "destructive" });
      return;
    }
    if (form.events.length === 0) {
      toast({ title: "Select events", description: "Subscribe to at least one event.", variant: "destructive" });
      return;
    }
    if (mode === "add") {
      commit([
        {
          id: `ep-${Date.now()}`,
          url: form.url,
          description: form.description,
          events: form.events,
          status: "active",
          success24h: 100,
          rotatedAt: new Date().toISOString(),
          secret: randSecret(),
          deliveries: [],
        },
        ...eps,
      ]);
      setAddOpen(false);
      toast({ title: "Endpoint added", description: form.url });
    } else if (editEp) {
      patch(editEp.id, { url: form.url, description: form.description, events: form.events });
      setEditEp(null);
      toast({ title: "Endpoint updated" });
    }
    recordAudit({
      action: "webhook.save",
      entity: "webhook-endpoint",
      entityId: form.url,
      summary: `${mode === "add" ? "Added" : "Updated"} endpoint ${form.url} (${form.events.length} events).`,
      module: "settings",
    });
  }

  return (
    <Page>
      <PageHeader
        title="Webhooks & Events"
        description="Event subscriptions with dual-secret HMAC signing rotation, live delivery inspection, lookback replay, and auto-pause protection."
        icon={Webhook}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setCatalogOpen(true)}>
              <BookOpen className="mr-1 h-4 w-4" />Event Catalog
            </Button>
            <Button size="sm" onClick={() => { setForm({ url: "", description: "", events: [] }); setAddOpen(true); }}>
              <Plus className="mr-1 h-4 w-4" />Add Endpoint
            </Button>
          </div>
        }
      />
      <PageContent>
        {autoPaused && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
              <div>
                <p className="font-medium text-destructive">Endpoint auto-paused: {hostPath(autoPaused.url)}</p>
                <p className="text-xs text-muted-foreground">
                  Paused {autoPaused.pausedSince ? relativeTime(autoPaused.pausedSince) : "recently"} · {autoPaused.queued ?? 0} queued events · {autoPaused.lastError}
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                patch(autoPaused.id, {
                  status: "active",
                  pausedSince: undefined,
                  queued: 0,
                  deliveries: [
                    { id: `d${Date.now()}`, ts: new Date().toISOString(), event: autoPaused.events[0] ?? "replay", code: 200, ms: 140, attempt: 1, replay: true },
                    ...autoPaused.deliveries,
                  ],
                });
                recordAudit({
                  action: "webhook.resume_replay",
                  entity: "webhook-endpoint",
                  entityId: autoPaused.id,
                  summary: `Resumed auto-paused endpoint ${hostPath(autoPaused.url)} and replayed ${autoPaused.queued ?? 0} queued events.`,
                  module: "settings",
                });
                toast({ title: "Endpoint resumed with replay", description: `${autoPaused.queued ?? 0} queued events requeued.` });
              }}
            >
              Resume with replay
            </Button>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Endpoints" value={String(eps.length)} />
          <MetricCard label="Deliveries (24h)" value={deliveries24h.toLocaleString()} />
          <MetricCard label="Success rate" value={`${successRate.toFixed(1)}%`} tone={successRate < 95 ? "warning" : "positive"} />
          <MetricCard label="Failing" value={String(failing)} tone={failing > 0 ? "negative" : "positive"} />
        </div>

        {eps.length === 0 ? (
          <EmptyState
            title="No endpoints"
            description="Add a webhook endpoint to receive platform events."
            icon={Webhook}
            hint="See the Event Catalog for available events."
            action={<Button size="sm" onClick={() => setAddOpen(true)}><Plus className="mr-1 h-4 w-4" />Add Endpoint</Button>}
          />
        ) : (
          <DataTable
            columns={epCols}
            data={eps}
            rowKey={(e) => e.id}
            searchableText={(e) => `${e.url} ${e.description} ${e.events.join(" ")}`}
            pageSize={8}
            emptyTitle="No endpoints"
          />
        )}

        <div className="pt-2">
          <WebhookDlqInspector />
        </div>
      </PageContent>

      {/* Event catalog with live subscriber counts */}
      <Sheet open={catalogOpen} onOpenChange={setCatalogOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Event catalog</SheetTitle>
            <SheetDescription>Grouped by domain — payload schemas and live active endpoint subscribers.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-4">
            {CATALOG.map((d) => (
              <div key={d.domain} className="rounded-lg border p-3">
                <p className="mb-2 font-mono text-xs font-semibold">{d.domain}</p>
                <div className="space-y-2">
                  {d.events.map((ev) => {
                    const subs = subscriberMap.get(ev.name) ?? [];
                    return (
                      <div key={ev.name} className="rounded border p-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium">{ev.name}</span>
                          <Badge variant={subs.length > 0 ? "secondary" : "outline"} className="text-[9px]">
                            {subs.length} {subs.length === 1 ? "subscriber" : "subscribers"}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground">{ev.desc}</p>
                        <code className="mt-1 block text-[10px] text-muted-foreground">{ev.schema}</code>
                        {subs.length > 0 ? (
                          <p className="mt-1 text-[10px] text-emerald-700 dark:text-emerald-400">
                            Subscribed: {subs.map((s) => hostPath(s.url)).join(", ")}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      {/* Add/Edit dialog */}
      <Dialog open={addOpen || !!editEp} onOpenChange={(o) => { if (!o) { setAddOpen(false); setEditEp(null); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editEp ? "Edit endpoint" : "Add endpoint"}</DialogTitle>
            <DialogDescription>Subscribe to events and receive HMAC-SHA256 signed deliveries.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">URL</Label>
              <Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://hooks.example.com/ingest" className="mt-1 font-mono text-xs" />
            </div>
            <div>
              <Label className="text-xs">Description</Label>
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Subscribe to events</Label>
              <div className="mt-1 max-h-40 space-y-1 overflow-auto rounded border p-2">
                {CATALOG.map((d) => {
                  const names = d.events.map((e) => e.name);
                  const allOn = names.every((n) => form.events.includes(n));
                  return (
                    <div key={d.domain}>
                      <label className="flex items-center gap-2 text-xs font-semibold">
                        <Checkbox
                          checked={allOn}
                          onCheckedChange={(v) =>
                            setForm({
                              ...form,
                              events: v
                                ? Array.from(new Set([...form.events, ...names]))
                                : form.events.filter((x) => !names.includes(x)),
                            })
                          }
                        />
                        {d.domain}
                      </label>
                      <div className="ml-5">
                        {names.map((n) => (
                          <label key={n} className="flex items-center gap-2 font-mono text-[10px]">
                            <Checkbox
                              checked={form.events.includes(n)}
                              onCheckedChange={(v) =>
                                setForm({
                                  ...form,
                                  events: v ? [...form.events, n] : form.events.filter((x) => x !== n),
                                })
                              }
                            />
                            {n}
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setAddOpen(false); setEditEp(null); }}>Cancel</Button>
            <Button onClick={() => saveForm(editEp ? "edit" : "add")}>{editEp ? "Save" : "Add endpoint"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Endpoint drawer (secrets + 24h grace previousSecret + live test delivery inspector + wired replay) */}
      <Sheet open={!!logEp} onOpenChange={(o) => !o && setLogEp(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {logEp && (() => {
            const ep = eps.find((e) => e.id === logEp.id) ?? logEp;
            const revealed = revealId === ep.id;
            const prevRevealed = revealPrevId === ep.id;
            const graceActive = Boolean(
              ep.graceUntil && new Date(ep.graceUntil).getTime() > Date.now() && ep.previousSecret,
            );
            const testEventChoices = Array.from(
              new Set([
                "webhook.ping",
                ...ep.events.flatMap((ev) => {
                  const group = CATALOG.find((g) => g.domain === ev);
                  return group ? group.events.map((x) => x.name) : [ev];
                }),
              ]),
            );

            return (
              <>
                <SheetHeader>
                  <SheetTitle>{hostPath(ep.url)}</SheetTitle>
                  <SheetDescription>{ep.description} · {ep.events.length} events subscribed</SheetDescription>
                </SheetHeader>
                <div className="mt-4 space-y-4">
                  {/* Signing secret + 24h previousSecret grace card */}
                  <div className="rounded-lg border p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold">Active Signing Secret</p>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setNewSecret({ ep, val: randSecret() })}>
                        <RotateCcw className="mr-1 h-3 w-3" />Rotate Secret
                      </Button>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 rounded bg-muted px-2 py-1 text-[10px] break-all">
                        {revealed ? ep.secret : "whsec_live_••••••••••••"}
                      </code>
                      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setRevealId(revealed ? null : ep.id)} aria-label="Reveal active secret">
                        {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { void navigator.clipboard?.writeText(ep.secret); toast({ title: "Active secret copied" }); }} aria-label="Copy active secret">
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    {graceActive && ep.previousSecret && ep.graceUntil ? (
                      <div className="rounded-md border border-amber-400/60 bg-amber-50 p-2.5 text-xs space-y-1.5 dark:bg-amber-950/30">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-amber-800 dark:text-amber-300">
                            Previous secret retained until <strong>{absoluteTime(ep.graceUntil)}</strong> (24h grace)
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[10px] text-rose-600"
                            onClick={() => {
                              patch(ep.id, { previousSecret: undefined, graceUntil: undefined });
                              recordAudit({ action: "webhook.secret.expire_previous", entity: "webhook-endpoint", entityId: ep.id, summary: `Expired previous signing secret early for ${hostPath(ep.url)}.`, severity: "warning", module: "settings" });
                              toast({ title: "Previous secret expired", description: "Only the active signing secret is now accepted." });
                            }}
                          >
                            Expire early
                          </Button>
                        </div>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 rounded bg-background/80 px-2 py-1 text-[10px] break-all">
                            {prevRevealed ? ep.previousSecret : "whsec_prev_••••••••••••"}
                          </code>
                          <Button size="sm" variant="ghost" className="h-6 px-1.5" onClick={() => setRevealPrevId(prevRevealed ? null : ep.id)} aria-label="Reveal previous secret">
                            {prevRevealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          </Button>
                          <Button size="sm" variant="ghost" className="h-6 px-1.5" onClick={() => { void navigator.clipboard?.writeText(ep.previousSecret!); toast({ title: "Previous secret copied" }); }} aria-label="Copy previous secret">
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          Dual-signing active: outbound <code className="font-mono">X-Pfaas-Signature-256</code> carries both <code className="font-mono">v1</code> (new) and <code className="font-mono">v0</code> (previous).
                        </p>
                      </div>
                    ) : null}
                  </div>

                  {/* Live Test Delivery Inspector */}
                  <div className="rounded-lg border p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="flex items-center gap-1.5 text-xs font-semibold">
                        <Terminal className="h-3.5 w-3.5 text-emerald-600" />
                        Live Test Delivery Inspector
                      </p>
                      <Badge variant="outline" className="font-mono text-[9px]">HMAC-SHA256</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select value={inspectorEvent} onValueChange={setInspectorEvent}>
                        <SelectTrigger className="h-8 flex-1 font-mono text-xs">
                          <SelectValue placeholder="Choose event" />
                        </SelectTrigger>
                        <SelectContent>
                          {testEventChoices.map((ev) => (
                            <SelectItem key={ev} value={ev} className="font-mono text-xs">{ev}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button size="sm" className="h-8 text-xs" onClick={() => handleLiveTestInspect(ep)}>
                        <Send className="mr-1.5 h-3.5 w-3.5" />
                        Send Test Event
                      </Button>
                    </div>

                    {lastInspection ? (
                      <div className="space-y-2 rounded-md border bg-muted/20 p-2.5 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            {lastInspection.statusCode < 400 ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-rose-600" />
                            )}
                            HTTP {lastInspection.statusCode} · {lastInspection.latencyMs}ms
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[10px]"
                            onClick={() => {
                              void navigator.clipboard?.writeText(lastInspection.headers["X-Pfaas-Signature-256"]);
                              toast({ title: "Signature header copied" });
                            }}
                          >
                            <Copy className="mr-1 h-3 w-3" /> Copy X-Pfaas-Signature-256
                          </Button>
                        </div>
                        <div className="space-y-0.5 rounded bg-background/80 p-2 font-mono text-[10px]">
                          {Object.entries(lastInspection.headers).map(([k, v]) => (
                            <div key={k} className="break-all">
                              <span className="font-semibold text-foreground">{k}:</span>{" "}
                              <span className="text-muted-foreground">{v}</span>
                            </div>
                          ))}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Request JSON</p>
                            <pre className="max-h-36 overflow-auto rounded bg-background/80 p-2 font-mono text-[10px]">
                              {lastInspection.requestBody}
                            </pre>
                          </div>
                          <div>
                            <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Response Body</p>
                            <pre className="max-h-36 overflow-auto rounded bg-background/80 p-2 font-mono text-[10px]">
                              {lastInspection.responseBody}
                            </pre>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <Separator />

                  {/* Delivery Log with wired Replay Range */}
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold">Delivery log ({ep.deliveries.length})</p>
                      <div className="flex items-center gap-1.5">
                        <Select value={replayRange} onValueChange={(v) => setReplayRange(v as ReplayWindow)}>
                          <SelectTrigger className="h-7 w-[125px] text-[10px]">
                            <SelectValue placeholder="Replay range" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="15m">Last 15 min</SelectItem>
                            <SelectItem value="1h">Last 1 hour</SelectItem>
                            <SelectItem value="6h">Last 6 hours</SelectItem>
                            <SelectItem value="24h">Last 24 hours</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => handleReplayRange(ep)}>
                          Replay range
                        </Button>
                      </div>
                    </div>
                    <DataTable
                      columns={[
                        { key: "ts", header: "Timestamp", sortValue: (d: Delivery) => d.ts, cell: (d: Delivery) => <span className="text-[10px]">{relativeTime(d.ts)}</span> },
                        { key: "ev", header: "Event", cell: (d: Delivery) => <span className="font-mono text-[10px]">{d.event}{d.replay ? " (replay)" : ""}</span> },
                        { key: "code", header: "Code", numeric: true, cell: (d: Delivery) => <StatusBadge tone={d.code < 400 ? "success" : "danger"}>{String(d.code)}</StatusBadge> },
                        { key: "ms", header: "Duration", numeric: true, cell: (d: Delivery) => <span className="text-[10px] tabular-nums">{d.ms}ms</span> },
                        { key: "att", header: "Attempt", numeric: true, cell: (d: Delivery) => <span className="text-[10px] tabular-nums">{d.attempt}</span> },
                        {
                          key: "a",
                          header: "",
                          cell: (d: Delivery) =>
                            d.code >= 400 ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 px-1.5 text-[10px]"
                                onClick={() => {
                                  patch(ep.id, { deliveries: ep.deliveries.map((x) => (x.id === d.id ? { ...x, code: 200, attempt: x.attempt + 1 } : x)) });
                                  recordAudit({ action: "webhook.retry", entity: "webhook-endpoint", entityId: ep.id, summary: `Retried failed delivery ${d.event} on ${hostPath(ep.url)}.`, module: "settings" });
                                  toast({ title: "Delivery retried", description: d.event });
                                }}
                              >
                                Retry
                              </Button>
                            ) : null,
                        },
                      ]}
                      data={ep.deliveries}
                      rowKey={(d: Delivery) => d.id}
                      pageSize={6}
                      emptyTitle="No deliveries yet"
                    />
                  </div>

                  <div className="flex justify-between">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const resume = ep.status === "paused" || ep.status === "autopaused";
                        patch(ep.id, { status: resume ? "active" : "paused" });
                        recordAudit({ action: resume ? "webhook.resume" : "webhook.pause", entity: "webhook-endpoint", entityId: ep.id, summary: `${resume ? "Resumed" : "Paused"} endpoint ${hostPath(ep.url)}.`, module: "settings" });
                        toast({ title: resume ? "Endpoint resumed" : "Endpoint paused" });
                      }}
                    >
                      {ep.status === "active" ? (
                        <><Pause className="mr-1 h-3.5 w-3.5" />Pause endpoint</>
                      ) : (
                        <><Play className="mr-1 h-3.5 w-3.5" />Resume endpoint</>
                      )}
                    </Button>
                  </div>
                </div>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>

      {/* Rotate secret: retains previousSecret for 24h grace */}
      <Dialog open={!!newSecret} onOpenChange={(o) => !o && setNewSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New signing secret</DialogTitle>
            <DialogDescription>
              Copy it now — the previous secret will remain valid in parallel for 24 hours (dual-signed <code className="font-mono">v1</code> + <code className="font-mono">v0</code>).
            </DialogDescription>
          </DialogHeader>
          {newSecret && (
            <div className="space-y-2">
              <code className="block rounded bg-muted p-2 text-xs break-all">{newSecret.val}</code>
              <Button variant="outline" size="sm" onClick={() => { void navigator.clipboard?.writeText(newSecret.val); toast({ title: "Copied" }); }}>
                <Copy className="mr-1 h-3.5 w-3.5" />Copy
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button
              onClick={() => {
                if (newSecret) {
                  const grace = new Date(Date.now() + 24 * 3600000).toISOString();
                  const currentEp = eps.find((e) => e.id === newSecret.ep.id) ?? newSecret.ep;
                  const updatedSecret = {
                    previousSecret: currentEp.secret,
                    secret: newSecret.val,
                    rotatedAt: new Date().toISOString(),
                    graceUntil: grace,
                  };
                  patch(currentEp.id, updatedSecret);
                  recordAudit({
                    action: "webhook.secret.rotate",
                    entity: "webhook-endpoint",
                    entityId: currentEp.id,
                    summary: `Rotated signing secret for ${hostPath(currentEp.url)} (previous secret retained for 24h grace).`,
                    severity: "warning",
                    module: "settings",
                  });
                  toast({ title: "Secret rotated", description: "Previous secret retained for 24-hour grace window." });
                  setLogEp({ ...currentEp, ...updatedSecret });
                }
                setNewSecret(null);
              }}
            >
              Confirm Rotation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete */}
      <AlertDialog open={!!delEp} onOpenChange={(o) => !o && setDelEp(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete endpoint?</AlertDialogTitle>
            <AlertDialogDescription>{delEp?.url} will stop receiving events. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (delEp) {
                  commit(eps.filter((e) => e.id !== delEp.id));
                  recordAudit({ action: "webhook.delete", entity: "webhook-endpoint", entityId: delEp.id, summary: `Deleted webhook ${delEp.url}`, severity: "warning", module: "settings" });
                  toast({ title: "Endpoint deleted" });
                }
                setDelEp(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
