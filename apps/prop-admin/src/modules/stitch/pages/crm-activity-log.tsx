"use client";

/**
 * Activity Log Timeline — Stitch conversion (view-id: `crm-activity-log`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type EventType = "join" | "email" | "click" | "demo" | "deal" | "note" | "call";
type Timeframe = "24h" | "7d" | "30d" | "custom";

interface ActivityEvent {
  id: string;
  dayGroup: "today" | "yesterday" | "earlier";
  dayLabel: string;
  eventType: EventType;
  actorInitials: string;
  actorBg: string;
  actorName: string;
  actorRole: string;
  deskOwnerFilter: string;
  crmStage: string;
  timeframeBucket: "24h" | "7d" | "30d";
  timestamp: string;
  badgeIcon: string;
  badgeText: string;
  badgeClass: string;
  nodeIcon: string;
  nodeClass: string;
  contactLabel: string;
  contactName: string;
  contactEmail: string;
  contextLabel: string;
  contextTitle: string;
  contextAmount?: string;
  body: string;
  meta: { icon?: string; text: string; highlight?: boolean }[];
  hasRecording?: boolean;
  recordingId?: string;
  recordingDurationSec?: number;
  progressBar?: { label: string; pctLabel: string; pct: number };
  leadScoreBadge?: string;
  ownerAssigned?: string;
  canViewContactSheet?: boolean;
}

const INITIAL_EVENTS: ActivityEvent[] = [
  {
    id: "evt-101",
    dayGroup: "today",
    dayLabel: "Today — May 18, 2025",
    eventType: "deal",
    actorInitials: "MV",
    actorBg: "bg-primary-container text-primary-foreground-container",
    actorName: "Marcus Vance",
    actorRole: "Ops Principal",
    deskOwnerFilter: "Marcus Vance (Ops Principal)",
    crmStage: "Stage 3: Funded / Capital Allocated",
    timeframeBucket: "24h",
    timestamp: "10:14 UTC (18 mins ago)",
    badgeIcon: "military_tech",
    badgeText: "Deal Advanced to Closed-Won",
    badgeClass: "bg-primary text-primary-foreground",
    nodeIcon: "check_circle",
    nodeClass: "bg-primary text-primary-foreground",
    contactLabel: "Target Contact:",
    contactName: "Elena Althaus",
    contactEmail: "elena.a@scalper.ch",
    contextLabel: "Deal Allocation:",
    contextTitle: "100k Standard Challenge — Scalper Surge",
    contextAmount: "$24,500",
    body: "Trader passed Phase 2 verification evaluation in 11 days. Desk allocation approved and MT5 account credentials dispatched with sub-millisecond FIX cross-connect provisioned. Risk team established standard 80/20 institutional profit split rail.",
    meta: [
      { icon: "fingerprint", text: "TX: 0x8df2...c914" },
      { icon: "speed", text: "Execution Latency: 420ms" },
      { icon: "verified_user", text: "Risk Verified", highlight: true },
    ],
  },
  {
    id: "evt-102",
    dayGroup: "today",
    dayLabel: "Today — May 18, 2025",
    eventType: "email",
    actorInitials: "EA",
    actorBg: "bg-surface-container text-on-surface",
    actorName: "Elena Althaus",
    actorRole: "Trader (Institutional Candidate)",
    deskOwnerFilter: "Marcus Vance (Ops Principal)",
    crmStage: "Stage 3: Funded / Capital Allocated",
    timeframeBucket: "24h",
    timestamp: "09:48 UTC (44 mins ago)",
    badgeIcon: "mark_email_read",
    badgeText: "Inbound Email Received",
    badgeClass: "bg-surface-container text-on-surface",
    nodeIcon: "mail",
    nodeClass: "bg-muted-foreground text-on-secondary",
    contactLabel: "Contact:",
    contactName: "Elena Althaus",
    contactEmail: "elena.a@scalper.ch",
    contextLabel: "Context:",
    contextTitle: "100k Standard Challenge — Scalper Surge",
    body: "Confirmed receipt of EUR/CHF risk guidelines and verified Swiss bank settlement details for institutional payout rail. Forwarded copy of professional indemnity certificate.",
    meta: [
      { icon: "attach_file", text: "Attachment: Payout_Routing_CH.pdf (1.4 MB)" },
      { text: "DKIM / SPF Validated", highlight: true },
    ],
  },
  {
    id: "evt-103",
    dayGroup: "today",
    dayLabel: "Today — May 18, 2025",
    eventType: "call",
    actorInitials: "DK",
    actorBg: "bg-tertiary-fixed text-on-tertiary-fixed",
    actorName: "David Kim",
    actorRole: "Desk Lead",
    deskOwnerFilter: "David Kim (Desk Lead)",
    crmStage: "Stage 4: Institutional Scale",
    timeframeBucket: "24h",
    timestamp: "08:15 UTC (2 hrs ago)",
    badgeIcon: "call_received",
    badgeText: "Desk Consultation Call (18m 10s)",
    badgeClass: "bg-tertiary-fixed text-on-tertiary-fixed",
    nodeIcon: "phone",
    nodeClass: "bg-tertiary text-on-tertiary",
    contactLabel: "Contact:",
    contactName: "Tariq Al-Mansoor",
    contactEmail: "tariq@gulfprop.ae",
    contextLabel: "Deal Reference:",
    contextTitle: "500k Institutional Fund Allocation",
    contextAmount: "$58,000",
    body: "Call recorded per SEC Rule 17a-4. Reviewed weekend holding guidelines and custom leverage limits for FX spot pairs. Trader confirmed intent to deploy proprietary Asian session scalper algorithm.",
    meta: [],
    hasRecording: true,
    recordingId: "#CALL-9104-SEC",
    recordingDurationSec: 1090,
  },
  {
    id: "evt-104",
    dayGroup: "yesterday",
    dayLabel: "Yesterday — May 17, 2025",
    eventType: "note",
    actorInitials: "ER",
    actorBg: "bg-secondary-fixed text-on-secondary-fixed",
    actorName: "Elena Rostova",
    actorRole: "Senior Risk Ops",
    deskOwnerFilter: "Elena Rostova (Risk Ops)",
    crmStage: "Stage 2: Verification Review",
    timeframeBucket: "7d",
    timestamp: "Yesterday, 17:30 UTC",
    badgeIcon: "verified_user",
    badgeText: "Compliance & Risk Note",
    badgeClass: "bg-surface-container-high text-on-surface-variant",
    nodeIcon: "note_alt",
    nodeClass: "bg-secondary-container text-on-secondary-container",
    contactLabel: "Contact:",
    contactName: "Julian Moreau",
    contactEmail: "j.moreau@genevatrading.fr",
    contextLabel: "Deal Target:",
    contextTitle: "VIP Scaling Add-On Tier",
    contextAmount: "$18,000",
    body: "KYC Tier 2 documentation re-verified via SumSub automated bridge. Trader is eligible for scaling up to $1.2M gross allocation upon completing current 45-day rolling consistency threshold.",
    meta: [
      { icon: "security", text: "Sanction Screen: Pass (No PEP matches)" },
      { text: "Audit Ref: #SEC-KYC-77402" },
    ],
  },
  {
    id: "evt-105",
    dayGroup: "yesterday",
    dayLabel: "Yesterday — May 17, 2025",
    eventType: "demo",
    actorInitials: "SYS",
    actorBg: "bg-primary-fixed text-primary-foreground-fixed",
    actorName: "TerraDesk Telemetry Engine",
    actorRole: "Automated Evaluation Monitor",
    deskOwnerFilter: "Automated Engine",
    crmStage: "Stage 1: Challenge Evaluation",
    timeframeBucket: "7d",
    timestamp: "Yesterday, 15:20 UTC",
    badgeIcon: "military_tech",
    badgeText: "Phase 1 Verification Cleared",
    badgeClass: "bg-primary-fixed text-primary-foreground-fixed",
    nodeIcon: "done_all",
    nodeClass: "bg-primary-container text-primary-foreground-container",
    contactLabel: "Trader:",
    contactName: "Sophia Lindqvist",
    contactEmail: "sophia@nordicscalp.se",
    contextLabel: "Evaluation:",
    contextTitle: "200k Evaluation Phase 1",
    body: "Passed profit target of $16,000 with 3.2% max trailing drawdown (rule limit 8%). Zero weekend or news trading violations detected across 62 round-turn lots traded. Phase 2 credentials auto-queued for dispatch.",
    meta: [],
    progressBar: {
      label: "Target: $16,000 / $16,000 (+8.0%)",
      pctLabel: "100.0% Complete",
      pct: 100,
    },
  },
  {
    id: "evt-106",
    dayGroup: "yesterday",
    dayLabel: "Yesterday — May 17, 2025",
    eventType: "join",
    actorInitials: "WB",
    actorBg: "bg-secondary-fixed text-on-secondary-fixed",
    actorName: "Meta Ads Lead Webhook",
    actorRole: "Acquisition Ingest",
    deskOwnerFilter: "Marcus Vance (Ops Principal)",
    crmStage: "Stage 0: Lead Ingested",
    timeframeBucket: "7d",
    timestamp: "Yesterday, 11:05 UTC",
    badgeIcon: "bolt",
    badgeText: "Lead Ingested from Campaign",
    badgeClass: "bg-tertiary-container text-on-tertiary-container",
    nodeIcon: "person_add",
    nodeClass: "bg-tertiary-container text-on-tertiary-container",
    contactLabel: "New Contact:",
    contactName: "Marco Bellini",
    contactEmail: "m.bellini@milanquant.it",
    contextLabel: "Campaign Source:",
    contextTitle: "Scalper Surge 100k Summer Promo",
    body: "Form submitted via 'Scalper Surge 100k Summer Promo'. Lead score calculated at 88/100 HOT based on stated 4+ years FX experience and average account size of >$50k. Automatically routed to Marcus Vance for introductory onboarding call.",
    meta: [],
    leadScoreBadge: "SCORE: 88 HOT",
    ownerAssigned: "Marcus Vance",
    canViewContactSheet: true,
  },
];

const EXTRA_EVENT_TEMPLATES: Omit<ActivityEvent, "id">[] = [
  {
    dayGroup: "earlier",
    dayLabel: "Earlier This Week — May 15–16, 2025",
    eventType: "click",
    actorInitials: "SYS",
    actorBg: "bg-primary-fixed text-primary-foreground-fixed",
    actorName: "Attribution Telemetry Collector",
    actorRole: "ClickHouse Funnel Event",
    deskOwnerFilter: "Automated Engine",
    crmStage: "Stage 0: Lead Ingested",
    timeframeBucket: "7d",
    timestamp: "May 16, 19:42 UTC",
    badgeIcon: "ads_click",
    badgeText: "Checkout Funnel Click & Coupon",
    badgeClass: "bg-surface-container text-on-surface",
    nodeIcon: "ads_click",
    nodeClass: "bg-primary-container text-primary-foreground-container",
    contactLabel: "Contact:",
    contactName: "Lukas Weber",
    contactEmail: "lukas@quantdesk.de",
    contextLabel: "Landing URL:",
    contextTitle: "250k Institutional Prime Checkout (PROMO: QUANT20)",
    contextAmount: "$1,499",
    body: "Trader clicked direct institutional pricing comparison CTA and applied verified affiliate voucher QUANT20. Session persisted across EU-Central edge node.",
    meta: [
      { icon: "speed", text: "Edge RTT: 21ms" },
      { icon: "verified_user", text: "Bot Score: 99/100 Human", highlight: true },
    ],
  },
  {
    dayGroup: "earlier",
    dayLabel: "Earlier This Week — May 15–16, 2025",
    eventType: "email",
    actorInitials: "DK",
    actorBg: "bg-tertiary-fixed text-on-tertiary-fixed",
    actorName: "David Kim",
    actorRole: "Desk Lead",
    deskOwnerFilter: "David Kim (Desk Lead)",
    crmStage: "Stage 2: Verification Review",
    timeframeBucket: "7d",
    timestamp: "May 16, 14:18 UTC",
    badgeIcon: "send",
    badgeText: "Outbound Desk Follow-up Sent",
    badgeClass: "bg-secondary-fixed text-on-secondary-fixed",
    nodeIcon: "mail",
    nodeClass: "bg-muted-foreground text-on-secondary",
    contactLabel: "Recipient:",
    contactName: "Tariq Al-Mansoor",
    contactEmail: "tariq@gulfprop.ae",
    contextLabel: "Thread:",
    contextTitle: "500k Institutional Fund Allocation — FIX Bridge Specs",
    body: "Dispatched FIX 4.4 connectivity endpoint details and weekend rollover spread schedule. Requested secondary corporate signatory confirmation.",
    meta: [
      { icon: "mark_email_read", text: "Opened 3 times · Frankfurt & Dubai" },
      { text: "TLS 1.3 Verified", highlight: true },
    ],
  },
  {
    dayGroup: "earlier",
    dayLabel: "Earlier This Week — May 15–16, 2025",
    eventType: "deal",
    actorInitials: "ER",
    actorBg: "bg-secondary-fixed text-on-secondary-fixed",
    actorName: "Elena Rostova",
    actorRole: "Senior Risk Ops",
    deskOwnerFilter: "Elena Rostova (Risk Ops)",
    crmStage: "Stage 4: Institutional Scale",
    timeframeBucket: "30d",
    timestamp: "May 15, 16:05 UTC",
    badgeIcon: "trending_up",
    badgeText: "Scaling Milestone Approved (+25%)",
    badgeClass: "bg-primary text-primary-foreground",
    nodeIcon: "trending_up",
    nodeClass: "bg-primary text-primary-foreground",
    contactLabel: "Trader:",
    contactName: "Sophia Lindqvist",
    contactEmail: "sophia@nordicscalp.se",
    contextLabel: "Scaling Plan:",
    contextTitle: "200k -> 250k Institutional Allocation Step-Up",
    contextAmount: "+$50,000",
    body: "Completed 3 consecutive profitable payout cycles exceeding +10% cumulative gain without soft or hard breach alerts. Allocation scaled automatically.",
    meta: [
      { icon: "verified_user", text: "Risk Review Sign-off: E. Rostova", highlight: true },
    ],
    canViewContactSheet: true,
  },
  {
    dayGroup: "earlier",
    dayLabel: "Earlier This Week — May 15–16, 2025",
    eventType: "note",
    actorInitials: "MV",
    actorBg: "bg-primary-container text-primary-foreground-container",
    actorName: "Marcus Vance",
    actorRole: "Ops Principal",
    deskOwnerFilter: "Marcus Vance (Ops Principal)",
    crmStage: "Stage 1: Challenge Evaluation",
    timeframeBucket: "30d",
    timestamp: "May 15, 09:30 UTC",
    badgeIcon: "edit_note",
    badgeText: "VIP Desk Onboarding Note",
    badgeClass: "bg-surface-container-high text-on-surface-variant",
    nodeIcon: "note_alt",
    nodeClass: "bg-secondary-container text-on-secondary-container",
    contactLabel: "Contact:",
    contactName: "Marco Bellini",
    contactEmail: "m.bellini@milanquant.it",
    contextLabel: "Context:",
    contextTitle: "Multi-Account Portfolio Request",
    body: "Trader runs systematic mean-reversion across EUR/USD and USD/CHF. Confirmed max 3 concurrent 100k challenge accounts permitted under firm cap.",
    meta: [{ icon: "security", text: "Copy-Trade Exemption Whitelist Pending" }],
  },
];

const EVENT_TYPE_CHIPS: {
  id: "all" | EventType;
  label: string;
  icon: string;
  baseCount: number;
}[] = [
  { id: "all", label: "All Types", icon: "all_inclusive", baseCount: 1422 },
  { id: "join", label: "Join / Ingestion", icon: "person_add", baseCount: 311 },
  { id: "email", label: "Email", icon: "mail", baseCount: 841 },
  { id: "click", label: "Click / Telemetry", icon: "ads_click", baseCount: 420 },
  { id: "demo", label: "Demo / Verification", icon: "verified", baseCount: 183 },
  { id: "deal", label: "Deal Progression", icon: "trending_up", baseCount: 91 },
  { id: "note", label: "Desk Note", icon: "edit_note", baseCount: 155 },
  { id: "call", label: "Phone Call", icon: "call", baseCount: 163 },
];

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function CrmActivityLogStitchPage() {
  const { navigate } = usePlatform();
  const [events, setEvents] = React.useState<ActivityEvent[]>(INITIAL_EVENTS);
  const [selectedType, setSelectedType] = React.useState<"all" | EventType>("all");
  const [deskOwner, setDeskOwner] = React.useState("All Desk Owners");
  const [crmStage, setCrmStage] = React.useState("All CRM Stages");
  const [timeframe, setTimeframe] = React.useState<Timeframe>("7d");
  const [customFrom, setCustomFrom] = React.useState("2025-05-01");
  const [customTo, setCustomTo] = React.useState("2025-05-18");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [liveIngest, setLiveIngest] = React.useState(true);
  const [playingCallId, setPlayingCallId] = React.useState<string | null>(null);
  const [playbackSec, setPlaybackSec] = React.useState(0);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [inspectedEvent, setInspectedEvent] = React.useState<ActivityEvent | null>(null);

  useEscapeKey(Boolean(inspectedEvent), () => setInspectedEvent(null));

  React.useEffect(() => {
    if (!playingCallId) return;
    const timer = window.setInterval(() => {
      setPlaybackSec((prev) => (prev >= 1090 ? 0 : prev + 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playingCallId]);

  const filteredEvents = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (selectedType !== "all" && ev.eventType !== selectedType) return false;
      if (deskOwner !== "All Desk Owners" && ev.deskOwnerFilter !== deskOwner) return false;
      if (crmStage !== "All CRM Stages" && ev.crmStage !== crmStage) return false;
      if (timeframe === "24h" && ev.timeframeBucket !== "24h") return false;
      if (timeframe === "7d" && ev.timeframeBucket === "30d") return false;
      if (q) {
        const hay = `${ev.actorName} ${ev.contactName} ${ev.contactEmail} ${ev.contextTitle} ${ev.badgeText} ${ev.body}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, selectedType, deskOwner, crmStage, timeframe, searchQuery]);

  const groupedEvents = React.useMemo(() => {
    const order: ("today" | "yesterday" | "earlier")[] = ["today", "yesterday", "earlier"];
    return order
      .map((group) => {
        const items = filteredEvents.filter((ev) => ev.dayGroup === group);
        return items.length > 0
          ? { group, label: items[0].dayLabel, items }
          : null;
      })
      .filter((x): x is { group: "today" | "yesterday" | "earlier"; label: string; items: ActivityEvent[] } => Boolean(x));
  }, [filteredEvents]);

  const totalCatalogCount = 1428 + (events.length - INITIAL_EVENTS.length);

  const handleResetFilters = () => {
    setSelectedType("all");
    setDeskOwner("All Desk Owners");
    setCrmStage("All CRM Stages");
    setTimeframe("7d");
    setSearchQuery("");
    toast({
      title: "Filters Reset",
      description: "Restored default 7-day cross-contact activity timeline.",
    });
  };

  const handleApplyFilters = () => {
    recordAudit({
      action: "crm.activity_log.filter",
      entity: "CrmActivityLog",
      summary: `Applied activity log filters: type=${selectedType}, owner=${deskOwner}, stage=${crmStage}, window=${timeframe}`,
    });
    toast({
      title: "Timeline Filtered",
      description: `Showing ${filteredEvents.length} matching activity event${filteredEvents.length === 1 ? "" : "s"}.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredEvents.map((e) => ({
        id: e.id,
        timestamp: e.timestamp,
        type: e.eventType,
        actor: e.actorName,
        contact: `${e.contactName} (${e.contactEmail})`,
        stage: e.crmStage,
        headline: e.badgeText,
        context: e.contextTitle,
      })),
      [
        { key: "id", label: "Event ID" },
        { key: "timestamp", label: "Timestamp" },
        { key: "type", label: "Type" },
        { key: "actor", label: "Actor" },
        { key: "contact", label: "Contact" },
        { key: "stage", label: "CRM Stage" },
        { key: "headline", label: "Headline" },
        { key: "context", label: "Context" },
      ],
      "crm-activity-log"
    );
    recordAudit({
      action: "crm.activity_log.export",
      entity: "CrmActivityLog",
      summary: `Exported ${filteredEvents.length} CRM activity events to CSV.`,
    });
    toast({
      title: "Activity Feed Exported",
      description: `Downloaded ${filteredEvents.length} filtered events to CSV.`,
    });
  };

  const handleLoadMore = () => {
    setLoadingMore(true);
    const batchIdx = Math.floor((events.length - INITIAL_EVENTS.length) / EXTRA_EVENT_TEMPLATES.length) + 1;
    const nextBatch: ActivityEvent[] = EXTRA_EVENT_TEMPLATES.map((tpl, idx) => ({
      ...tpl,
      id: `evt-hist-${batchIdx}-${idx}-${Date.now()}`,
      timestamp: batchIdx === 1 ? tpl.timestamp : `May ${Math.max(1, 15 - batchIdx)}, 12:${10 + idx} UTC`,
    }));
    window.setTimeout(() => {
      setEvents((prev) => [...prev, ...nextBatch]);
      setLoadingMore(false);
      recordAudit({
        action: "crm.activity_log.load_more",
        entity: "CrmActivityLog",
        summary: `Loaded ${nextBatch.length} historical CRM activity events from archive.`,
      });
      toast({
        title: "Archive Batch Loaded",
        description: `Appended ${nextBatch.length} historical ClickHouse events to the timeline.`,
      });
    }, 150);
  };

  const handleToggleCall = (ev: ActivityEvent) => {
    if (playingCallId === ev.id) {
      setPlayingCallId(null);
      toast({
        title: "Call Playback Paused",
        description: `Paused ${ev.recordingId ?? ev.id} at ${formatDuration(playbackSec)}.`,
      });
    } else {
      setPlayingCallId(ev.id);
      setPlaybackSec(0);
      recordAudit({
        action: "crm.activity_log.play_recording",
        entity: "CallRecording",
        entityId: ev.recordingId ?? ev.id,
        summary: `Played SEC 17a-4 call recording ${ev.recordingId ?? ev.id} for ${ev.contactName}.`,
      });
    }
  };

  const handleOpenContactSheet = (contactName: string) => {
    recordAudit({
      action: "crm.contact.navigate",
      entity: "CrmContact",
      summary: `Navigated to CRM Contact Sheet for ${contactName} from Activity Log.`,
    });
    navigate("crm-contacts");
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 py-8 flex flex-col gap-8 max-w-[1600px] mx-auto w-full">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-label uppercase tracking-widest text-muted-foreground font-semibold">
              <button
                type="button"
                onClick={() => navigate("overview")}
                className="hover:text-on-surface transition-colors cursor-pointer"
              >
                Operations &amp; Traders
              </button>
              <span className="text-muted-foreground/60 font-normal">/</span>
              <button
                type="button"
                onClick={() => navigate("crm")}
                className="hover:text-on-surface transition-colors cursor-pointer"
              >
                CRM
              </button>
              <span className="text-muted-foreground/60 font-normal">/</span>
              <span className="text-primary font-bold">Activity Log</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setLiveIngest((prev) => {
                    const next = !prev;
                    toast({
                      title: next ? "Live Stream Resumed" : "Live Stream Paused",
                      description: next
                        ? "ClickHouse ingestion stream is active."
                        : "Real-time append paused for inspection.",
                    });
                    return next;
                  });
                }}
                className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-high/80 text-[11px] font-label font-bold text-on-surface-variant shadow-sm hover:bg-surface-container-high transition-colors"
              >
                <span className="relative flex h-2 w-2">
                  {liveIngest && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${liveIngest ? "bg-primary" : "bg-outline"}`}
                  ></span>
                </span>
                <span>EVENT INGESTION: {liveIngest ? "Stream Active" : "Paused"}</span>
                <span className="text-muted-foreground font-mono">· 18ms</span>
              </button>
              <div className="hidden sm:flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface-container-low text-[11px] font-mono text-muted-foreground">
                <PortalIcon name="lock" className="text-[14px] text-tertiary" />
                <span>ClickHouse Event Lake v3.2 · WORM 17a-4 Compliant</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 pb-2">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-surface-container flex items-center justify-center text-primary shadow-sm mt-1">
                <PortalIcon name="file_download_done" className="text-2xl" />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-3">
                  <h1 className="font-headline text-3xl md:text-4xl font-normal tracking-tight text-on-surface">
                    Activity Log Timeline
                  </h1>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-primary-fixed text-primary-foreground-fixed">
                    {liveIngest ? "Live Stream" : "Frozen Snapshot"}
                  </span>
                </div>
                <p className="font-body text-muted-foreground text-sm md:text-base mt-1.5 max-w-3xl leading-relaxed">
                  Aggregated, real-time cross-contact event feed recording trader communications, deal progressions, stage transitions, and inbound lifecycle telemetry.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 self-stretch lg:self-auto justify-end">
              <button
                className="group flex items-center gap-2 px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label font-bold text-xs uppercase tracking-wider transition-all duration-150 shadow-sm active:scale-95"
                type="button"
                onClick={handleExportCsv}
              >
                <PortalIcon name="download" className="text-[18px] text-primary group-hover:-translate-y-0.5 transition-transform" />
                <span>Export Feed CSV</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between">
              <div className="flex items-center justify-between mb-4">
                <span className="text-[11px] font-label uppercase font-bold tracking-widest text-muted-foreground">Total Events (7D)</span>
                <span className="w-8 h-8 rounded-xl bg-primary-fixed/40 text-primary-foreground-fixed-variant flex items-center justify-center">
                  <PortalIcon name="query_stats" className="text-[18px]" />
                </span>
              </div>
              <div>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-headline text-3xl font-medium text-on-surface tracking-tight">
                    {totalCatalogCount.toLocaleString()}
                  </span>
                  <span className="text-xs font-bold text-primary flex items-center">
                    <PortalIcon name="arrow_upward" className="text-[14px]" />
                    18.4%
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">All ingested touchpoints</p>
              </div>
              <div className="mt-4 pt-3 flex items-end gap-1.5 h-6">
                <span className="w-full bg-surface-container-high rounded-t-sm h-3"></span>
                <span className="w-full bg-surface-container-high rounded-t-sm h-4"></span>
                <span className="w-full bg-surface-container-high rounded-t-sm h-3.5"></span>
                <span className="w-full bg-surface-container-high rounded-t-sm h-5"></span>
                <span className="w-full bg-surface-container-high rounded-t-sm h-4"></span>
                <span className="w-full bg-primary/70 rounded-t-sm h-5.5"></span>
                <span className="w-full bg-primary rounded-t-sm h-6"></span>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
              <div className="flex items-center justify-between mb-4">
                <span className="text-[11px] font-label uppercase font-bold tracking-widest text-muted-foreground">Emails &amp; Messages</span>
                <span className="w-8 h-8 rounded-xl bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center">
                  <PortalIcon name="mail" className="text-[18px]" />
                </span>
              </div>
              <div>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-headline text-3xl font-medium text-on-surface tracking-tight">
                    {841 + events.filter((e) => e.eventType === "email").length}
                  </span>
                  <span className="text-[11px] font-mono text-muted-foreground">59% out / 41% in</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Automated &amp; 1:1 communications</p>
              </div>
              <div className="mt-4 pt-3 flex items-center gap-1.5">
                <div className="h-2 flex-1 rounded-full bg-surface-container-high overflow-hidden flex">
                  <div className="bg-primary h-full rounded-s-full" style={{ width: "59%" }}></div>
                  <div className="bg-tertiary-container h-full rounded-e-full" style={{ width: "41%" }}></div>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
              <div className="flex items-center justify-between mb-4">
                <span className="text-[11px] font-label uppercase font-bold tracking-widest text-muted-foreground">Desk &amp; Phone Calls</span>
                <span className="w-8 h-8 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center">
                  <PortalIcon name="phone_in_talk" className="text-[18px]" />
                </span>
              </div>
              <div>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-headline text-3xl font-medium text-on-surface tracking-tight">
                    {163 + events.filter((e) => e.eventType === "call").length}
                  </span>
                  <span className="text-[11px] font-mono text-tertiary font-bold">11m 42s avg</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Recorded compliance calls</p>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary"></span> 100% SEC 17a-4 Audio
                </span>
                <span className="font-mono text-on-surface-variant font-semibold">32.4 hrs total</span>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
              <div className="flex items-center justify-between mb-4">
                <span className="text-[11px] font-label uppercase font-bold tracking-widest text-muted-foreground">Stage &amp; Pipeline Moves</span>
                <span className="w-8 h-8 rounded-xl bg-primary-fixed/60 text-primary-foreground-fixed-variant flex items-center justify-center">
                  <PortalIcon name="swap_horiz" className="text-[18px]" />
                </span>
              </div>
              <div>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-headline text-3xl font-medium text-on-surface tracking-tight">
                    {91 + events.filter((e) => e.eventType === "deal").length}
                  </span>
                  <span className="text-xs font-bold text-primary">+34 Funded</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Kanban state updates</p>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Conversion Velocity:</span>
                <span className="font-mono text-primary font-bold">4.2d avg to Funded</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-label uppercase tracking-widest text-muted-foreground font-bold">Filter By Ingest Event Type</span>
              <div className="flex flex-wrap items-center gap-2 pt-1" id="filter-chip-group">
                {EVENT_TYPE_CHIPS.map((chip) => {
                  const active = selectedType === chip.id;
                  const count =
                    chip.id === "all"
                      ? totalCatalogCount
                      : chip.baseCount + events.filter((e) => e.eventType === chip.id).length;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setSelectedType(chip.id)}
                      className={
                        active
                          ? "inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shadow-sm transition-all"
                          : "inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface text-xs font-medium transition-all"
                      }
                    >
                      <PortalIcon name={chip.icon} className={`text-[16px] ${active ? "" : "text-muted-foreground"}`} />
                      <span>{chip.label}</span>
                      <span
                        className={
                          active
                            ? "px-1.5 py-0.5 rounded-full bg-on-primary/20 text-[10px] font-mono"
                            : "px-1.5 py-0.5 rounded-full bg-surface-container-high text-muted-foreground text-[10px] font-mono"
                        }
                      >
                        {count.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 bg-surface-container-low/60 rounded-xl p-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <label className="sr-only" htmlFor="activity-desk-owner">Desk Owner</label>
                  <div className="flex items-center gap-2 px-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface font-medium shadow-sm cursor-pointer">
                    <PortalIcon name="support_agent" className="text-[16px] text-muted-foreground" />
                    <select
                      id="activity-desk-owner"
                      value={deskOwner}
                      onChange={(e) => setDeskOwner(e.target.value)}
                      className="bg-transparent text-xs font-body text-on-surface focus:outline-none cursor-pointer pe-4 appearance-none"
                    >
                      <option>All Desk Owners</option>
                      <option>Marcus Vance (Ops Principal)</option>
                      <option>David Kim (Desk Lead)</option>
                      <option>Elena Rostova (Risk Ops)</option>
                      <option>Automated Engine</option>
                    </select>
                    <PortalIcon name="expand_more" className="text-[16px] text-muted-foreground -ms-3 pointer-events-none" />
                  </div>
                </div>

                <div className="relative">
                  <label className="sr-only" htmlFor="activity-crm-stage">CRM Stage</label>
                  <div className="flex items-center gap-2 px-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface font-medium shadow-sm cursor-pointer">
                    <PortalIcon name="layers" className="text-[16px] text-muted-foreground" />
                    <select
                      id="activity-crm-stage"
                      value={crmStage}
                      onChange={(e) => setCrmStage(e.target.value)}
                      className="bg-transparent text-xs font-body text-on-surface focus:outline-none cursor-pointer pe-4 appearance-none"
                    >
                      <option>All CRM Stages</option>
                      <option>Stage 0: Lead Ingested</option>
                      <option>Stage 1: Challenge Evaluation</option>
                      <option>Stage 2: Verification Review</option>
                      <option>Stage 3: Funded / Capital Allocated</option>
                      <option>Stage 4: Institutional Scale</option>
                    </select>
                    <PortalIcon name="expand_more" className="text-[16px] text-muted-foreground -ms-3 pointer-events-none" />
                  </div>
                </div>

                <div className="flex items-center bg-surface-container-lowest p-1 rounded-xl shadow-sm text-xs font-medium text-muted-foreground">
                  {(
                    [
                      { id: "24h", label: "24 Hours" },
                      { id: "7d", label: "7 Days" },
                      { id: "30d", label: "30 Days" },
                    ] as const
                  ).map((tf) => (
                    <button
                      key={tf.id}
                      type="button"
                      onClick={() => setTimeframe(tf.id)}
                      className={
                        timeframe === tf.id
                          ? "px-3 py-1 rounded-lg bg-surface-container font-semibold text-primary"
                          : "px-3 py-1 rounded-lg hover:text-on-surface transition-colors"
                      }
                    >
                      {tf.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setTimeframe("custom")}
                    className={`px-3 py-1 rounded-lg flex items-center gap-1 transition-colors ${
                      timeframe === "custom"
                        ? "bg-surface-container font-semibold text-primary"
                        : "hover:text-on-surface"
                    }`}
                  >
                    <span>Custom</span>
                    <PortalIcon name="calendar_today" className="text-[14px]" />
                  </button>
                </div>

                {timeframe === "custom" && (
                  <div className="flex items-center gap-2 bg-surface-container-lowest px-3 py-1.5 rounded-xl text-xs shadow-sm">
                    <input
                      type="date"
                      value={customFrom}
                      onChange={(e) => setCustomFrom(e.target.value)}
                      className="bg-transparent text-on-surface font-mono text-[11px] focus:outline-none"
                    />
                    <span className="text-muted-foreground">to</span>
                    <input
                      type="date"
                      value={customTo}
                      onChange={(e) => setCustomTo(e.target.value)}
                      className="bg-transparent text-on-surface font-mono text-[11px] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  className="text-xs font-semibold text-muted-foreground hover:text-on-surface px-2 py-1.5 transition-colors"
                  type="button"
                  onClick={handleResetFilters}
                >
                  Reset Filters
                </button>
                <button
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground font-label text-xs font-bold uppercase tracking-wider shadow-sm hover:bg-surface-tint transition-all active:scale-95"
                  type="button"
                  onClick={handleApplyFilters}
                >
                  <PortalIcon name="check" className="text-[16px]" />
                  <span>Apply Filters</span>
                </button>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl shadow-sm flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-surface-container-low/40 flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="relative w-full md:w-96">
                <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-[18px] text-muted-foreground" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-9 ps-9 pe-4 rounded-xl bg-surface-container-lowest text-xs font-body text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-sm transition-all"
                  placeholder="Search activity, contacts, deals, or keywords..."
                  type="text"
                />
              </div>
              <div className="flex items-center gap-5 w-full md:w-auto justify-between md:justify-end">
                <div className="flex items-center gap-2 text-xs font-medium text-on-surface">
                  <span className="relative flex h-2 w-2">
                    {liveIngest && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                    )}
                    <span className={`relative inline-flex rounded-full h-2 w-2 ${liveIngest ? "bg-primary" : "bg-outline"}`}></span>
                  </span>
                  <span className="font-label font-bold text-xs uppercase tracking-wider text-primary">
                    Live Ingest: {liveIngest ? "ON" : "PAUSED"}
                  </span>
                </div>
                <div className="h-4 w-px bg-border/60 hidden md:block"></div>
                <span className="text-xs text-muted-foreground font-mono">
                  Displaying <strong className="text-on-surface font-semibold">{filteredEvents.length}</strong> of{" "}
                  {totalCatalogCount.toLocaleString()} events
                </span>
              </div>
            </div>

            <div className="p-6 md:p-8 flex flex-col gap-6">
              {groupedEvents.length === 0 ? (
                <div className="py-16 text-center flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-surface-container flex items-center justify-center text-muted-foreground">
                    <PortalIcon name="filter_alt_off" className="text-2xl" />
                  </div>
                  <p className="text-sm font-semibold text-on-surface">No events match the active filters</p>
                  <p className="text-xs text-muted-foreground max-w-md">
                    Clear your search keyword or reset desk owner and stage filters to view all ingested timeline activity.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="mt-1 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
                  >
                    Reset All Filters
                  </button>
                </div>
              ) : (
                groupedEvents.map((grp, grpIdx) => (
                  <React.Fragment key={grp.group}>
                    <div className={`flex items-center gap-4 my-2 ${grpIdx > 0 ? "pt-4" : ""}`}>
                      <div className="px-3 py-1 rounded-full bg-surface-container text-[11px] font-label font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5 shadow-sm">
                        <PortalIcon
                          name={grp.group === "today" ? "today" : "history"}
                          className={`text-[14px] ${grp.group === "today" ? "text-primary" : ""}`}
                        />
                        <span>{grp.label}</span>
                      </div>
                      <div className="h-px flex-1 bg-surface-container-high"></div>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {grp.items.length} Ingested Event{grp.items.length === 1 ? "" : "s"}
                      </span>
                    </div>

                    <div className="relative ps-6 md:ps-8 flex flex-col gap-8 before:absolute before:start-3 md:before:start-4 before:top-3 before:bottom-3 before:w-0.5 before:bg-surface-container-high">
                      {grp.items.map((ev) => {
                        const isPlaying = playingCallId === ev.id;
                        return (
                          <div key={ev.id} className="relative flex flex-col gap-3 group">
                            <div
                              className={`absolute -start-6 md:-start-8 top-1 w-6 h-6 rounded-full flex items-center justify-center shadow-md ring-4 ring-surface-container-lowest ${ev.nodeClass}`}
                            >
                              <PortalIcon name={ev.nodeIcon} className="text-[13px]" />
                            </div>

                            <div className="bg-surface-container-low rounded-2xl p-5 hover:bg-surface-container transition-all shadow-sm">
                              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-3">
                                <div className="flex items-center gap-3">
                                  <div
                                    className={`w-8 h-8 rounded-full font-headline font-bold text-xs flex items-center justify-center shadow-sm ${ev.actorBg}`}
                                  >
                                    {ev.actorInitials}
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-bold text-on-surface">{ev.actorName}</span>
                                      <span className="text-[11px] text-muted-foreground font-medium">{ev.actorRole}</span>
                                    </div>
                                    <span className="text-[10px] text-muted-foreground font-mono">{ev.timestamp}</span>
                                  </div>
                                </div>
                                <span
                                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide shadow-sm ${ev.badgeClass}`}
                                >
                                  <PortalIcon name={ev.badgeIcon} className="text-[13px]" />
                                  <span>{ev.badgeText}</span>
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-xs mb-3 p-2.5 rounded-xl bg-surface-container-lowest">
                                <span className="text-muted-foreground font-medium">{ev.contactLabel}</span>
                                <button
                                  type="button"
                                  onClick={() => setInspectedEvent(ev)}
                                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline text-start"
                                >
                                  <PortalIcon name="account_circle" className="text-[14px]" />
                                  <span>{ev.contactName}</span>
                                  <span className="text-muted-foreground font-mono text-[10px] font-normal">({ev.contactEmail})</span>
                                </button>
                                <span className="text-muted-foreground/60 font-light mx-1">|</span>
                                <span className="text-muted-foreground font-medium">{ev.contextLabel}</span>
                                <button
                                  type="button"
                                  onClick={() => setInspectedEvent(ev)}
                                  className="inline-flex items-center gap-1.5 font-semibold text-on-surface hover:text-primary transition-colors text-start"
                                >
                                  {ev.contextAmount && <PortalIcon name="monetization_on" className="text-[14px] text-tertiary" />}
                                  <span>{ev.contextTitle}</span>
                                  {ev.contextAmount && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-secondary-fixed text-on-secondary-fixed text-[10px] font-mono font-bold">
                                      {ev.contextAmount}
                                    </span>
                                  )}
                                </button>
                              </div>

                              <p className="text-xs md:text-sm text-on-surface-variant leading-relaxed">{ev.body}</p>

                              {ev.hasRecording && (
                                <div className="mt-4 p-3 rounded-xl bg-surface-container-lowest flex items-center justify-between gap-4">
                                  <div className="flex items-center gap-3">
                                    <button
                                      className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-sm hover:scale-105 transition-transform"
                                      type="button"
                                      onClick={() => handleToggleCall(ev)}
                                      aria-label={isPlaying ? "Pause recording" : "Play recording"}
                                    >
                                      <PortalIcon name={isPlaying ? "pause" : "play_arrow"} className="text-[18px]" />
                                    </button>
                                    <div className="flex flex-col">
                                      <span className="text-xs font-semibold text-on-surface">
                                        Call Recording {ev.recordingId}
                                      </span>
                                      <span className="text-[10px] text-muted-foreground font-mono">
                                        {isPlaying ? formatDuration(playbackSec) : "00:00"} /{" "}
                                        {formatDuration(ev.recordingDurationSec ?? 1090)} · 320kbps Opus Voice
                                      </span>
                                    </div>
                                  </div>
                                  <div className="hidden sm:flex items-center gap-1 h-5 px-3">
                                    {[2, 3, 5, 4, 5, 3, 2, 4, 5, 3, 2].map((h, i) => (
                                      <span
                                        key={i}
                                        className={`w-1 rounded-full transition-all ${
                                          isPlaying ? "bg-primary animate-pulse" : "bg-primary/40"
                                        }`}
                                        style={{ height: `${h * 4}px` }}
                                      ></span>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {ev.progressBar && (
                                <div className="mt-3.5 pt-3 flex flex-col gap-1.5">
                                  <div className="flex justify-between text-[11px] font-mono text-muted-foreground">
                                    <span>{ev.progressBar.label}</span>
                                    <span className="text-primary font-bold">{ev.progressBar.pctLabel}</span>
                                  </div>
                                  <div className="h-2 w-full rounded-full bg-surface-container-high overflow-hidden">
                                    <div
                                      className="bg-primary h-full rounded-full"
                                      style={{ width: `${ev.progressBar.pct}%` }}
                                    ></div>
                                  </div>
                                </div>
                              )}

                              {ev.leadScoreBadge && (
                                <div className="mt-3.5 pt-3 flex items-center justify-between text-[11px]">
                                  <div className="flex items-center gap-2">
                                    <span className="px-2 py-0.5 rounded-md bg-primary-fixed text-primary-foreground-fixed font-bold font-mono text-[10px]">
                                      {ev.leadScoreBadge}
                                    </span>
                                    <span className="text-muted-foreground">Owner Assigned: {ev.ownerAssigned}</span>
                                  </div>
                                  {ev.canViewContactSheet && (
                                    <button
                                      className="text-primary hover:underline font-bold text-xs flex items-center gap-1"
                                      type="button"
                                      onClick={() => handleOpenContactSheet(ev.contactName)}
                                    >
                                      <span>View Contact Sheet</span>
                                      <PortalIcon name="arrow_forward" className="text-[14px]" />
                                    </button>
                                  )}
                                </div>
                              )}

                              {ev.meta.length > 0 && (
                                <div className="mt-3.5 pt-3 flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground font-mono">
                                  {ev.meta.map((m, idx) => (
                                    <span
                                      key={idx}
                                      className={`flex items-center gap-1 ${
                                        m.highlight ? "text-primary font-semibold" : ""
                                      }`}
                                    >
                                      {m.icon && <PortalIcon name={m.icon} className="text-[12px]" />}
                                      {m.text}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </React.Fragment>
                ))
              )}
            </div>

            <div className="px-8 py-6 bg-surface-container-low/50 flex flex-col items-center gap-4">
              <span className="text-xs text-muted-foreground font-medium">
                Showing <strong className="text-on-surface">{filteredEvents.length}</strong> of{" "}
                <strong className="text-on-surface">{totalCatalogCount.toLocaleString()}</strong> events across{" "}
                <strong className="text-on-surface">4 active desk operators</strong>
              </span>
              <button
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label font-bold text-xs uppercase tracking-wider transition-all duration-150 shadow-sm active:scale-95 disabled:opacity-60"
                type="button"
                disabled={loadingMore}
                onClick={handleLoadMore}
              >
                <PortalIcon name="sync" className={`text-[18px] text-primary ${loadingMore ? "animate-spin" : ""}`} />
                <span>{loadingMore ? "Loading Historical Archive..." : "Load More Activities (+25)"}</span>
              </button>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-mono mt-1 text-center">
                <PortalIcon name="verified" className="text-[14px] text-tertiary" />
                <span>Immutable append-only WORM stream · Cryptographic checksum: 0x9f4b...38e1 · SEC Rule 17a-4 compliant</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {inspectedEvent && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-inverse-surface/35 backdrop-blur-xs"
          onClick={() => setInspectedEvent(null)}
        >
          <div
            className="h-full w-full max-w-lg bg-surface-container-lowest shadow-2xl border-s border-border/20 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-border/15 flex items-start justify-between gap-4">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-primary font-bold">
                  WORM Event Record · {inspectedEvent.id}
                </span>
                <h2 className="font-headline text-xl font-bold text-on-surface mt-1">
                  {inspectedEvent.contactName}
                </h2>
                <p className="text-xs font-mono text-muted-foreground">{inspectedEvent.contactEmail}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedEvent(null)}
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="p-6 flex-1 overflow-y-auto space-y-5 text-xs">
              <div className="p-4 rounded-xl bg-surface-container-low space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground uppercase font-bold tracking-wider text-[10px]">Event Classification</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${inspectedEvent.badgeClass}`}>
                    {inspectedEvent.badgeText}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">CRM Stage</span>
                  <span className="font-semibold text-on-surface">{inspectedEvent.crmStage}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Actor / Operator</span>
                  <span className="font-semibold text-on-surface">{inspectedEvent.actorName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Ingested At</span>
                  <span className="font-mono text-on-surface">{inspectedEvent.timestamp}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Deal / Context</span>
                <p className="font-semibold text-on-surface text-sm">{inspectedEvent.contextTitle}</p>
                <p className="text-on-surface-variant leading-relaxed">{inspectedEvent.body}</p>
              </div>
            </div>

            <div className="p-6 border-t border-border/15 flex items-center justify-between gap-3 bg-surface-container-low/50">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery(inspectedEvent.contactName);
                  setInspectedEvent(null);
                  toast({
                    title: "Timeline Scoped to Contact",
                    description: `Filtered feed to events matching ${inspectedEvent.contactName}.`,
                  });
                }}
                className="px-4 py-2 rounded-xl bg-surface-container text-on-surface font-bold text-xs hover:bg-surface-container-high"
              >
                Filter Feed by Contact
              </button>
              <button
                type="button"
                onClick={() => {
                  const name = inspectedEvent.contactName;
                  setInspectedEvent(null);
                  handleOpenContactSheet(name);
                }}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs hover:opacity-90 flex items-center gap-1.5"
              >
                <span>Open CRM Contacts</span>
                <PortalIcon name="arrow_forward" className="text-[15px]" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
