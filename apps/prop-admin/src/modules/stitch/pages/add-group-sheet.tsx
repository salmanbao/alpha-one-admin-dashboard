"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

interface CohortGroup {
  id: string;
  name: string;
  mode: "Static" | "Dynamic" | "Risk Pool";
  memberCount: number;
  note: string;
  color: string;
  tag?: "error" | "normal";
}

interface SeedMember {
  id: string;
  name: string;
  meta: string;
  badge: string;
  initials: string;
}

const INITIAL_COHORTS: CohortGroup[] = [
  { id: "GRP-101", name: "APAC Tokyo Session Scalpers", mode: "Dynamic", memberCount: 318, note: "2.8ms execution limit", color: "#4a7c59" },
  { id: "GRP-102", name: "Phase-2 Swing Evaluators", mode: "Static", memberCount: 84, note: "Trailing drawdown mode", color: "#6b8e23" },
  { id: "GRP-103", name: "Elevated Slippage Watchlist", mode: "Risk Pool", memberCount: 11, note: "Automated hedge trigger", color: "#c2410c", tag: "error" },
];

const COLOR_SWATCHES = [
  { hex: "#4a7c59", name: "Terra Forest Green" },
  { hex: "#6b8e23", name: "Olive Green" },
  { hex: "#d97706", name: "Warm Ochre" },
  { hex: "#c2410c", name: "Terracotta" },
  { hex: "#0f766e", name: "Deep Teal" },
  { hex: "#475569", name: "Slate Blue" },
  { hex: "#9f1239", name: "Burgundy" },
  { hex: "#334155", name: "Earth Charcoal" },
];

const INITIAL_MEMBERS: SeedMember[] = [
  { id: "MEM-1", name: "Elena Althaus", meta: "#MT5-882049 · Risk Manager", badge: "L3 Access", initials: "EA" },
  { id: "MEM-2", name: "Marcus Vance", meta: "#LD4-OP04 · Desk Lead", badge: "Host Enclave", initials: "MV" },
  { id: "MEM-3", name: "David Sterling", meta: "#DXT-10492 · Trader", badge: "Qualified", initials: "DS" },
  { id: "MEM-4", name: "Sarah Jenkins", meta: "#MT5-774012 · Scalper", badge: "Phase 2 Pass", initials: "SJ" },
];

const SAVED_SEGMENTS: { label: string; members: SeedMember[] }[] = [
  {
    label: "High-Volume Scalpers (+2)",
    members: [
      { id: "MEM-5", name: "Kenji Takahashi", meta: "#MT5-904112 · Tokyo Desk", badge: "Scalper Tier", initials: "KT" },
      { id: "MEM-6", name: "Nadia Al-Mansoor", meta: "#DXT-31920 · FX Intraday", badge: "Funded $200k", initials: "NA" },
    ],
  },
  {
    label: "VIP Payout Fast-Track (+1)",
    members: [{ id: "MEM-7", name: "Liam O'Connor", meta: "#MT5-662019 · London Desk", badge: "VIP Tier", initials: "LO" }],
  },
];

const TIER_CHOICES = ["$50k", "$100k", "$200k", "$400k"];

