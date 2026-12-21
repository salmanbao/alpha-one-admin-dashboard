"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

interface SnoozedAlert {
  id: string;
  module: string;
  severity: string;
  accent: string;
  icon: string;
  title: string;
  summary: string;
  snoozedAgo: string;
  resurfacesIn: string;
  expiryTime: string;
  remaining: string;
  operator: string;
  daysOld: number;
}

interface ArchivedRecord {
  id: string;
  module: string;
  severity: string;
  title: string;
  summary: string;
  archivedAt: string;
  originEvent: string;
  payloadSize: string;
}

const INITIAL_SNOOZED: SnoozedAlert[] = [
  {
    id: "#EVT-2025-94182-DD",
    module: "Risk & Surveillance",
    severity: "Critical Breach",
    accent: "bg-error",
    icon: "alarm",
    title: "Max Daily Drawdown Breach: Account #MT5-882049 (Elena Althaus)",
    summary: "Trader exceeded 5.0% daily margin loss baseline (-$5,820.00 / -5.82%) on XAUUSD. Kill-switch engaged, positions flattened. Snoozed by Marcus Vance pending trader interview call.",
    snoozedAgo: "3h 15m ago (11:23 UTC)",
    resurfacesIn: "45 mins (15:30 UTC today)",
    expiryTime: "Today at 15:30 UTC",
    remaining: "45m remaining",
    operator: "Marcus Vance",
    daysOld: 1,
  },
  {
    id: "#EVT-2025-94017-MR",
    module: "Market Rates",
    severity: "Triggered Alert",
    accent: "bg-primary",
    icon: "trending_up",
    title: "Price Threshold Resistance: XAUUSD > $2,420.50",
    summary: "Spot gold broke upper resistance corridor ($2,422.10 high). Aggregate tenant exposure currently $4.8M across 14 funded accounts. Snoozed during London/NY market overlap.",
    snoozedAgo: "6h 10m ago (08:28 UTC)",
    resurfacesIn: "17h 50m (02:00 UTC tomorrow)",
    expiryTime: "Tomorrow at 02:00 UTC",
    remaining: "17h 50m remaining",
    operator: "Marcus Vance",
    daysOld: 1,
  },
  {
    id: "#EVT-2025-93881-KYC",
    module: "Compliance / KYC",
    severity: "Compliance Flag",
    accent: "bg-muted-foreground",
    icon: "verified_user",
    title: "Sanction PEP List Fuzzy Match: Account #MT5-884102",
    summary: "Sumsub identity ingestion matched level-2 PEP screening payload (89.2% confidence). Snoozed for 1 week pending enhanced due diligence document submission from legal.",
    snoozedAgo: "Yesterday (14:10 UTC)",
    resurfacesIn: "5 days 18h (May 24, 08:00 UTC)",
    expiryTime: "May 24 at 08:00 UTC",
    remaining: "5d 18h remaining",
    operator: "Sarah Jenkins",
    daysOld: 2,
  },
  {
    id: "#EVT-2025-93720-SEC",
    module: "System & IAM Security",
    severity: "Warning Notice",
    accent: "bg-tertiary",
    icon: "shield",
    title: "New Principal Session Login from Unrecognized ASN (AS13335)",
    summary: "Operator session initiated from Frankfurt, DE. Hardware security key YubiKey #8812 verified. Snoozed for 24h maintenance window.",
    snoozedAgo: "22h ago (16:40 UTC)",
    resurfacesIn: "1h 40m (14:20 UTC today)",
    expiryTime: "Today at 14:20 UTC",
    remaining: "1h 40m remaining",
    operator: "Marcus Vance",
    daysOld: 1,
  },
];

const INITIAL_ARCHIVED: ArchivedRecord[] = [
  {
    id: "#ARC-2025-05-A18",
    module: "Treasury & Ledger",
    severity: "Informational",
    title: "Batch Payout Settlement Completed (#BATCH-2025-05-A)",
    summary: "18 requested withdrawals totaling $142,850.00 cleared via SEPA & Crypto rails. Cryptographic ledger receipts confirmed.",
    archivedAt: "May 16, 2025 — 14:22:08 UTC",
    originEvent: "#EVT-2025-94182-PAY",
    payloadSize: "4.2 KB",
  },
  {
    id: "#ARC-2025-05-B04",
    module: "Risk & Surveillance",
    severity: "Critical Breach",
    title: "Weekend Gap Margin Enforcement Reconciliation (#GAP-9021)",
    summary: "All 6 equity-stop orders reconciled against LMAX FIX drop-copy stream following NY close gap protection run.",
    archivedAt: "May 14, 2025 — 21:05:19 UTC",
    originEvent: "#EVT-2025-93511-RSK",
    payloadSize: "6.8 KB",
  },
];

const EXTEND_OPTIONS = [
  { id: "1h", label: "+1 Hour", tag: "16:30" },
  { id: "4h", label: "+4 Hours", tag: "19:30" },
  { id: "24h", label: "+24h (1 Day)", tag: "Tomorrow" },
  { id: "7d", label: "+1 Week", tag: "May 24" },
];

export function NotificationsArchivedStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);
  const [policyOpen, setPolicyOpen] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<"snoozed" | "archived">("snoozed");

  const [snoozed, setSnoozed] = React.useState<SnoozedAlert[]>(INITIAL_SNOOZED);
  const [archived, setArchived] = React.useState<ArchivedRecord[]>(INITIAL_ARCHIVED);

  const [search, setSearch] = React.useState("");
  const [moduleFilter, setModuleFilter] = React.useState("All Modules");
  const [severityFilter, setSeverityFilter] = React.useState("All Severities");
  const [windowFilter, setWindowFilter] = React.useState("Past 7 Days");

  const [editingId, setEditingId] = React.useState<string>(INITIAL_SNOOZED[0].id);
  const [extendChoice, setExtendChoice] = React.useState("4h");
  const [customDateTime, setCustomDateTime] = React.useState("");
  const [showCustomPicker, setShowCustomPicker] = React.useState(false);
  const [handoffNote, setHandoffNote] = React.useState("");

  const [purgeTarget, setPurgeTarget] = React.useState<ArchivedRecord>(INITIAL_ARCHIVED[0]);
  const [purgeAck, setPurgeAck] = React.useState(false);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(policyOpen, () => setPolicyOpen(false));

  const editingItem = snoozed.find((s) => s.id === editingId) ?? snoozed[0] ?? INITIAL_SNOOZED[0];

  const filteredSnoozed = snoozed.filter((item) => {
    const q = search.trim().toLowerCase();
    const matchQ = !q || item.id.toLowerCase().includes(q) || item.title.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q);
    const matchMod = moduleFilter === "All Modules" || item.module.includes(moduleFilter);
    const matchSev = severityFilter === "All Severities" || item.severity === severityFilter;
    const matchWin = windowFilter !== "Past 24 Hours" || item.daysOld <= 1;
    return matchQ && matchMod && matchSev && matchWin;
  });

  const filteredArchived = archived.filter((item) => {
    const q = search.trim().toLowerCase();
    const matchQ = !q || item.id.toLowerCase().includes(q) || item.title.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q);
    const matchMod = moduleFilter === "All Modules" || item.module.includes(moduleFilter);
    const matchSev = severityFilter === "All Severities" || item.severity === severityFilter;
    return matchQ && matchMod && matchSev;
  });

  const handleExportCsv = () => {
    const rows = [
      ...filteredSnoozed.map((s) => ({
        id: s.id,
        bucket: "Snoozed",
        module: s.module,
        severity: s.severity,
        title: s.title,
        statusTime: s.expiryTime,
      })),
      ...filteredArchived.map((a) => ({
        id: a.id,
        bucket: "Archived",
        module: a.module,
        severity: a.severity,
        title: a.title,
        statusTime: a.archivedAt,
      })),
    ];
    exportToCsv(
      rows,
      [
        { key: "id", header: "Event ID" },
        { key: "bucket", header: "Repository Bucket" },
        { key: "module", header: "Module" },
        { key: "severity", header: "Severity" },
        { key: "title", header: "Title" },
        { key: "statusTime", header: "Timestamp / Expiry" },
      ],
      "archived-snoozed-notifications",
    );
    toast({ title: "CSV Archive exported", description: `${rows.length} notification records downloaded.` });
  };

  const handleRestoreSnoozed = (item: SnoozedAlert) => {
    setSnoozed((prev) => prev.filter((s) => s.id !== item.id));
    recordAudit({
      action: "Restored snoozed alert",
      entity: "notification",
      entityId: item.id,
      summary: `Restored "${item.title}" to active triage queue`,
    });
    toast({ title: "Restored to active queue", description: `${item.id} moved back to Global Notifications.` });
  };

  const handleDeleteSnoozed = (item: SnoozedAlert) => {
    setSnoozed((prev) => prev.filter((s) => s.id !== item.id));
    setArchived((prev) => [
      {
        id: `#ARC-${item.id.replace(/[^0-9]/g, "").slice(-5) || "9901"}`,
        module: item.module,
        severity: item.severity,
        title: item.title,
        summary: item.summary,
        archivedAt: "Just now (UTC)",
        originEvent: item.id,
        payloadSize: "3.9 KB",
      },
      ...prev,
    ]);
    recordAudit({
      action: "Moved snoozed alert to WORM archive",
      entity: "notification",
      entityId: item.id,
      summary: `Retired ${item.id} into Tier-2 WORM archive buffer`,
    });
    toast({ title: "Moved to WORM archive", description: `${item.id} transitioned to 30-day retention buffer.` });
  };

  const handleRestoreArchived = (item: ArchivedRecord) => {
    setArchived((prev) => prev.filter((a) => a.id !== item.id));
    recordAudit({
      action: "Restored archived notification",
      entity: "notification",
      entityId: item.id,
      summary: `Unarchived ${item.title} back to active notification center`,
    });
    toast({ title: "Notification restored", description: `${item.id} returned to active triage.` });
  };

  const handleSaveSchedule = () => {
    if (!editingItem) return;
    const opt = EXTEND_OPTIONS.find((o) => o.id === extendChoice) ?? EXTEND_OPTIONS[1];
    const nextExpiry = showCustomPicker && customDateTime ? customDateTime : `Extended ${opt.label} (${opt.tag})`;
    setSnoozed((prev) =>
      prev.map((s) =>
        s.id === editingItem.id
          ? {
              ...s,
              expiryTime: nextExpiry,
              resurfacesIn: nextExpiry,
              remaining: `${opt.label} updated`,
              summary: handoffNote.trim() ? `${s.summary} · Note: ${handoffNote.trim()}` : s.summary,
            }
          : s,
      ),
    );
    recordAudit({
      action: "Updated snooze schedule",
      entity: "notification",
      entityId: editingItem.id,
      summary: `Snooze extended (${nextExpiry})${handoffNote.trim() ? `: ${handoffNote.trim()}` : ""}`,
    });
    toast({ title: "Snooze schedule updated", description: `${editingItem.id} set to ${nextExpiry}.` });
    setHandoffNote("");
    setShowCustomPicker(false);
  };

  const handleConfirmPurge = () => {
    if (!purgeAck) return;
    setArchived((prev) => prev.filter((a) => a.id !== purgeTarget.id));
    setSo0(false);
    setPurgeAck(false);
    recordAudit({
      action: "Permanently purged archived notification",
      entity: "notification_archive",
      entityId: purgeTarget.id,
      summary: `Executed SEC 17a-4 shred on ${purgeTarget.id} (origin ${purgeTarget.originEvent})`,
    });
    toast({ title: "Record permanently purged", description: `${purgeTarget.id} shredded from Tier-2 buffer.` });
  };

  return (
    <>
      <div className="flex flex-col w-full pb-16 space-y-7">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pt-4">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide">
            <button type="button" onClick={() => navigate("overview")} className="text-on-surface-variant/70 hover:text-on-surface transition-colors">Platform Governance</button>
            <PortalIcon name="chevron_right" className="text-xs text-outline/60" />
            <button type="button" onClick={() => navigate("notifications")} className="text-on-surface-variant/70 hover:text-on-surface transition-colors">Communications &amp; Alerts</button>
            <PortalIcon name="chevron_right" className="text-xs text-outline/60" />
            <span className="text-primary font-bold">Archived &amp; Snoozed</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface-variant shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
              <span className="text-muted-foreground font-sans font-bold">OPERATOR:</span>
              <span className="font-semibold text-on-surface">M. Vance (L5)</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface-variant shadow-sm">
              <PortalIcon name="router" className="text-[13px] text-primary" />
              <span className="text-muted-foreground font-sans font-bold">GATEWAY:</span>
              <span className="text-on-surface">LD4-BUS-01</span>
              <span className="text-primary font-bold">(0.8ms)</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-high text-on-secondary-container shadow-sm">
              <PortalIcon name="lock_clock" className="text-[13px] text-tertiary" />
              <span className="text-muted-foreground font-sans font-bold">RETENTION:</span>
              <span className="font-bold text-on-surface">30D WORM BUFFER</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-secondary-container text-on-secondary-container font-sans font-bold text-[10px] tracking-wider uppercase shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
              AUTO-PURGE: ACTIVE
            </div>
          </div>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-6 p-6 rounded-2xl bg-surface-container-low shadow-[0_4px_20px_rgba(46,50,48,0.04)]">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary shadow-sm"><PortalIcon name="snooze" className="text-2xl" /></div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-2xl font-headline font-bold text-on-surface tracking-tight">Archived &amp; Snoozed Notifications</h1>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-secondary-container text-on-secondary-container">
                    {snoozed.length + archived.length} Items Inactive
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant font-medium mt-0.5">View ID: <code className="font-mono text-primary text-[11px]">notifications-archived</code></p>
              </div>
            </div>
            <p className="text-sm text-on-surface-variant leading-relaxed pt-1">
              Institutional audit and lifecycle repository for temporarily snoozed alerts and retired platform notifications. Restore dormant telemetry to active triage or execute permanent cryptographic purge in accordance with SEC 17a-4 preservation mandate.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0 xl:self-center">
            <button
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container-lowest text-on-surface hover:bg-surface-container text-xs font-semibold transition-all shadow-sm"
              type="button"
              onClick={() => navigate("notifications")}
            >
              <PortalIcon name="arrow_back" className="text-[16px] text-primary" />
              <span>Back to Active Notifications</span>
            </button>
            <button
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high text-xs font-semibold transition-colors shadow-sm"
              type="button"
              onClick={handleExportCsv}
            >
              <PortalIcon name="download" className="text-[16px] text-muted-foreground" />
              <span>Export CSV Archive</span>
            </button>
            <button
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high text-xs font-medium transition-colors shadow-sm"
              type="button"
              onClick={() => setPolicyOpen(true)}
            >
              <PortalIcon name="tune" className="text-[16px]" />
              <span>Snooze &amp; Retention Policy</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between relative overflow-hidden group">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Active Snoozed</span>
              <span className="w-7 h-7 rounded-lg bg-tertiary-fixed/40 flex items-center justify-center text-on-tertiary-fixed-variant"><PortalIcon name="alarm" className="text-[16px]" /></span>
            </div>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-3xl font-headline font-bold text-on-surface tabular-nums">{snoozed.length}</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant">
                <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-ping"></span>
                Expiring &lt;24h
              </span>
            </div>
            <div className="mt-2 text-xs text-on-surface-variant font-medium">Wake scheduler synchronized</div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between relative overflow-hidden group">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Avg Snooze Remaining</span>
              <span className="w-7 h-7 rounded-lg bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant"><PortalIcon name="hourglass_top" className="text-[16px]" /></span>
            </div>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-3xl font-headline font-bold text-on-surface tabular-nums">18h 42m</span>
              <span className="text-[11px] font-mono text-primary font-bold px-2 py-0.5 rounded-md bg-on-primary-container/40">STABLE</span>
            </div>
            <div className="mt-2 text-xs text-on-surface-variant font-medium">Median dormancy across 4 modules</div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between relative overflow-hidden group">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Archived (30d)</span>
              <span className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-muted-foreground"><PortalIcon name="inventory_2" className="text-[16px]" /></span>
            </div>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-3xl font-headline font-bold text-on-surface tabular-nums">{archived.length + 140}</span>
              <span className="text-[11px] font-medium text-muted-foreground px-2 py-0.5 rounded-md bg-secondary-container">Tier-2 Warm</span>
            </div>
            <div className="mt-2 text-xs text-on-surface-variant font-medium">Retained in compliant audit buffer</div>
          </div>
          <div className="p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col justify-between relative overflow-hidden group">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Auto-Purged (30d)</span>
              <span className="w-7 h-7 rounded-lg bg-surface-container flex items-center justify-center text-muted-foreground"><PortalIcon name="delete_sweep" className="text-[16px]" /></span>
            </div>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="text-3xl font-headline font-bold text-on-surface tabular-nums">38</span>
              <span className="text-[11px] font-mono text-on-surface-variant px-2 py-0.5 rounded-md bg-surface-container">Zero Leak</span>
            </div>
            <div className="mt-2 text-xs text-on-surface-variant font-medium">Permanently purged per SEC 17a-4</div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-1.5 rounded-2xl bg-surface-container-low shadow-inner">
          <div className="inline-flex rounded-xl p-1 bg-surface-container">
            <button
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs transition-all ${
                activeTab === "snoozed"
                  ? "bg-surface-container-lowest text-on-surface font-bold shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface font-semibold"
              }`}
              id="tab-snoozed"
              type="button"
              onClick={() => setActiveTab("snoozed")}
            >
              <PortalIcon name="snooze" className="text-[16px] text-tertiary" />
              <span>Snoozed Alerts</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-fixed">{snoozed.length}</span>
            </button>
            <button
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs transition-all ${
                activeTab === "archived"
                  ? "bg-surface-container-lowest text-on-surface font-bold shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface font-semibold"
              }`}
              id="tab-archived"
              type="button"
              onClick={() => setActiveTab("archived")}
            >
              <PortalIcon name="inventory_2" className="text-[16px]" />
              <span>Archived Notifications</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-container-high text-on-surface-variant">{archived.length}</span>
            </button>
          </div>
          <div className="flex items-center gap-3 px-4 py-1.5 text-xs text-on-surface-variant">
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2 h-2 rounded-full bg-tertiary"></span>
              Next scheduled wake: <strong className="text-on-surface font-mono">15:30 UTC</strong> (45m)
            </span>
            <span className="text-muted-foreground/60">·</span>
            <span className="font-mono text-[11px]">Buffer Hash: #6d9f..e41a</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.04)] flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex-1 flex flex-col md:flex-row items-center gap-2.5">
            <div className="relative w-full md:w-96 flex items-center">
              <PortalIcon name="search" className="absolute start-3 text-[18px] text-on-surface-variant" />
              <input
                className="w-full bg-surface-container-low ps-9 pe-3 py-2 rounded-xl text-xs text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:bg-surface-container transition-all"
                placeholder="Search snoozed or archived by trader, symbol, alert ID, or note..."
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="relative w-full md:w-auto">
              <select
                className="w-full appearance-none bg-surface-container-low px-3.5 py-2 pe-8 rounded-xl text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
              >
                <option value="All Modules">Module: All Modules</option>
                <option value="Risk & Surveillance">Risk &amp; Surveillance</option>
                <option value="Market Rates">Market Rates</option>
                <option value="Compliance / KYC">Compliance / KYC</option>
                <option value="Treasury & Ledger">Treasury &amp; Ledger</option>
                <option value="System & IAM Security">System &amp; IAM Security</option>
              </select>
              <PortalIcon name="arrow_drop_down" className="absolute end-2.5 top-2.5 text-[16px] text-on-surface-variant pointer-events-none" />
            </div>
            <div className="relative w-full md:w-auto">
              <select
                className="w-full appearance-none bg-surface-container-low px-3.5 py-2 pe-8 rounded-xl text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
              >
                <option value="All Severities">Severity: All Severities</option>
                <option value="Critical Breach">Critical Breach</option>
                <option value="Triggered Alert">Triggered Alert</option>
                <option value="Compliance Flag">Compliance Flag</option>
                <option value="Warning Notice">Warning Notice</option>
                <option value="Informational">Informational</option>
              </select>
              <PortalIcon name="arrow_drop_down" className="absolute end-2.5 top-2.5 text-[16px] text-on-surface-variant pointer-events-none" />
            </div>
            <div className="relative w-full md:w-auto">
              <select
                className="w-full appearance-none bg-surface-container-low px-3.5 py-2 pe-8 rounded-xl text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
                value={windowFilter}
                onChange={(e) => setWindowFilter(e.target.value)}
              >
                <option value="Past 7 Days">Snoozed Within: Past 7 Days</option>
                <option value="Past 24 Hours">Past 24 Hours</option>
                <option value="Full 30-Day Retention">Full 30-Day Retention</option>
              </select>
              <PortalIcon name="calendar_month" className="absolute end-2.5 top-2.5 text-[16px] text-on-surface-variant pointer-events-none" />
            </div>
          </div>
          <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0 pt-2 lg:pt-0">
            <span className="text-xs font-semibold text-on-surface-variant">
              Showing{" "}
              <span className="font-mono text-on-surface font-bold">
                {activeTab === "snoozed" ? `${filteredSnoozed.length} of ${snoozed.length}` : `${filteredArchived.length} of ${archived.length}`}
              </span>{" "}
              {activeTab} items
            </span>
            <button
              className="text-xs font-bold text-muted-foreground hover:text-on-surface hover:underline px-2 py-1"
              type="button"
              onClick={() => {
                setSearch("");
                setModuleFilter("All Modules");
                setSeverityFilter("All Severities");
                setWindowFilter("Past 7 Days");
              }}
            >
              Clear Filters
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8 space-y-4">
            {activeTab === "snoozed" && (
              <>
                <div className="flex items-center justify-between px-2 text-xs font-semibold text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="schedule" className="text-[16px] text-primary" />
                    <span>DORMANT EVENT QUEUE (WAKE SCHEDULER ACTIVE)</span>
                  </div>
                  <span className="text-[11px] text-on-surface-variant">Showing active items ranked by wake proximity</span>
                </div>
                {filteredSnoozed.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-surface-container-low text-center text-xs text-muted-foreground">
                    No snoozed alerts match the active filter criteria.
                  </div>
                ) : (
                  filteredSnoozed.map((item) => (
                    <div
                      key={item.id}
                      className={`p-5 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.05)] transition-all hover:shadow-md flex flex-col md:flex-row gap-4 relative overflow-hidden group ${
                        editingItem?.id === item.id ? "ring-2 ring-primary/40" : ""
                      }`}
                    >
                      <div className={`absolute start-0 top-0 bottom-0 w-1.5 ${item.accent}`}></div>
                      <div className="shrink-0 flex items-start">
                        <div className="w-11 h-11 rounded-xl bg-tertiary-fixed/30 text-on-tertiary-fixed-variant flex items-center justify-center shadow-sm">
                          <PortalIcon name={item.icon} className="text-2xl" />
                        </div>
                      </div>
                      <div className="flex-1 space-y-2.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">{item.module}</span>
                          <span className="px-2 py-0.5 rounded-md bg-error-container text-destructive-foreground-container text-[11px] font-bold uppercase tracking-wider">{item.severity}</span>
                          <span className="ms-auto font-mono text-[11px] text-on-surface-variant">ID: {item.id}</span>
                        </div>
                        <h2 className="text-base font-headline font-bold text-on-surface tracking-tight group-hover:text-primary transition-colors">{item.title}</h2>
                        <p className="text-xs text-on-surface leading-relaxed bg-surface-container-low/70 p-3 rounded-xl font-normal">{item.summary}</p>
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                          <div className="flex items-center gap-1 text-on-surface-variant font-medium">
                            <PortalIcon name="history" className="text-[14px]" />
                            <span>Snoozed: <span className="font-semibold text-on-surface">{item.snoozedAgo}</span></span>
                          </div>
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed-variant font-bold text-xs shadow-sm">
                            <PortalIcon name="hourglass_bottom" className="text-[14px]" />
                            <span>Resurfaces in: {item.resurfacesIn}</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2">
                          <div className="flex items-center gap-2">
                            <button
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container text-primary hover:bg-primary hover:text-primary-foreground text-xs font-bold transition-all shadow-sm"
                              type="button"
                              onClick={() => handleRestoreSnoozed(item)}
                            >
                              <PortalIcon name="check_circle" className="text-[15px]" />
                              <span>Restore Now</span>
                            </button>
                            <button
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface text-xs font-semibold transition-colors shadow-sm"
                              type="button"
                              onClick={() => {
                                setEditingId(item.id);
                                toast({ title: "Loaded into Snooze Editor", description: `${item.id} selected in right-hand panel.` });
                              }}
                            >
                              <PortalIcon name="edit_calendar" className="text-[15px]" />
                              <span>Edit Snooze</span>
                            </button>
                          </div>
                          <button
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-error hover:bg-error-container text-xs font-semibold transition-colors"
                            type="button"
                            onClick={() => handleDeleteSnoozed(item)}
                          >
                            <PortalIcon name="delete_outline" className="text-[15px]" />
                            <span>Archive &amp; Remove</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </>
            )}

            <div className={activeTab === "archived" ? "pt-0" : "pt-4"}>
              <div className="flex items-center gap-2 mb-3 px-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                <PortalIcon name="folder_special" className="text-[16px]" />
                <span>Archived Repository (Cold WORM Storage)</span>
              </div>
              <div className="space-y-4">
                {filteredArchived.map((rec) => (
                  <div key={rec.id} className="p-5 rounded-2xl bg-surface-container-low shadow-[0_4px_20px_rgba(46,50,48,0.03)] flex flex-col md:flex-row gap-4 relative overflow-hidden group">
                    <div className="shrink-0 flex items-start">
                      <div className="w-11 h-11 rounded-xl bg-surface-container-highest text-muted-foreground flex items-center justify-center shadow-sm"><PortalIcon name="archive" className="text-2xl" /></div>
                    </div>
                    <div className="flex-1 space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-surface-container-high text-on-surface-variant text-[11px] font-bold uppercase tracking-wider">{rec.module}</span>
                        <span className="px-2 py-0.5 rounded-md bg-surface-container text-muted-foreground text-[11px] font-mono font-medium">COLD WORM RETENTION</span>
                        <span className="ms-auto font-mono text-[11px] text-on-surface-variant">REC: {rec.id}</span>
                      </div>
                      <h3 className="text-base font-headline font-bold text-on-surface tracking-tight">{rec.title}</h3>
                      <p className="text-xs text-on-surface-variant leading-relaxed font-normal">{rec.summary}</p>
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                        <span className="text-on-surface-variant font-medium flex items-center gap-1">
                          <PortalIcon name="archive" className="text-[14px]" />
                          Archived: <span className="font-semibold text-on-surface">{rec.archivedAt}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-2">
                        <button
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high text-xs font-semibold transition-colors shadow-sm"
                          type="button"
                          onClick={() => handleRestoreArchived(rec)}
                        >
                          <PortalIcon name="unarchive" className="text-[15px]" />
                          <span>Restore to Active</span>
                        </button>
                        <button
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-error-container text-destructive-foreground-container hover:bg-error hover:text-destructive-foreground text-xs font-semibold transition-colors"
                          type="button"
                          onClick={() => {
                            setPurgeTarget(rec);
                            setPurgeAck(false);
                            setSo0(true);
                          }}
                        >
                          <PortalIcon name="lock_reset" className="text-[15px]" />
                          <span>Permanently Purge (WORM)</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="xl:col-span-4 space-y-6">
            <div className="p-6 rounded-2xl bg-surface-container-lowest shadow-[0_4px_20px_rgba(46,50,48,0.06)] space-y-5" id="edit-snooze-sheet">
              <div className="flex items-center justify-between pb-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-tertiary-fixed/40 text-on-tertiary-fixed-variant flex items-center justify-center"><PortalIcon name="update" className="text-[18px]" /></span>
                  <div>
                    <h3 className="text-sm font-headline font-bold text-on-surface">Edit Snooze Duration</h3>
                    <p className="text-[11px] font-mono text-on-surface-variant">Event {editingItem?.id}</p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-error-container text-destructive-foreground-container">{editingItem?.severity.toUpperCase()}</span>
              </div>
              <div className="p-3 rounded-xl bg-surface-container-low space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Current Snooze Expiry</span>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-on-surface font-mono">{editingItem?.expiryTime}</span>
                  <span className="text-xs font-bold text-tertiary font-mono">{editingItem?.remaining}</span>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-on-surface">Extend Dormancy To:</label>
                <div className="grid grid-cols-2 gap-2">
                  {EXTEND_OPTIONS.map((opt) => {
                    const selected = extendChoice === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setExtendChoice(opt.id);
                          setShowCustomPicker(false);
                        }}
                        className={`px-3 py-2 rounded-xl text-xs text-left flex items-center justify-between transition-colors ${
                          selected
                            ? "font-bold bg-primary text-primary-foreground shadow-sm"
                            : "font-semibold bg-surface-container text-on-surface hover:bg-surface-container-high"
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span className={`text-[10px] font-mono ${selected ? "text-primary-foreground-container" : "text-on-surface-variant"}`}>{opt.tag}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  className="w-full mt-1 px-3 py-2 rounded-xl text-xs font-semibold bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors flex items-center justify-center gap-1.5"
                  type="button"
                  onClick={() => setShowCustomPicker((v) => !v)}
                >
                  <PortalIcon name="edit_calendar" className="text-[15px]" />
                  <span>{showCustomPicker ? "Hide Custom Date Input" : "Select Custom Date & Time..."}</span>
                </button>
                {showCustomPicker && (
                  <input
                    type="datetime-local"
                    value={customDateTime}
                    onChange={(e) => setCustomDateTime(e.target.value)}
                    className="w-full bg-surface-container rounded-xl px-3 py-2 text-xs font-mono text-on-surface"
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface flex items-center justify-between">
                  <span>Operator Reason / Hand-off Note</span>
                  <span className="text-[10px] font-normal text-on-surface-variant">Mandatory Audit Trail</span>
                </label>
                <textarea
                  className="w-full bg-surface-container-low p-2.5 rounded-xl text-xs text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:bg-surface-container transition-all"
                  placeholder="E.g., Trader interview scheduled for 18:00 UTC. Kill-switch confirmed active on MT5 Gateway."
                  rows={3}
                  value={handoffNote}
                  onChange={(e) => setHandoffNote(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2 pt-2">
                <button
                  className="flex-1 py-2.5 px-4 rounded-xl bg-primary text-primary-foreground font-bold text-xs hover:bg-surface-tint shadow-sm transition-all text-center"
                  type="button"
                  onClick={handleSaveSchedule}
                >
                  Save Updated Schedule
                </button>
                <button
                  className="py-2.5 px-3 rounded-xl bg-surface-container text-on-surface font-semibold text-xs hover:bg-surface-container-high transition-colors"
                  type="button"
                  onClick={() => {
                    setHandoffNote("");
                    setShowCustomPicker(false);
                    setExtendChoice("4h");
                  }}
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-surface-container-low shadow-[0_4px_20px_rgba(46,50,48,0.03)] space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <PortalIcon name="policy" className="text-[16px] text-primary" />
                <span>Buffer Rules &amp; Tiering</span>
              </div>
              <div className="space-y-3 text-xs">
                <div className="flex items-start gap-3 p-2.5 rounded-xl bg-surface-container-lowest shadow-sm">
                  <PortalIcon name="timer" className="text-[18px] text-tertiary shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-on-surface">Auto-Resurface Logic</p>
                    <p className="text-on-surface-variant mt-0.5">When timer lapses, notification moves to Active queue with priority boost + sound strobe.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-2.5 rounded-xl bg-surface-container-lowest shadow-sm">
                  <PortalIcon name="lock" className="text-[18px] text-primary shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-on-surface">SEC 17a-4 Storage Buffer</p>
                    <p className="text-on-surface-variant mt-0.5">Archived notifications remain immutably preserved in WORM storage for 30 consecutive days.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-2.5 rounded-xl bg-surface-container-lowest shadow-sm">
                  <PortalIcon name="delete_forever" className="text-[18px] text-muted-foreground shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-on-surface">Cryptographic Purge</p>
                    <p className="text-on-surface-variant mt-0.5">Items exceeding 30 calendar days are shredded nightly at 00:00 UTC with dual witness hash verification.</p>
                  </div>
                </div>
              </div>
              <div className="pt-2 flex items-center justify-between text-[11px] font-mono text-on-surface-variant">
                <span>Next Purge Cycle:</span>
                <span className="font-bold text-on-surface">00:00 UTC (in 8h 30m)</span>
              </div>
            </div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-surface-container-low shadow-[0_4px_20px_rgba(46,50,48,0.03)] flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-on-surface-variant">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-surface-container-high text-muted-foreground flex items-center justify-center shrink-0"><PortalIcon name="verified" className="text-lg" /></div>
            <div>
              <p className="font-bold text-on-surface">Compliant with SEC Rule 17a-4 &amp; FINRA Rule 4511 (Books &amp; Records)</p>
              <p className="text-[11px] mt-0.5">All snooze modifications and archival state transitions are signed with operator certificate <span className="font-mono text-on-surface">#SHA-256:d82e...77ab</span></p>
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0 font-mono text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary"></span>
              <span>WORM Checksum: <strong className="text-on-surface">VALID</strong></span>
            </div>
            <span className="text-muted-foreground/60">|</span>
            <span>Retention Horizon: <strong className="text-on-surface">2025-06-18</strong></span>
          </div>
        </div>
      </div>

      {policyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/40 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-lg text-on-surface">Snooze &amp; WORM Retention Policy</h3>
              <button type="button" onClick={() => setPolicyOpen(false)} className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground">
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Critical Risk Breaches cannot be snoozed past 72 hours without MLRO dual-custody sign-off. Archived events remain in Tier-2 WORM storage for 30 days before automated cryptographic shredding.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => { setPolicyOpen(false); navigate("audit-retention"); }} className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface hover:bg-surface-container-high">
                Open Retention Ledger ↗
              </button>
              <button type="button" onClick={() => setPolicyOpen(false)} className="px-4 py-2 rounded-xl bg-primary text-xs font-semibold text-primary-foreground">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {so0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/40 backdrop-blur-sm transition-opacity" id="purge-modal">
          <div className="bg-surface rounded-xl max-w-xl w-full p-6 lg:p-7 shadow-xl space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-error-container text-error flex items-center justify-center shrink-0"><PortalIcon name="warning" className="text-2xl" /></div>
              <div className="space-y-1">
                <h2 className="font-headline text-lg font-bold text-on-surface">Permanently Purge Archived Record?</h2>
                <p className="text-xs text-on-surface-variant font-mono">Delete Notification AlertDialog for {purgeTarget.id}</p>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-error-container/40 space-y-2">
              <div className="flex items-center gap-2 text-error text-xs font-bold uppercase tracking-wider">
                <PortalIcon name="gavel" className="text-[16px]" />
                <span>Irreversible Action &amp; WORM Enforcement</span>
              </div>
              <p className="text-xs text-destructive-foreground-container leading-relaxed">
                This will irreversibly purge the notification record and all transient ingress payloads from the Tier-2 warm buffer. The cryptographic root remains permanently registered in SEC Rule 17a-4 WORM audit logs. This action cannot be undone.
              </p>
            </div>
            <div className="bg-surface-container rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-surface-container-high">
                <span className="text-on-surface-variant">Archived Record ID</span>
                <span className="font-mono font-semibold text-on-surface">{purgeTarget.id}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-surface-container-high">
                <span className="text-on-surface-variant">Origin Event</span>
                <span className="font-mono font-semibold text-on-surface">{purgeTarget.originEvent}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-surface-container-high">
                <span className="text-on-surface-variant">Archived Date</span>
                <span className="font-mono text-on-surface">{purgeTarget.archivedAt}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-surface-container-high">
                <span className="text-on-surface-variant">Purge Operator</span>
                <span className="font-medium text-on-surface">M. Vance (L5 Institutional Admin)</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-on-surface-variant">Payload Size on Disk</span>
                <span className="font-mono font-medium text-on-surface">{purgeTarget.payloadSize}</span>
              </div>
            </div>
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                checked={purgeAck}
                onChange={(e) => setPurgeAck(e.target.checked)}
                className="mt-0.5 rounded text-primary focus:ring-primary/20 h-4 w-4 bg-surface-container border-none cursor-pointer"
                id="purge-confirm-checkbox"
                type="checkbox"
              />
              <span className="text-xs text-on-surface leading-tight font-medium">I understand this purge is permanent and cannot be restored to active queues.</span>
            </label>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors" type="button" onClick={() => setSo0(false)}>Cancel</button>
              <button
                className="px-4 py-2 rounded-xl bg-error hover:bg-error/90 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-destructive-foreground transition-all flex items-center gap-1.5 shadow-sm"
                disabled={!purgeAck}
                id="purge-submit-btn"
                type="button"
                onClick={handleConfirmPurge}
              >
                <PortalIcon name="delete_forever" className="text-[16px]" />
                <span>Permanently Purge Record</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