export function AddGroupSheetStitchPage() {
  const { navigate } = usePlatform();
  const [sheetOpen, setSheetOpen] = React.useState(true);
  const [cohorts, setCohorts] = React.useState<CohortGroup[]>(INITIAL_COHORTS);
  const [cohortSearch, setCohortSearch] = React.useState("");

  const [groupName, setGroupName] = React.useState("Q2 Scalper High-Watermark Cohort");
  const [groupDesc, setGroupDesc] = React.useState(
    "High-velocity automated scalpers identified for dedicated liquidity routing, tighter spread bridge monitoring, and reduced margin buffer cushions.",
  );
  const [accentColor, setAccentColor] = React.useState("#4a7c59");
  const [ingestionMode, setIngestionMode] = React.useState<"Static" | "Dynamic" | "Risk Pool">("Dynamic");
  const [selectedTiers, setSelectedTiers] = React.useState<string[]>(["$100k", "$200k"]);
  const [segmentMenuOpen, setSegmentMenuOpen] = React.useState(false);

  const [seedMembers, setSeedMembers] = React.useState<SeedMember[]>(INITIAL_MEMBERS);
  const [memberSearch, setMemberSearch] = React.useState("");
  const [permsOpen, setPermsOpen] = React.useState(true);
  const [permissions, setPermissions] = React.useState<Record<string, boolean>>({
    "trading.view_extended_telemetry": true,
    "reports.export_audit_raw": true,
    "payouts.fast_rail_eligibility": true,
    "risk.override_daily_drawdown": false,
  });

  useEscapeKey(sheetOpen, () => setSheetOpen(false));

  const filteredCohorts = React.useMemo(() => {
    const q = cohortSearch.trim().toLowerCase();
    if (!q) return cohorts;
    return cohorts.filter(
      (c) => c.name.toLowerCase().includes(q) || c.mode.toLowerCase().includes(q) || c.note.toLowerCase().includes(q),
    );
  }, [cohorts, cohortSearch]);

  const filteredMembers = React.useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return seedMembers;
    return seedMembers.filter(
      (m) => m.name.toLowerCase().includes(q) || m.meta.toLowerCase().includes(q) || m.badge.toLowerCase().includes(q),
    );
  }, [seedMembers, memberSearch]);

  const grantedCount = Object.values(permissions).filter(Boolean).length;

  const handleExportLedger = () => {
    exportToCsv(
      "trader-cohorts-ledger.csv",
      cohorts.map((c) => ({
        id: c.id,
        name: c.name,
        mode: c.mode,
        memberCount: c.memberCount,
        note: c.note,
        color: c.color,
      })),
    );
    recordAudit({
      action: "Exported cohort ledger",
      entity: "group",
      summary: `Exported ${cohorts.length} trader cohorts to CSV`,
    });
    toast({ title: "Cohort ledger exported", description: `${cohorts.length} cohorts downloaded as CSV.` });
  };

  const handleToggleTier = (tier: string) => {
    setSelectedTiers((prev) => (prev.includes(tier) ? prev.filter((t) => t !== tier) : [...prev, tier]));
  };

  const handleAddNextTier = () => {
    const next = TIER_CHOICES.find((t) => !selectedTiers.includes(t));
    if (next) {
      setSelectedTiers((prev) => [...prev, next]);
    } else {
      toast({ title: "All tiers included", description: "All standard challenge tiers are already enabled." });
    }
  };

  const handleAddSavedSegment = (seg: { label: string; members: SeedMember[] }) => {
    setSeedMembers((prev) => {
      const existing = new Set(prev.map((m) => m.id));
      const added = seg.members.filter((m) => !existing.has(m.id));
      return [...prev, ...added];
    });
    setSegmentMenuOpen(false);
    toast({ title: "Saved segment merged", description: `Applied ${seg.label} to seed list.` });
  };

  const handleCreateGroup = () => {
    const trimmed = groupName.trim();
    if (!trimmed) {
      toast({ title: "Group name required", description: "Provide a unique cohort name before saving." });
      return;
    }
    const created: CohortGroup = {
      id: `GRP-${Math.floor(200 + Math.random() * 799)}`,
      name: trimmed,
      mode: ingestionMode,
      memberCount: seedMembers.length + (ingestionMode === "Dynamic" ? 80 : 0),
      note:
        ingestionMode === "Dynamic"
          ? `Tiers: ${selectedTiers.join(", ") || "All"} · ${grantedCount} inherited perms`
          : groupDesc.slice(0, 48) || `${grantedCount} inherited perms`,
      color: accentColor,
      tag: ingestionMode === "Risk Pool" ? "error" : "normal",
    };
    setCohorts((prev) => [created, ...prev]);
    setSheetOpen(false);
    recordAudit({
      action: "Created trader cohort group",
      entity: "group",
      entityId: created.id,
      summary: `Created ${created.mode} cohort "${created.name}" (${seedMembers.length} seed members, ${grantedCount} perms)`,
    });
    toast({ title: "Group created", description: `"${created.name}" added to configured cohorts.` });
  };

  return (
    <div className="flex flex-col w-full relative">
      <div className={`w-full px-8 py-7 transition-all ${sheetOpen ? "select-none filter blur-[1.5px] opacity-75" : ""}`}>
        <div className="flex items-center justify-between pb-6">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground tracking-wide uppercase">
              <span>Tenant Governance</span>
              <span>/</span>
              <button
                type="button"
                onClick={() => navigate("group-management")}
                className="text-primary font-bold hover:underline cursor-pointer uppercase"
              >
                Groups &amp; Trader Cohorts
              </button>
            </div>
            <h1 className="text-2xl font-headline font-bold text-on-surface tracking-tight">Trader Cohort &amp; Desk Structuring</h1>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleExportLedger}
              className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <PortalIcon name="file_download" className="text-[16px]" />
              Export Ledger
            </button>
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className="px-4 py-2 rounded-lg bg-primary hover:bg-[#3d6749] text-xs font-bold text-primary-foreground flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <PortalIcon name="add" className="text-[16px]" />
              New Cohort
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-7">
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Active Cohorts</span>
              <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                <PortalIcon name="groups" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-headline font-bold text-on-surface">{35 + cohorts.length}</span>
              <span className="text-xs font-bold text-primary">+{cohorts.length - 3 + 4} this week</span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-surface-container rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full w-3/4"></div>
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Dynamic Traced</span>
              <span className="w-8 h-8 rounded-lg bg-secondary-container flex items-center justify-center text-tertiary">
                <PortalIcon name="auto_mode" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-headline font-bold text-on-surface">1,492</span>
              <span className="text-xs font-bold text-tertiary">Real-time sync</span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-surface-container rounded-full overflow-hidden">
              <div className="h-full bg-tertiary rounded-full w-4/5"></div>
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Risk Isolation Pool</span>
              <span className="w-8 h-8 rounded-lg bg-error-container flex items-center justify-center text-error">
                <PortalIcon name="warning" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-headline font-bold text-on-surface">19</span>
              <span className="text-xs font-bold text-error">Auto-quarantined</span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-surface-container rounded-full overflow-hidden">
              <div className="h-full bg-error rounded-full w-1/4"></div>
            </div>
          </div>
          <div className="p-5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Allocated Margin</span>
              <span className="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant">
                <PortalIcon name="account_balance_wallet" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-headline font-bold text-on-surface">$42.8M</span>
              <span className="text-xs font-bold text-primary">Alpha Pool</span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-surface-container rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full w-5/6"></div>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-surface-container-lowest shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div className="flex items-center gap-3">
              <span className="text-sm font-bold text-on-surface">Configured Groups</span>
              <span className="px-2 py-0.5 rounded-full bg-surface-container text-xs font-semibold text-muted-foreground">
                Showing {filteredCohorts.length} ({35 + cohorts.length} total)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <PortalIcon name="filter_list" className="text-[16px] text-muted-foreground absolute start-3 top-2" />
                <input
                  type="text"
                  value={cohortSearch}
                  onChange={(e) => setCohortSearch(e.target.value)}
                  placeholder="Filter by desk or risk tag..."
                  className="h-8 w-64 rounded-lg bg-surface-container-low ps-9 pe-3 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <button
                type="button"
                onClick={() => navigate("group-management")}
                className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface cursor-pointer"
              >
                Open Group Directory
              </button>
            </div>
          </div>
          <div className="space-y-3">
            {filteredCohorts.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No cohorts match "{cohortSearch}".{" "}
                <button type="button" onClick={() => setCohortSearch("")} className="text-primary font-semibold hover:underline cursor-pointer">
                  Reset filter
                </button>
              </div>
            ) : (
              filteredCohorts.map((cohort) => (
                <button
                  key={cohort.id}
                  type="button"
                  onClick={() => navigate("group-management")}
                  className="w-full text-start p-3 rounded-lg bg-surface-container-low hover:bg-surface-container flex items-center justify-between transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: cohort.color }}></div>
                    <div>
                      <p className="text-xs font-bold text-on-surface">{cohort.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {cohort.mode} · {cohort.memberCount} accounts enrolled
                      </p>
                    </div>
                  </div>
                  <span className={`text-xs font-semibold ${cohort.tag === "error" ? "text-error" : "text-muted-foreground"}`}>{cohort.note}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {sheetOpen && (
        <>
          <div
            onClick={() => setSheetOpen(false)}
            className="fixed inset-0 top-16 start-72 bg-inverse-surface/35 backdrop-blur-[2px] z-50 transition-opacity"
          ></div>
          <aside
            className="fixed top-16 end-0 bottom-0 w-[570px] max-w-[95vw] bg-surface-container-lowest z-50 shadow-2xl flex flex-col justify-between overflow-hidden animate-in slide-in-from-right duration-300"
            id="addGroupSheet"
          >
            <div className="shrink-0 bg-surface-container-low px-7 pt-6 pb-5 shadow-[0_1px_6px_rgba(46,50,48,0.04)]">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-container-highest text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                  Tenant Governance · RBAC &amp; Cohort Structuring
                </span>
                <span className="text-[10px] font-mono text-on-surface-variant flex items-center gap-1">
                  <PortalIcon name="verified" className="text-[13px] text-primary" />
                  WORM Audit: ACTIVE
                </span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-surface-container-highest flex items-center justify-center text-primary shadow-sm">
                    <PortalIcon name="group_add" className="text-[24px]" />
                  </div>
                  <div>
                    <h2 className="text-xl font-headline font-bold text-on-surface tracking-tight leading-snug">Add Group</h2>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      Create a new cohort for bulk actions, risk limits, and telemetry tagging.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSheetOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors cursor-pointer"
                  title="Close sheet"
                  type="button"
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div className="mt-3.5 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-container text-[11px] text-on-surface-variant font-medium">
                <PortalIcon name="corporate_fare" className="text-[14px] text-tertiary" />
                <span>
                  Scope: <strong className="text-on-surface font-semibold">Alpha Capital Media</strong> (Node-04 · LD4 Core)
                </span>
                <span className="text-muted-foreground/60">•</span>
                <span className="text-muted-foreground">Policy: Multi-Tenant L4</span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-7 py-6 space-y-7 text-xs text-on-surface">
              <section className="space-y-4">
                <div className="flex items-center justify-between pb-1">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-surface-container-high text-primary flex items-center justify-center text-[10px] font-bold">
                      1
                    </span>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">Basic Identification</h3>
                  </div>
                  <span className="text-[10px] font-semibold text-muted-foreground">Required Settings</span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-on-surface flex items-center gap-1" htmlFor="groupName">
                      Group Name
                      <span className="text-error">*</span>
                    </label>
                    <span className="text-[11px] font-mono text-muted-foreground" id="nameCount">
                      {groupName.length} / 64
                    </span>
                  </div>
                  <input
                    className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low text-xs text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-container transition-all"
                    id="groupName"
                    maxLength={64}
                    placeholder="e.g. Q2 Scalper High-Watermark Cohort"
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                  />
                  <p className="text-[11px] text-muted-foreground">Max 64 characters. Must be globally unique within your institutional tenant.</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-on-surface flex items-center justify-between" htmlFor="groupDesc">
                    <span>Description</span>
                    <span className="text-[10px] font-normal text-muted-foreground">Optional metadata</span>
                  </label>
                  <textarea
                    className="w-full p-3.5 rounded-xl bg-surface-container-low text-xs text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-container transition-all resize-none leading-relaxed"
                    id="groupDesc"
                    placeholder="Describe cohort scope and execution policies..."
                    rows={3}
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                  />
                </div>
                <div className="space-y-2 pt-1">
                  <label className="text-xs font-bold text-on-surface block">Group Color &amp; Badge Accent</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {COLOR_SWATCHES.map((swatch) => {
                      const active = accentColor.toLowerCase() === swatch.hex.toLowerCase();
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.name}
                          onClick={() => setAccentColor(swatch.hex)}
                          style={{ backgroundColor: swatch.hex }}
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-white transition-transform hover:scale-105 cursor-pointer ${
                            active ? "ring-2 ring-primary ring-offset-2 ring-offset-surface-container-lowest" : ""
                          }`}
                        >
                          {active && <PortalIcon name="check" className="text-[16px]" />}
                        </button>
                      );
                    })}
                    <div className="ms-auto flex items-center gap-2 ps-3 py-1 rounded-lg bg-surface-container-low">
                      <span className="w-4 h-4 rounded-md shrink-0" style={{ backgroundColor: accentColor }}></span>
                      <span className="text-[11px] font-mono font-bold text-on-surface uppercase">{accentColor}</span>
                      <button
                        type="button"
                        title="Cycle swatch color"
                        onClick={() => {
                          const idx = COLOR_SWATCHES.findIndex((s) => s.hex === accentColor);
                          setAccentColor(COLOR_SWATCHES[(idx + 1) % COLOR_SWATCHES.length].hex);
                        }}
                        className="text-on-surface-variant hover:text-on-surface pe-1.5 cursor-pointer"
                      >
                        <PortalIcon name="colorize" className="text-[15px]" />
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-2">
                <div className="flex items-center justify-between pb-1">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-surface-container-high text-primary flex items-center justify-center text-[10px] font-bold">
                      2
                    </span>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">Taxonomy &amp; Ingestion Mode</h3>
                  </div>
                  <span className="text-[10px] font-mono text-primary font-semibold">Real-Time Evaluation</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: "Static", icon: "person_add_disabled", desc: "Manually curated list. Fixed membership." },
                      { id: "Dynamic", icon: "dynamic_form", desc: "Algorithmic ingestion based on triggers." },
                      { id: "Risk Pool", icon: "shield_lock", desc: "Auto-quarantines anomalous accounts." },
                    ] as const
                  ).map((mode) => {
                    const active = ingestionMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setIngestionMode(mode.id)}
                        className={`text-left p-3 rounded-xl cursor-pointer transition-all flex flex-col justify-between space-y-2 ${
                          active
                            ? "bg-secondary-container text-on-secondary-container shadow-sm"
                            : "bg-surface-container-low hover:bg-surface-container"
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <PortalIcon
                            name={mode.icon}
                            className={`text-[18px] ${mode.id === "Risk Pool" ? "text-error" : active ? "text-primary" : "text-muted-foreground"}`}
                          />
                          {active ? (
                            <span className="w-3.5 h-3.5 rounded-full bg-primary flex items-center justify-center text-primary-foreground">
                              <PortalIcon name="check" className="text-[10px]" />
                            </span>
                          ) : (
                            <span className="w-3.5 h-3.5 rounded-full bg-surface-container-high"></span>
                          )}
                        </div>
                        <div>
                          <p className="font-bold text-xs text-on-surface">{mode.id}</p>
                          <p className={`text-[10px] leading-snug ${active ? "text-on-secondary-container" : "text-muted-foreground"}`}>{mode.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {ingestionMode !== "Static" && (
                  <div className="rounded-xl bg-surface-container p-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <PortalIcon name="rule" className="text-[16px] text-primary" />
                        <h4 className="text-xs font-bold text-on-surface">
                          {ingestionMode === "Risk Pool" ? "Risk Isolation Rules" : "Dynamic Ingestion Rules"}
                        </h4>
                      </div>
                      <div className="px-2.5 py-1 rounded-full bg-surface-container-lowest text-primary font-bold text-[10px] flex items-center gap-1.5 shadow-sm">
                        <PortalIcon name="bolt" className="text-[12px] text-tertiary" />
                        <span>{selectedTiers.length * 42} matching accounts qualified</span>
                      </div>
                    </div>
                    <div className="space-y-2 pt-1 text-xs">
                      <div className="p-2.5 rounded-lg bg-surface-container-lowest flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-primary"></span>
                          <span className="font-semibold text-on-surface">Challenge Tier / Account Size</span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {selectedTiers.map((tier) => (
                            <button
                              key={tier}
                              type="button"
                              onClick={() => handleToggleTier(tier)}
                              title="Click to remove tier"
                              className="px-2 py-0.5 rounded bg-primary text-primary-foreground font-bold text-[10px] cursor-pointer hover:opacity-85"
                            >
                              {tier} ×
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={handleAddNextTier}
                            className="text-primary font-semibold text-[11px] hover:underline cursor-pointer"
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-surface-container-lowest flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-primary"></span>
                          <span className="font-semibold text-on-surface">Has Approved Disbursement</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-surface-container text-primary font-bold text-[10px]">≥ 1 Verified Payout</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-surface-container-lowest flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-primary"></span>
                          <span className="font-semibold text-on-surface">Funded Accounts Only</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold text-[10px]">Active Filter</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-surface-container-lowest flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-error"></span>
                          <span className="font-semibold text-on-surface">Has Historical Breach</span>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-error/10 text-error font-bold text-[10px]">Excluded (Zero-Tolerance)</span>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              <section className="space-y-3.5 pt-2 relative">
                <div className="flex items-center justify-between pb-1">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-surface-container-high text-primary flex items-center justify-center text-[10px] font-bold">
                      3
                    </span>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                      Initial Seed Members ({seedMembers.length})
                    </h3>
                  </div>
                  <button
                    onClick={() => setSegmentMenuOpen((v) => !v)}
                    className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                    type="button"
                  >
                    <PortalIcon name="dataset" className="text-[13px]" />
                    + Select from Saved Segment
                  </button>
                </div>

                {segmentMenuOpen && (
                  <div className="p-2.5 rounded-xl bg-surface-container border border-border/30 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-1">Saved Institutional Segments</div>
                    {SAVED_SEGMENTS.map((seg) => (
                      <button
                        key={seg.label}
                        type="button"
                        onClick={() => handleAddSavedSegment(seg)}
                        className="w-full text-start px-3 py-2 rounded-lg bg-surface-container-lowest hover:bg-primary/10 text-xs font-semibold text-on-surface flex items-center justify-between cursor-pointer"
                      >
                        <span>{seg.label}</span>
                        <span className="text-primary text-[11px]">Merge →</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="relative">
                  <PortalIcon name="search" className="absolute start-3.5 top-3 text-[18px] text-muted-foreground" />
                  <input
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    className="w-full h-10 ps-10 pe-4 rounded-xl bg-surface-container-low text-xs text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-container transition-all"
                    placeholder="Search traders or operators by name, email, or MT5/DXT ID..."
                    type="text"
                  />
                </div>
                <div className="space-y-2">
                  {filteredMembers.length === 0 ? (
                    <div className="p-4 rounded-xl bg-surface-container-low text-center text-xs text-muted-foreground">
                      No seed members found.{" "}
                      <button
                        type="button"
                        onClick={() => {
                          setMemberSearch("");
                          setSeedMembers(INITIAL_MEMBERS);
                        }}
                        className="text-primary font-semibold hover:underline cursor-pointer"
                      >
                        Restore default seed list
                      </button>
                    </div>
                  ) : (
                    filteredMembers.map((member) => (
                      <div
                        key={member.id}
                        className="px-3 py-2 rounded-xl bg-surface-container-low flex items-center justify-between group hover:bg-surface-container transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-tertiary-container flex items-center justify-center text-on-tertiary-container font-bold text-[11px] shrink-0">
                            {member.initials}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-xs text-on-surface truncate">{member.name}</p>
                            <p className="text-[10px] font-mono text-muted-foreground truncate">{member.meta}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-container text-on-surface-variant">
                            {member.badge}
                          </span>
                          <button
                            onClick={() => setSeedMembers((prev) => prev.filter((m) => m.id !== member.id))}
                            title={`Remove ${member.name}`}
                            className="w-5 h-5 rounded-full flex items-center justify-center text-muted-foreground hover:text-error hover:bg-error-container/50 transition-colors cursor-pointer"
                            type="button"
                          >
                            <PortalIcon name="close" className="text-[14px]" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-xl bg-surface-container-low p-4 space-y-3.5">
                <button
                  type="button"
                  onClick={() => setPermsOpen((v) => !v)}
                  className="w-full flex items-center justify-between cursor-pointer text-start"
                >
                  <div className="flex items-center gap-2">
                    <PortalIcon name="key" className="text-[18px] text-primary" />
                    <div>
                      <h4 className="text-xs font-bold text-on-surface">Inherited Permissions</h4>
                      <p className="text-[10px] text-muted-foreground">Optional Cohort Privileges · {grantedCount} Granted</p>
                    </div>
                  </div>
                  <PortalIcon name={permsOpen ? "expand_less" : "expand_more"} className="text-[18px] text-muted-foreground" />
                </button>

                {permsOpen && (
                  <>
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      All accounts and operators assigned to this cohort inherit these operational capabilities above default RBAC role tiers.
                    </p>
                    <div className="space-y-2 pt-1 text-xs">
                      {[
                        {
                          key: "trading.view_extended_telemetry",
                          tag: "Tick Stream",
                          tone: "text-primary",
                          desc: "Permits direct access to Millisecond Level-2 market depth book feed.",
                        },
                        {
                          key: "reports.export_audit_raw",
                          tag: "Cold Export",
                          tone: "text-tertiary",
                          desc: "Allows on-demand batch extraction of raw order fills under SEC 17a-4 compliance.",
                        },
                        {
                          key: "payouts.fast_rail_eligibility",
                          tag: "Rail Access",
                          tone: "text-primary",
                          desc: "Bypasses T+2 batching for instant automated SEPA & FedNow disbursements.",
                        },
                        {
                          key: "risk.override_daily_drawdown",
                          tag: "Restricted Root",
                          tone: "text-muted-foreground",
                          desc: "Manual override rights for trader daily equity threshold locks.",
                        },
                      ].map((perm) => (
                        <label key={perm.key} className="p-2.5 rounded-lg bg-surface-container-lowest flex items-start gap-3 cursor-pointer">
                          <input
                            checked={Boolean(permissions[perm.key])}
                            onChange={(e) => setPermissions((prev) => ({ ...prev, [perm.key]: e.target.checked }))}
                            className="mt-0.5 rounded text-primary focus:ring-0 accent-[#4a7c59] w-4 h-4"
                            type="checkbox"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[11px] font-bold text-on-surface">{perm.key}</span>
                              <span className={`px-2 py-0.5 rounded bg-surface-container text-[9px] font-bold uppercase ${perm.tone}`}>
                                {perm.tag}
                              </span>
                            </div>
                            <p className="text-[10px] text-muted-foreground mt-0.5">{perm.desc}</p>
                          </div>
                        </label>
                      ))}
                      <div className="p-2.5 rounded-lg bg-surface-container-lowest flex items-start gap-3 opacity-50 cursor-not-allowed">
                        <PortalIcon name="lock" className="text-[16px] text-muted-foreground mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-bold text-muted-foreground">platform.admin_bypass</span>
                            <span className="px-2 py-0.5 rounded bg-surface-container text-[9px] font-bold text-muted-foreground uppercase">
                              Dual-Auth Required
                            </span>
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5">Segregation of duties enforced. Cannot be inherited via cohort tier.</p>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </section>
            </div>

            <div className="shrink-0 bg-surface-container-low px-7 py-4 shadow-[0_-1px_6px_rgba(46,50,48,0.04)] space-y-3">
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
                <PortalIcon name="verified_user" className="text-[13px] text-primary" />
                <span>Cryptographic append-only ledger logged (FINRA 4511 / SEC 17a-4).</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <button
                  onClick={() => setSheetOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-surface-container text-xs font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                  type="button"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateGroup}
                  className="flex-1 px-5 py-2.5 rounded-xl bg-primary text-xs font-bold text-primary-foreground hover:bg-[#3d6749] shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                  type="button"
                >
                  <span>Create Group ({seedMembers.length} Seed Members)</span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </div>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
