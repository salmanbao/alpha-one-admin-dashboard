"use client";

/**
 * Custom Segmentation Builder — Stitch conversion (view-id: `custom-segmentation`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type LogicMode = "AND" | "OR";

interface RuleRow {
  id: string;
  field: string;
  operator: string;
  value: string;
  tags?: string[];
  kind: "tags" | "select" | "text";
  fieldOptions?: string[];
  opOptions?: string[];
  valOptions?: string[];
}

interface GroupRuleRow {
  id: string;
  field: string;
  operator: string;
  value: string;
}

interface SavedSegment {
  id: string;
  name: string;
  description: string;
  entity: "Trader" | "Account" | "Order" | "Payout";
  rulesSummary: string;
  logic: LogicMode;
  cohortSize: number;
  barPct: number;
  barColor: "bg-primary" | "bg-error";
  lastUsed: string;
  ownerInitials: string;
  ownerBadgeClass: string;
  ownerName: string;
  sharedCount: number;
  category: string;
  visibility: "firm-wide" | "desk-group" | "private";
}

interface MatchedTrader {
  id: string;
  initials: string;
  avatarBg: string;
  name: string;
  flag: string;
  email: string;
  login: string;
  server: string;
  passAgo: string;
  passDate: string;
  passRank: number;
  winRate: number;
  payouts: number;
  equity: number;
  compliance: string;
  complianceClass: string;
  dotClass: string;
  cautionRow?: boolean;
  deskLabel: string;
}

const AVAILABLE_COUNTRY_TAGS = ["🇺🇸 US", "🇬🇧 GB", "🇩🇪 DE", "🇨🇦 CA", "🇦🇪 AE", "🇸🇬 SG", "🇦🇺 AU"];

const INITIAL_RULES: RuleRow[] = [
  {
    id: "rule-1",
    kind: "tags",
    field: "Country / Geography",
    operator: "is in (multi-select)",
    value: "US, GB",
    tags: ["🇺🇸 US", "🇬🇧 GB"],
    fieldOptions: ["Country / Geography", "Trader Risk Rating", "KYC Jurisdiction"],
    opOptions: ["is in (multi-select)", "is not in", "equals"],
  },
  {
    id: "rule-2",
    kind: "select",
    field: "Current Evaluation Phase",
    operator: "equals (=)",
    value: "Phase 2 (Funded Stage)",
    fieldOptions: ["Current Evaluation Phase", "Account Status", "Max Loss Status"],
    opOptions: ["equals (=)", "not equals (!=)"],
    valOptions: ["Phase 2 (Funded Stage)", "Phase 1 (Verification)", "Scaling Target Stage"],
  },
  {
    id: "rule-3",
    kind: "select",
    field: "Phase 2 Passed Date",
    operator: "within relative window",
    value: "Last 30 Days (Rolling)",
    fieldOptions: ["Phase 2 Passed Date", "Registration Date", "First Trade Timestamp"],
    opOptions: ["within relative window", "before absolute date", "after absolute date"],
    valOptions: ["Last 30 Days (Rolling)", "Last 7 Days (Rolling)", "Current Calendar Month"],
  },
];

const INITIAL_GROUP_RULES: GroupRuleRow[] = [
  {
    id: "grule-1",
    field: "Win Rate %",
    operator: "greater than (>)",
    value: "58.0 %",
  },
  {
    id: "grule-2",
    field: "Payout Amount (Total)",
    operator: "greater than (>)",
    value: "$10,000.00 USD",
  },
];

const INITIAL_SAVED_SEGMENTS: SavedSegment[] = [
  {
    id: "seg-1",
    name: "US & UK Phase 2 Recent Passes",
    description: "Traders in US/UK passing phase 2 within rolling 30 days",
    entity: "Trader",
    rulesSummary: "4 rules (1 grp)",
    logic: "AND",
    cohortSize: 1248,
    barPct: 25,
    barColor: "bg-primary",
    lastUsed: "12m ago",
    ownerInitials: "MV",
    ownerBadgeClass: "bg-primary text-primary-foreground",
    ownerName: "Marcus V.",
    sharedCount: 8,
    category: "milestones",
    visibility: "firm-wide",
  },
  {
    id: "seg-2",
    name: "High-Drawdown Risk Watch (>4.2%)",
    description: "Funded accounts touching daily trailing loss buffer limit",
    entity: "Account",
    rulesSummary: "3 rules",
    logic: "OR",
    cohortSize: 48,
    barPct: 5,
    barColor: "bg-error",
    lastUsed: "2h ago",
    ownerInitials: "MV",
    ownerBadgeClass: "bg-primary text-primary-foreground",
    ownerName: "Marcus V.",
    sharedCount: 14,
    category: "high-risk",
    visibility: "desk-group",
  },
  {
    id: "seg-3",
    name: "Top 5% Payout Candidates",
    description: "Traders with clean compliance record & net P&L > $20,000",
    entity: "Trader",
    rulesSummary: "5 rules",
    logic: "AND",
    cohortSize: 340,
    barPct: 12,
    barColor: "bg-primary",
    lastUsed: "Yesterday",
    ownerInitials: "EA",
    ownerBadgeClass: "bg-tertiary text-on-tertiary",
    ownerName: "Elena A.",
    sharedCount: 6,
    category: "payouts",
    visibility: "firm-wide",
  },
  {
    id: "seg-4",
    name: "Asian Session Scalpers (JPY Pairs)",
    description: "High frequency fills on USD/JPY, EUR/JPY during Tokyo window",
    entity: "Order",
    rulesSummary: "3 rules",
    logic: "AND",
    cohortSize: 2190,
    barPct: 45,
    barColor: "bg-primary",
    lastUsed: "3d ago",
    ownerInitials: "DS",
    ownerBadgeClass: "bg-muted-foreground text-on-secondary",
    ownerName: "David S.",
    sharedCount: 4,
    category: "styles",
    visibility: "firm-wide",
  },
  {
    id: "seg-5",
    name: "VIP Tier Milestone Eligible",
    description: "3 consecutive profitable payout cycles without risk flags",
    entity: "Trader",
    rulesSummary: "4 rules",
    logic: "AND",
    cohortSize: 185,
    barPct: 8,
    barColor: "bg-primary",
    lastUsed: "5d ago",
    ownerInitials: "SD",
    ownerBadgeClass: "bg-primary-container text-primary-foreground-container",
    ownerName: "Sophie D.",
    sharedCount: 2,
    category: "milestones",
    visibility: "firm-wide",
  },
  {
    id: "seg-6",
    name: "US + UK L2 Large Funded Book",
    description: "Active funded traders holding >= $200k equity in Tier 1 desks",
    entity: "Trader",
    rulesSummary: "4 rules",
    logic: "AND",
    cohortSize: 4890,
    barPct: 72,
    barColor: "bg-primary",
    lastUsed: "1w ago",
    ownerInitials: "MV",
    ownerBadgeClass: "bg-primary text-primary-foreground",
    ownerName: "Marcus V.",
    sharedCount: 11,
    category: "geography",
    visibility: "firm-wide",
  },
  {
    id: "seg-7",
    name: "Weekend Gap Hold Watchlist",
    description: "Open Friday 20:00 UTC exposures > 12 lots on index CFDs",
    entity: "Account",
    rulesSummary: "2 rules",
    logic: "AND",
    cohortSize: 94,
    barPct: 7,
    barColor: "bg-error",
    lastUsed: "2w ago",
    ownerInitials: "ER",
    ownerBadgeClass: "bg-tertiary text-on-tertiary",
    ownerName: "Elena R.",
    sharedCount: 5,
    category: "high-risk",
    visibility: "desk-group",
  },
];

const MATCHED_TRADERS: MatchedTrader[] = [
  {
    id: "tr-1",
    initials: "EA",
    avatarBg: "bg-secondary-container text-on-secondary-container",
    name: "Elena Althaus",
    flag: "🇬🇧",
    email: "e.althaus@fundflow.co",
    login: "MT5-882049",
    server: "Hedging Server #2",
    passAgo: "Passed 4d ago",
    passDate: "Oct 20, 2024",
    passRank: 4,
    winRate: 68.4,
    payouts: 24500,
    equity: 142650,
    compliance: "Clean (Tier 1)",
    complianceClass: "bg-primary-fixed/50 text-primary-foreground-fixed",
    dotClass: "bg-primary",
    deskLabel: "London Desk",
  },
  {
    id: "tr-2",
    initials: "MC",
    avatarBg: "bg-surface-container-high text-on-surface",
    name: "Marcus Chen",
    flag: "🇬🇧",
    email: "m.chen.fx@london.io",
    login: "DXTrade-90412",
    server: "Equinix LD4",
    passAgo: "Passed 11d ago",
    passDate: "Oct 13, 2024",
    passRank: 11,
    winRate: 64.1,
    payouts: 18920,
    equity: 112400,
    compliance: "Clean (Tier 1)",
    complianceClass: "bg-primary-fixed/50 text-primary-foreground-fixed",
    dotClass: "bg-primary",
    deskLabel: "Manchester",
  },
  {
    id: "tr-3",
    initials: "JV",
    avatarBg: "bg-tertiary-fixed text-on-tertiary-fixed",
    name: "Jackson Vance",
    flag: "🇺🇸",
    email: "jvance.alpha@ny.co",
    login: "MT5-774019",
    server: "NY4 Raw Gateway",
    passAgo: "Passed 18d ago",
    passDate: "Oct 06, 2024",
    passRank: 18,
    winRate: 61.8,
    payouts: 31400,
    equity: 204500,
    compliance: "Clean (VIP)",
    complianceClass: "bg-secondary-fixed text-on-secondary-fixed",
    dotClass: "bg-tertiary",
    deskLabel: "Chicago Prop",
  },
  {
    id: "tr-4",
    initials: "LO",
    avatarBg: "bg-surface-container-highest text-on-surface",
    name: "Liam O'Connor",
    flag: "🇬🇧",
    email: "loconnor@edinburgh.trade",
    login: "MT4-651092",
    server: "Hedging Server #1",
    passAgo: "Passed 22d ago",
    passDate: "Oct 02, 2024",
    passRank: 22,
    winRate: 59.4,
    payouts: 12750,
    equity: 98200,
    compliance: "Clean (Tier 2)",
    complianceClass: "bg-surface-container-high text-on-surface-variant",
    dotClass: "bg-outline",
    deskLabel: "Belfast Quant",
  },
  {
    id: "tr-5",
    initials: "SR",
    avatarBg: "bg-primary-fixed text-primary-foreground-fixed",
    name: "Sophia Rodriguez",
    flag: "🇺🇸",
    email: "s.rodriguez@miami.fx",
    login: "MT5-812034",
    server: "NY4 Raw Gateway",
    passAgo: "Passed 27d ago",
    passDate: "Sep 27, 2024",
    passRank: 27,
    winRate: 70.2,
    payouts: 29100,
    equity: 165800,
    compliance: "Clean (VIP)",
    complianceClass: "bg-secondary-fixed text-on-secondary-fixed",
    dotClass: "bg-tertiary",
    deskLabel: "New York",
  },
  {
    id: "tr-6",
    initials: "DS",
    avatarBg: "bg-surface-container-high text-on-surface",
    name: "David Sterling",
    flag: "🇬🇧",
    email: "dsterling@canarywharf.net",
    login: "MatchTrader-4410",
    server: "Equinix LD4",
    passAgo: "Passed 28d ago",
    passDate: "Sep 26, 2024",
    passRank: 28,
    winRate: 63.5,
    payouts: 14200,
    equity: 105600,
    compliance: "Clean (Tier 1)",
    complianceClass: "bg-primary-fixed/50 text-primary-foreground-fixed",
    dotClass: "bg-primary",
    deskLabel: "London Desk",
  },
  {
    id: "tr-7",
    initials: "OJ",
    avatarBg: "bg-secondary-container text-on-secondary-container",
    name: "Olivia Jenkins",
    flag: "🇺🇸",
    email: "olivia.j@chicago.desk",
    login: "MT5-993210",
    server: "Chicago Aurora CME",
    passAgo: "Passed 29d ago",
    passDate: "Sep 25, 2024",
    passRank: 29,
    winRate: 58.9,
    payouts: 11300,
    equity: 92400,
    compliance: "Clean (Tier 2)",
    complianceClass: "bg-surface-container-high text-on-surface-variant",
    dotClass: "bg-outline",
    deskLabel: "Chicago",
  },
  {
    id: "tr-8",
    initials: "CW",
    avatarBg: "bg-tertiary-fixed text-on-tertiary-fixed",
    name: "Callum Wright",
    flag: "🇬🇧",
    email: "c.wright@highland.cap",
    login: "DXTrade-88219",
    server: "Equinix LD4",
    passAgo: "Passed 30d ago",
    passDate: "Sep 24, 2024",
    passRank: 30,
    winRate: 66.0,
    payouts: 21800,
    equity: 134100,
    compliance: "Caution (VPN IP)",
    complianceClass: "bg-tertiary-fixed text-on-tertiary-fixed-variant shadow-xs",
    dotClass: "bg-tertiary animate-pulse",
    cautionRow: true,
    deskLabel: "Edinburgh",
  },
];

export function CustomSegmentationStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);

  const [sourceEntity, setSourceEntity] = React.useState("Source Entity: Trader (Profiles & Behavioral)");
  const [topLogic, setTopLogic] = React.useState<LogicMode>("AND");
  const [rules, setRules] = React.useState<RuleRow[]>(INITIAL_RULES);
  const [groupEnabled, setGroupEnabled] = React.useState(true);
  const [groupLogic, setGroupLogic] = React.useState<LogicMode>("OR");
  const [groupRules, setGroupRules] = React.useState<GroupRuleRow[]>(INITIAL_GROUP_RULES);

  const [savedSegments, setSavedSegments] = React.useState<SavedSegment[]>(INITIAL_SAVED_SEGMENTS);
  const [segmentSearch, setSegmentSearch] = React.useState("");
  const [registryPage, setRegistryPage] = React.useState(1);

  const [traderSearch, setTraderSearch] = React.useState("");
  const [traderSort, setTraderSort] = React.useState<"date" | "pnl" | "winrate" | "equity">("date");
  const [sheetPage, setSheetPage] = React.useState(1);
  const [bulkTagged, setBulkTagged] = React.useState(false);

  const [editingSegmentId, setEditingSegmentId] = React.useState<string | null>(null);
  const [segmentName, setSegmentName] = React.useState("US & UK Phase 2 Recent Passes");
  const [segmentCategory, setSegmentCategory] = React.useState("milestones");
  const [retentionTtl, setRetentionTtl] = React.useState("hourly");
  const [segmentDesc, setSegmentDesc] = React.useState(
    "Traders located in United States and United Kingdom who successfully completed Phase 2 evaluation within the trailing 30-day relative window with win rate >58% or payouts exceeding $10,000."
  );
  const [visibilityScope, setVisibilityScope] = React.useState<"firm-wide" | "desk-group" | "private">("firm-wide");
  const [defaultAnalyticsFilter, setDefaultAnalyticsFilter] = React.useState(false);
  const [autoSubscribeExport, setAutoSubscribeExport] = React.useState(true);
  const [deltaAlerts, setDeltaAlerts] = React.useState(true);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const matchedCount = React.useMemo(() => {
    const base = topLogic === "OR" ? 2840 : 1248;
    const ruleDelta = (INITIAL_RULES.length - rules.length) * 320;
    const tagDelta = ((rules[0]?.tags?.length ?? 2) - 2) * 195;
    const grpDelta = !groupEnabled ? 410 : groupLogic === "AND" ? -380 : 0;
    return Math.max(48, Math.min(18490, base + ruleDelta + tagDelta + grpDelta));
  }, [topLogic, rules, groupEnabled, groupLogic]);

  const matchedPct = ((matchedCount / 18490) * 100).toFixed(2);

  const generatedSql = React.useMemo(() => {
    const parts: string[] = rules.map((r) => {
      if (r.kind === "tags") {
        const codes = (r.tags ?? []).map((t) => `'${t.split(" ").pop()}'`).join(", ");
        const op = r.operator.includes("not") ? "NOT IN" : "IN";
        return `country ${op} (${codes || "'ALL'"})`;
      }
      if (r.field.includes("Phase 2 Passed")) {
        const days = r.value.includes("7 Days") ? 7 : r.value.includes("Month") ? 18 : 30;
        return `passed_at >= now() - INTERVAL ${days} DAY`;
      }
      if (r.field.includes("Evaluation Phase")) {
        const phaseVal = r.value.includes("Phase 1") ? "Phase 1" : r.value.includes("Scaling") ? "Scaling" : "Phase 2";
        const eq = r.operator.includes("!=") ? "!=" : "=";
        return `phase ${eq} '${phaseVal}'`;
      }
      return `${r.field.toLowerCase().replace(/[^a-z0-9]+/g, "_")} = '${r.value}'`;
    });

    if (groupEnabled && groupRules.length > 0) {
      const grpParts = groupRules.map((gr) => {
        const col = gr.field.toLowerCase().includes("win")
          ? "win_rate"
          : gr.field.toLowerCase().includes("payout")
          ? "total_payouts"
          : gr.field.toLowerCase().replace(/[^a-z0-9]+/g, "_");
        const sym = gr.operator.includes(">=") ? ">=" : gr.operator.includes("=") ? "=" : ">";
        const num = gr.value.replace(/[^0-9.]/g, "") || "0";
        const normalized = col === "win_rate" && Number(num) > 1 ? (Number(num) / 100).toFixed(2) : num;
        return `${col} ${sym} ${normalized}`;
      });
      parts.push(`(${grpParts.join(` ${groupLogic} `)})`);
    }

    return `(${parts.join(` ${topLogic} `) || "1 = 1"})`;
  }, [rules, groupEnabled, groupRules, groupLogic, topLogic]);

  const filteredSegments = React.useMemo(() => {
    const q = segmentSearch.trim().toLowerCase();
    if (!q) return savedSegments;
    return savedSegments.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.entity.toLowerCase().includes(q) ||
        s.ownerName.toLowerCase().includes(q)
    );
  }, [savedSegments, segmentSearch]);

  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(filteredSegments.length / pageSize));
  const currentPage = Math.min(registryPage, totalPages);
  const pagedSegments = filteredSegments.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const sortedTraders = React.useMemo(() => {
    const q = traderSearch.trim().toLowerCase();
    const list = MATCHED_TRADERS.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.login.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (traderSort === "pnl") return b.payouts - a.payouts;
      if (traderSort === "winrate") return b.winRate - a.winRate;
      if (traderSort === "equity") return b.equity - a.equity;
      return a.passRank - b.passRank;
    });
  }, [traderSearch, traderSort]);

  const handleResetBuilder = () => {
    setSourceEntity("Source Entity: Trader (Profiles & Behavioral)");
    setTopLogic("AND");
    setRules(INITIAL_RULES);
    setGroupEnabled(true);
    setGroupLogic("OR");
    setGroupRules(INITIAL_GROUP_RULES);
    setEditingSegmentId(null);
    setSegmentName("US & UK Phase 2 Recent Passes");
    toast({
      title: "Rule Builder Reset",
      description: "Restored default US & UK Phase 2 segmentation rules.",
    });
  };

  const handleNewSegment = () => {
    setEditingSegmentId(null);
    setSegmentName("New Custom Trader Cohort");
    setSegmentDesc("Custom multi-condition trader segment created in builder.");
    setRules([
      {
        id: `rule-${Date.now()}`,
        kind: "select",
        field: "Current Evaluation Phase",
        operator: "equals (=)",
        value: "Phase 2 (Funded Stage)",
        fieldOptions: ["Current Evaluation Phase", "Account Status", "Max Loss Status"],
        opOptions: ["equals (=)", "not equals (!=)"],
        valOptions: ["Phase 2 (Funded Stage)", "Phase 1 (Verification)", "Scaling Target Stage"],
      },
    ]);
    setGroupEnabled(false);
    setSo1(true);
  };

  const handleValidateSyntax = () => {
    const invalid = rules.some((r) => !r.value.trim()) || (groupEnabled && groupRules.some((g) => !g.value.trim()));
    if (invalid) {
      toast({
        title: "Syntax Validation Warning",
        description: "One or more filter conditions have empty values.",
        variant: "destructive",
      });
      return;
    }
    recordAudit({
      action: "segmentation.validate_syntax",
      entity: "SegmentQuery",
      summary: `Validated ClickHouse SQL predicate (${rules.length} rules, ${matchedCount} matching traders).`,
    });
    toast({
      title: "ClickHouse SQL Validated",
      description: `Query plan OK (14ms estimate) · Matches ${matchedCount.toLocaleString()} active traders.`,
    });
  };

  const handleAddRule = () => {
    setRules((prev) => [
      ...prev,
      {
        id: `rule-${Date.now()}`,
        kind: "select",
        field: "Account Status",
        operator: "equals (=)",
        value: "Active Funded",
        fieldOptions: ["Account Status", "Current Evaluation Phase", "KYC Jurisdiction"],
        opOptions: ["equals (=)", "not equals (!=)"],
        valOptions: ["Active Funded", "Phase 1 (Verification)", "Phase 2 (Funded Stage)"],
      },
    ]);
    toast({
      title: "Condition Added",
      description: "Appended a new top-level filter rule.",
    });
  };

  const handleAddTag = (ruleId: string) => {
    setRules((prev) =>
      prev.map((r) => {
        if (r.id !== ruleId) return r;
        const current = r.tags ?? [];
        const nextTag = AVAILABLE_COUNTRY_TAGS.find((t) => !current.includes(t));
        if (!nextTag) {
          toast({ title: "All Sample Jurisdictions Added", description: "Remove a chip to customize." });
          return r;
        }
        const updated = [...current, nextTag];
        return { ...r, tags: updated, value: updated.map((t) => t.split(" ").pop()).join(", ") };
      })
    );
  };

  const handleRemoveTag = (ruleId: string, tag: string) => {
    setRules((prev) =>
      prev.map((r) => {
        if (r.id !== ruleId) return r;
        const updated = (r.tags ?? []).filter((t) => t !== tag);
        return { ...r, tags: updated, value: updated.map((t) => t.split(" ").pop()).join(", ") };
      })
    );
  };

  const handleSaveSegment = (mode: "draft" | "publish") => {
    const trimmed = segmentName.trim();
    if (!trimmed) {
      toast({
        title: "Segment Name Required",
        description: "Provide a descriptive name before saving.",
        variant: "destructive",
      });
      return;
    }

    const entityLabel: SavedSegment["entity"] = sourceEntity.includes("Account")
      ? "Account"
      : sourceEntity.includes("Order")
      ? "Order"
      : sourceEntity.includes("Payout")
      ? "Payout"
      : "Trader";

    const rulesSummary = `${rules.length + (groupEnabled ? groupRules.length : 0)} rules${groupEnabled ? " (1 grp)" : ""}`;

    if (editingSegmentId) {
      setSavedSegments((prev) =>
        prev.map((s) =>
          s.id === editingSegmentId
            ? {
                ...s,
                name: trimmed,
                description: segmentDesc.trim() || s.description,
                entity: entityLabel,
                rulesSummary,
                logic: topLogic,
                cohortSize: matchedCount,
                lastUsed: "Just now",
                category: segmentCategory,
                visibility: mode === "draft" ? "private" : visibilityScope,
              }
            : s
        )
      );
    } else {
      const created: SavedSegment = {
        id: `seg-${Date.now()}`,
        name: trimmed,
        description: segmentDesc.trim() || "Custom cohort rule built via ClickHouse segmenter",
        entity: entityLabel,
        rulesSummary,
        logic: topLogic,
        cohortSize: matchedCount,
        barPct: Math.max(5, Math.min(95, Math.round((matchedCount / 5000) * 100))),
        barColor: "bg-primary",
        lastUsed: "Just now",
        ownerInitials: "MV",
        ownerBadgeClass: "bg-primary text-primary-foreground",
        ownerName: "Marcus V.",
        sharedCount: mode === "draft" ? 1 : 8,
        category: segmentCategory,
        visibility: mode === "draft" ? "private" : visibilityScope,
      };
      setSavedSegments((prev) => [created, ...prev]);
    }

    recordAudit({
      action: mode === "draft" ? "segmentation.save_draft" : "segmentation.publish",
      entity: "TraderSegment",
      entityId: editingSegmentId ?? undefined,
      summary: `${mode === "draft" ? "Saved draft" : "Published"} segment "${trimmed}" (${matchedCount} traders).`,
    });
    toast({
      title: mode === "draft" ? "Draft Segment Saved" : "Segment Published to Registry",
      description: `"${trimmed}" synced (${matchedCount.toLocaleString()} traders matched).`,
    });
    setEditingSegmentId(null);
    setSo1(false);
  };

  const handleExportRegistryCsv = () => {
    exportToCsv(
      filteredSegments.map((s) => ({
        id: s.id,
        name: s.name,
        entity: s.entity,
        rules: s.rulesSummary,
        logic: s.logic,
        cohortSize: s.cohortSize,
        owner: s.ownerName,
        visibility: s.visibility,
        lastUsed: s.lastUsed,
      })),
      [
        { key: "id", label: "ID" },
        { key: "name", label: "Segment Name" },
        { key: "entity", label: "Entity" },
        { key: "rules", label: "Rules" },
        { key: "logic", label: "Logic" },
        { key: "cohortSize", label: "Cohort Size" },
        { key: "owner", label: "Owner" },
        { key: "visibility", label: "Visibility" },
        { key: "lastUsed", label: "Last Used" },
      ],
      "saved-segments-registry"
    );
    recordAudit({
      action: "segmentation.registry.export",
      entity: "TraderSegment",
      summary: `Exported ${filteredSegments.length} saved segments to CSV.`,
    });
    toast({
      title: "Registry Exported",
      description: `Downloaded ${filteredSegments.length} segment definitions to CSV.`,
    });
  };

  const handleExportCohortTraders = () => {
    exportToCsv(
      sortedTraders.map((t) => ({
        name: t.name,
        email: t.email,
        login: t.login,
        server: t.server,
        winRate: `${t.winRate}%`,
        payouts: t.payouts,
        equity: t.equity,
        compliance: t.compliance,
      })),
      [
        { key: "name", label: "Trader" },
        { key: "email", label: "Email" },
        { key: "login", label: "Login" },
        { key: "server", label: "Server" },
        { key: "winRate", label: "Win Rate" },
        { key: "payouts", label: "Payouts USD" },
        { key: "equity", label: "Equity USD" },
        { key: "compliance", label: "Compliance" },
      ],
      "matched-cohort-traders"
    );
    recordAudit({
      action: "segmentation.cohort.export",
      entity: "TraderCohort",
      summary: `Exported matched cohort roster (${matchedCount} traders, top ${sortedTraders.length} preview rows).`,
    });
    toast({
      title: "Cohort CSV Downloaded",
      description: `Exported matched cohort dataset for "${segmentName}".`,
    });
  };

  const sharedFirmWideCount = savedSegments.filter((s) => s.visibility === "firm-wide").length;
  const largestSegment = savedSegments.reduce(
    (max, cur) => (cur.cohortSize > max.cohortSize ? cur : max),
    savedSegments[0] ?? INITIAL_SAVED_SEGMENTS[0]
  );

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="w-full bg-surface-container-low px-8 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="font-bold uppercase tracking-wider text-tertiary text-[10px] hover:underline"
            >
              Operations Core
            </button>
            <span className="text-muted-foreground/60">/</span>
            <button
              type="button"
              onClick={() => navigate("analytics")}
              className="font-bold uppercase tracking-wider text-tertiary text-[10px] hover:underline"
            >
              Surveillance &amp; Intelligence
            </button>
            <span className="text-muted-foreground/60">/</span>
            <span className="font-bold uppercase tracking-wider text-primary text-[10px]">
              Custom Segmentation Builder
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container font-mono text-[11px] text-on-surface">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
              <span className="text-muted-foreground font-medium">Query Engine:</span>
              <span className="font-semibold text-primary">ClickHouse OLAP</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container font-mono text-[11px] text-on-surface">
              <span className="text-muted-foreground font-medium">Daemon:</span>
              <span className="font-semibold text-on-surface">ACTIVE (0.4ms)</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container font-mono text-[11px] text-on-surface">
              <span className="text-muted-foreground font-medium">Cohort Sync:</span>
              <span className="font-semibold text-on-surface">18,490 Traders</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-primary/10 text-primary font-mono text-[11px] font-bold">
              <span>Cross-View: 100%</span>
            </div>
          </div>
        </div>

        <div className="p-8 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-xl bg-primary flex items-center justify-center shadow-[0_4px_20px_rgba(46,50,48,0.06)] text-primary-foreground shrink-0">
                <PortalIcon name="filter_alt" className="text-3xl" />
              </div>
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl lg:text-3xl font-headline font-bold text-on-surface tracking-tight">
                    Custom Segmentation Builder
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-tertiary-fixed text-on-tertiary-fixed">
                    v2.4 Live
                  </span>
                </div>
                <p className="text-muted-foreground text-sm mt-1 max-w-2xl leading-relaxed">
                  Build reusable trader cohorts with multi-condition rule-based filters, dynamic boolean logic blocks, and real-time live preview.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleResetBuilder}
                className="px-4 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-highest transition-colors flex items-center gap-1.5"
                id="btn-reset"
              >
                <PortalIcon name="restart_alt" className="text-sm" />
                Clear / Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  recordAudit({
                    action: "segmentation.test_in_analytics",
                    entity: "TraderSegment",
                    summary: `Launched Trader Analytics filtered by live segment (${matchedCount} traders).`,
                  });
                  navigate("analytics-traders");
                }}
                className="px-4 py-2.5 rounded-xl bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-highest transition-colors flex items-center gap-1.5"
              >
                <PortalIcon name="open_in_new" className="text-sm" />
                Test in Analytics
              </button>
              <div className="relative inline-flex items-center">
                <button
                  type="button"
                  onClick={handleNewSegment}
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 transition-all flex items-center gap-2 shadow-[0_4px_20px_rgba(46,50,48,0.06)]"
                >
                  <PortalIcon name="add_circle" className="text-sm" />
                  New Segment
                  <PortalIcon name="expand_more" className="text-sm" />
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-low rounded-xl p-5 shadow-[0_4px_20px_rgba(46,50,48,0.06)] relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Saved Segments</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">Registry OK</span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-headline font-bold text-on-surface">{savedSegments.length}</span>
                <span className="text-xs text-muted-foreground font-medium">Defined</span>
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                {sharedFirmWideCount} shared firm-wide · {savedSegments.length - sharedFirmWideCount} restricted/private
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-5 shadow-[0_4px_20px_rgba(46,50,48,0.06)] relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Active Segments</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant">+3 this wk</span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-headline font-bold text-on-surface">
                  {Math.max(1, savedSegments.length - 1)}
                </span>
                <span className="text-xs text-muted-foreground font-medium">In Use</span>
              </div>
              <div className="mt-2 text-xs text-muted-foreground">Applied in BI &amp; Blotter within 30d</div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-5 shadow-[0_4px_20px_rgba(46,50,48,0.06)] relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Avg Cohort Size</span>
                <span className="text-xs text-tertiary font-bold font-mono">7.7%</span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-headline font-bold text-on-surface">
                  {Math.round(
                    savedSegments.reduce((acc, s) => acc + s.cohortSize, 0) / Math.max(1, savedSegments.length)
                  ).toLocaleString()}
                </span>
                <span className="text-xs text-muted-foreground font-medium">Traders</span>
              </div>
              <div className="mt-2 text-xs text-muted-foreground">Normalized active trader base</div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-5 shadow-[0_4px_20px_rgba(46,50,48,0.06)] relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Largest Segment</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container">US+UK L2</span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-headline font-bold text-on-surface">
                  {largestSegment.cohortSize.toLocaleString()}
                </span>
                <span className="text-xs text-muted-foreground font-medium">Accounts</span>
              </div>
              <div className="mt-2 text-xs text-muted-foreground truncate">{largestSegment.name}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 bg-surface-container-low rounded-xl p-6 lg:p-8 shadow-[0_4px_20px_rgba(46,50,48,0.06)] space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-surface-container">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <select
                      value={sourceEntity}
                      onChange={(e) => setSourceEntity(e.target.value)}
                      className="appearance-none bg-surface-container-lowest text-on-surface text-xs font-bold py-2 ps-3.5 pe-8 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                    >
                      <option>Source Entity: Trader (Profiles &amp; Behavioral)</option>
                      <option>Source Entity: Account (Risk &amp; Drawdown)</option>
                      <option>Source Entity: Payout (Ledgers &amp; Approval)</option>
                      <option>Source Entity: Order (Executions &amp; Routing)</option>
                    </select>
                    <PortalIcon name="expand_more" className="absolute end-2 top-2 text-sm text-muted-foreground pointer-events-none" />
                  </div>
                  <div className="flex items-center rounded-lg p-0.5 bg-surface-container">
                    <button
                      type="button"
                      onClick={() => setTopLogic("AND")}
                      className={`px-3 py-1.5 rounded-md text-xs transition-all ${
                        topLogic === "AND" ? "font-bold bg-primary text-primary-foreground shadow-sm" : "font-medium text-muted-foreground hover:text-on-surface"
                      }`}
                    >
                      Match ALL (AND)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTopLogic("OR")}
                      className={`px-3 py-1.5 rounded-md text-xs transition-all ${
                        topLogic === "OR" ? "font-bold bg-primary text-primary-foreground shadow-sm" : "font-medium text-muted-foreground hover:text-on-surface"
                      }`}
                    >
                      Match ANY (OR)
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleValidateSyntax}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                  >
                    Validate Syntax
                  </button>
                  <button
                    type="button"
                    className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 shadow-sm transition-all flex items-center gap-1.5"
                    onClick={() => setSo1(true)}
                  >
                    <PortalIcon name="save" className="text-sm" />
                    Save Segment
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {rules.map((rule, idx) => (
                  <div
                    key={rule.id}
                    className="flex flex-col md:flex-row md:items-center gap-2.5 p-3.5 rounded-xl bg-surface-container-lowest shadow-sm hover:shadow transition-shadow"
                  >
                    <div className="w-16 shrink-0">
                      <span className="inline-block px-2 py-1 rounded bg-secondary-container text-on-secondary-container text-[11px] font-mono font-bold uppercase text-center w-full">
                        {idx === 0 ? "WHERE" : topLogic}
                      </span>
                    </div>
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="relative">
                        <select
                          value={rule.field}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((r) => (r.id === rule.id ? { ...r, field: e.target.value } : r))
                            )
                          }
                          className="w-full bg-surface text-xs font-semibold rounded-lg px-3 py-2 text-on-surface appearance-none focus:outline-none focus:ring-1 focus:ring-primary"
                        >
                          {(rule.fieldOptions ?? [rule.field]).map((opt) => (
                            <option key={opt}>{opt}</option>
                          ))}
                        </select>
                        <PortalIcon name="unfold_more" className="absolute end-2 top-2 text-xs text-muted-foreground pointer-events-none" />
                      </div>
                      <div className="relative">
                        <select
                          value={rule.operator}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((r) => (r.id === rule.id ? { ...r, operator: e.target.value } : r))
                            )
                          }
                          className="w-full bg-surface text-xs font-semibold rounded-lg px-3 py-2 text-on-surface appearance-none focus:outline-none focus:ring-1 focus:ring-primary"
                        >
                          {(rule.opOptions ?? [rule.operator]).map((opt) => (
                            <option key={opt}>{opt}</option>
                          ))}
                        </select>
                        <PortalIcon name="unfold_more" className="absolute end-2 top-2 text-xs text-muted-foreground pointer-events-none" />
                      </div>
                      {rule.kind === "tags" ? (
                        <div className="flex items-center flex-wrap gap-1.5 bg-surface rounded-lg p-1.5">
                          {(rule.tags ?? []).map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container text-xs font-medium text-on-surface"
                            >
                              {tag}
                              <button
                                type="button"
                                onClick={() => handleRemoveTag(rule.id, tag)}
                                className="hover:text-error text-[10px]"
                              >
                                ✕
                              </button>
                            </span>
                          ))}
                          <button
                            type="button"
                            onClick={() => handleAddTag(rule.id)}
                            className="text-[11px] text-tertiary cursor-pointer hover:underline ps-1 font-medium"
                          >
                            + Add...
                          </button>
                        </div>
                      ) : rule.kind === "select" ? (
                        <div className="relative">
                          <select
                            value={rule.value}
                            onChange={(e) =>
                              setRules((prev) =>
                                prev.map((r) => (r.id === rule.id ? { ...r, value: e.target.value } : r))
                              )
                            }
                            className="w-full bg-surface text-xs font-semibold rounded-lg px-3 py-2 text-on-surface appearance-none focus:outline-none focus:ring-1 focus:ring-primary"
                          >
                            {(rule.valOptions ?? [rule.value]).map((opt) => (
                              <option key={opt}>{opt}</option>
                            ))}
                          </select>
                          <PortalIcon name="unfold_more" className="absolute end-2 top-2 text-xs text-muted-foreground pointer-events-none" />
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={rule.value}
                          onChange={(e) =>
                            setRules((prev) =>
                              prev.map((r) => (r.id === rule.id ? { ...r, value: e.target.value } : r))
                            )
                          }
                          className="w-full bg-surface text-xs font-mono font-bold rounded-lg px-3 py-2 text-primary focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRules((prev) => prev.filter((r) => r.id !== rule.id));
                        toast({ title: "Rule Removed", description: `Removed ${rule.field} filter condition.` });
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:text-error hover:bg-error-container/20 transition-colors self-end md:self-center shrink-0"
                    >
                      <PortalIcon name="delete" className="text-base" />
                    </button>
                  </div>
                ))}

                {groupEnabled && (
                  <div className="p-4 rounded-xl bg-surface-container space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-primary text-primary-foreground text-[10px] font-mono font-bold tracking-wide">
                          GROUP
                        </span>
                        <span className="text-xs font-bold text-on-surface">
                          {topLogic} (Group: Performance Thresholds)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center rounded-lg p-0.5 bg-surface-container-high">
                          <button
                            type="button"
                            onClick={() => setGroupLogic("AND")}
                            className={`px-2 py-1 rounded text-[11px] ${
                              groupLogic === "AND" ? "font-bold bg-primary text-primary-foreground" : "font-medium text-muted-foreground"
                            }`}
                          >
                            ALL (AND)
                          </button>
                          <button
                            type="button"
                            onClick={() => setGroupLogic("OR")}
                            className={`px-2 py-1 rounded text-[11px] ${
                              groupLogic === "OR" ? "font-bold bg-primary text-primary-foreground" : "font-medium text-muted-foreground"
                            }`}
                          >
                            ANY (OR)
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setGroupEnabled(false);
                            toast({ title: "Rule Group Removed", description: "Nested performance threshold group removed." });
                          }}
                          className="text-xs text-error hover:underline font-medium"
                        >
                          Remove Group
                        </button>
                      </div>
                    </div>

                    {groupRules.map((gr, idx) => (
                      <div key={gr.id} className="flex flex-col md:flex-row md:items-center gap-2.5 p-3 rounded-lg bg-surface-container-lowest">
                        <div className="w-16 shrink-0">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase text-center w-full ${
                              idx === 0
                                ? "bg-surface-container text-muted-foreground"
                                : "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                            }`}
                          >
                            {idx === 0 ? "WHERE" : groupLogic}
                          </span>
                        </div>
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            className="w-full bg-surface text-xs font-semibold rounded-lg px-3 py-1.5 text-on-surface focus:outline-none"
                            type="text"
                            value={gr.field}
                            onChange={(e) =>
                              setGroupRules((prev) =>
                                prev.map((item) => (item.id === gr.id ? { ...item, field: e.target.value } : item))
                              )
                            }
                          />
                          <select
                            value={gr.operator}
                            onChange={(e) =>
                              setGroupRules((prev) =>
                                prev.map((item) => (item.id === gr.id ? { ...item, operator: e.target.value } : item))
                              )
                            }
                            className="w-full bg-surface text-xs font-semibold rounded-lg px-3 py-1.5 text-on-surface focus:outline-none"
                          >
                            <option>greater than (&gt;)</option>
                            <option>greater or equal (&gt;=)</option>
                            <option>equals (=)</option>
                          </select>
                          <div className="relative">
                            <input
                              className="w-full bg-surface text-xs font-mono font-bold rounded-lg px-3 py-1.5 text-primary focus:outline-none focus:ring-1 focus:ring-primary"
                              type="text"
                              value={gr.value}
                              onChange={(e) =>
                                setGroupRules((prev) =>
                                  prev.map((item) => (item.id === gr.id ? { ...item, value: e.target.value } : item))
                                )
                              }
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setGroupRules((prev) => prev.filter((item) => item.id !== gr.id))}
                          className="w-7 h-7 rounded flex items-center justify-center text-outline hover:text-error transition-colors shrink-0"
                        >
                          <PortalIcon name="close" className="text-sm" />
                        </button>
                      </div>
                    ))}

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setGroupRules((prev) => [
                            ...prev,
                            {
                              id: `grule-${Date.now()}`,
                              field: "Profit Factor",
                              operator: "greater than (>)",
                              value: "1.65",
                            },
                          ])
                        }
                        className="text-xs text-primary font-bold hover:underline inline-flex items-center gap-1"
                      >
                        <PortalIcon name="add" className="text-sm" />
                        Add Rule to Group
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleAddRule}
                    className="px-3.5 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-highest transition-colors flex items-center gap-1.5"
                  >
                    <PortalIcon name="add" className="text-base" />
                    Add Rule
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGroupEnabled(true);
                      if (groupRules.length === 0) setGroupRules(INITIAL_GROUP_RULES);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-bold hover:bg-surface-container-highest transition-colors flex items-center gap-1.5"
                  >
                    <PortalIcon name="create_new_folder" className="text-base" />
                    Add Rule Group
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-muted-foreground">Dialect: ClickHouse SQL</span>
                </div>
              </div>

              <div className="bg-surface-container-highest/60 rounded-xl p-3.5 font-mono text-xs text-on-surface-variant break-all leading-relaxed">
                <span className="text-primary font-bold me-1.5">SQL WHERE</span>
                {generatedSql}
              </div>
            </div>

            <div className="lg:col-span-4 bg-surface-container-low rounded-xl p-6 shadow-[0_4px_20px_rgba(46,50,48,0.06)] space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-surface-container">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-headline font-bold text-on-surface">Live Cohort Preview</h2>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-primary animate-ping"></span>
                  <span className="text-[11px] font-mono font-bold text-primary">SYNCHRONIZED (14ms)</span>
                </div>
              </div>

              <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-3">
                <div className="flex items-baseline justify-between">
                  <div>
                    <div className="text-4xl font-headline font-extrabold text-primary">
                      {matchedCount.toLocaleString()}
                    </div>
                    <div className="text-xs text-muted-foreground font-medium mt-0.5">Matching Traders Qualified</div>
                  </div>
                  <div className="text-end">
                    <span className="text-xs font-mono font-bold text-on-surface">{matchedPct}%</span>
                    <div className="text-[11px] text-muted-foreground">of 18,490 active</div>
                  </div>
                </div>
                <div className="w-full bg-surface-container rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-primary h-2 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, Number(matchedPct))}%` }}
                  ></div>
                </div>
                <div className="pt-2 grid grid-cols-3 gap-2 border-t border-surface-container text-center">
                  <div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">Avg Win Rate</div>
                    <div className="text-xs font-mono font-bold text-primary mt-0.5">64.2%</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">Avg P&amp;L</div>
                    <div className="text-xs font-mono font-bold text-primary mt-0.5">+$14,820</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-muted-foreground">Avg Equity</div>
                    <div className="text-xs font-mono font-bold text-on-surface mt-0.5">$108.4k</div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  <span>Sample Real-time Matches</span>
                  <span className="text-[11px] font-normal lowercase">top 5 preview</span>
                </div>
                <div className="space-y-2">
                  {MATCHED_TRADERS.slice(0, 5).map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => setSo0(true)}
                      className="w-full text-start p-3 rounded-lg bg-surface-container-lowest hover:bg-surface-container transition-colors flex items-center justify-between gap-3 shadow-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-surface-container-high flex items-center justify-center text-xs font-bold text-on-surface shrink-0">
                          {tr.initials}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-on-surface truncate flex items-center gap-1.5">
                            {tr.name}
                            <span className="text-[10px]">{tr.flag}</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate">{tr.passAgo}</div>
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <div className="text-xs font-mono font-bold text-primary">
                          +${tr.payouts.toLocaleString()}
                        </div>
                        <div className="text-[10px] text-muted-foreground">{tr.deskLabel}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="w-full py-3 rounded-xl bg-surface-container hover:bg-surface-container-highest text-on-surface text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                onClick={() => setSo0(true)}
              >
                View Full List ({matchedCount.toLocaleString()} Traders)
                <PortalIcon name="arrow_outward" className="text-sm" />
              </button>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-6 lg:p-8 shadow-[0_4px_20px_rgba(46,50,48,0.06)] space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-headline font-bold text-on-surface">Saved Segments Registry</h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary-container text-on-secondary-container">
                  {savedSegments.length} Configured
                </span>
              </div>
              <div className="flex items-center gap-3">
                <div className="relative">
                  <PortalIcon name="search" className="absolute start-2.5 top-2 text-xs text-muted-foreground" />
                  <input
                    value={segmentSearch}
                    onChange={(e) => {
                      setSegmentSearch(e.target.value);
                      setRegistryPage(1);
                    }}
                    className="ps-8 pe-3 py-1.5 rounded-lg bg-surface-container-lowest text-xs text-on-surface placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary w-48 sm:w-64"
                    placeholder="Filter saved segments..."
                    type="text"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleExportRegistryCsv}
                  className="px-3.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-highest text-on-surface text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <PortalIcon name="download" className="text-sm" />
                  Export CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="text-[11px] uppercase font-bold text-muted-foreground border-b border-surface-container">
                    <th className="pb-3 pe-4 font-semibold">Name &amp; Description</th>
                    <th className="pb-3 px-3 font-semibold">Entity</th>
                    <th className="pb-3 px-3 font-semibold">Rules</th>
                    <th className="pb-3 px-3 font-semibold">Logic</th>
                    <th className="pb-3 px-3 font-semibold">Cohort Size</th>
                    <th className="pb-3 px-3 font-semibold">Last Used</th>
                    <th className="pb-3 px-3 font-semibold">Owner &amp; Sharing</th>
                    <th className="pb-3 ps-3 font-semibold text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {pagedSegments.map((seg) => (
                    <tr key={seg.id} className="hover:bg-surface-container/40 transition-colors">
                      <td className="py-3.5 pe-4">
                        <div className="font-bold text-on-surface">{seg.name}</div>
                        <div className="text-[11px] text-muted-foreground">{seg.description}</div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-surface-container text-on-surface">
                          {seg.entity}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-muted-foreground font-mono">{seg.rulesSummary}</td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            seg.logic === "AND"
                              ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                              : "bg-secondary-container text-on-secondary-container"
                          }`}
                        >
                          {seg.logic === "AND" ? "ALL (AND)" : "ANY (OR)"}
                        </span>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-mono font-bold text-on-surface">{seg.cohortSize.toLocaleString()}</div>
                        <div className="w-16 bg-surface-container-highest rounded-full h-1 mt-1">
                          <div className={`${seg.barColor} h-1 rounded-full`} style={{ width: `${seg.barPct}%` }}></div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-muted-foreground">{seg.lastUsed}</td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-5 h-5 rounded-full text-[9px] flex items-center justify-center font-bold ${seg.ownerBadgeClass}`}
                          >
                            {seg.ownerInitials}
                          </span>
                          <span className="text-on-surface font-medium">{seg.ownerName}</span>
                          <span className="text-muted-foreground text-[11px]">
                            · {seg.visibility === "private" ? "Private" : `Shared (${seg.sharedCount})`}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 ps-3 text-end">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              recordAudit({
                                action: "segmentation.apply_blotter",
                                entity: "TraderSegment",
                                entityId: seg.id,
                                summary: `Applied segment "${seg.name}" to Trading Blotter.`,
                              });
                              toast({
                                title: "Applied to Blotter",
                                description: `Opening accounts filtered by "${seg.name}".`,
                              });
                              navigate("trading-accounts");
                            }}
                            className="w-7 h-7 rounded hover:bg-surface-container flex items-center justify-center text-primary"
                            title="Apply in Blotter"
                          >
                            <PortalIcon name="bolt" className="text-sm" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSegmentId(seg.id);
                              setSegmentName(seg.name);
                              setSegmentDesc(seg.description);
                              setSegmentCategory(seg.category);
                              setVisibilityScope(seg.visibility);
                              setTopLogic(seg.logic);
                              setSo1(true);
                            }}
                            className="w-7 h-7 rounded hover:bg-surface-container flex items-center justify-center text-muted-foreground"
                            title="Edit"
                          >
                            <PortalIcon name="edit" className="text-sm" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const copy: SavedSegment = {
                                ...seg,
                                id: `seg-${Date.now()}`,
                                name: `${seg.name} (Copy)`,
                                lastUsed: "Just now",
                              };
                              setSavedSegments((prev) => [copy, ...prev]);
                              recordAudit({
                                action: "segmentation.duplicate",
                                entity: "TraderSegment",
                                entityId: seg.id,
                                summary: `Duplicated segment "${seg.name}".`,
                              });
                              toast({ title: "Segment Duplicated", description: `Created "${copy.name}".` });
                            }}
                            className="w-7 h-7 rounded hover:bg-surface-container flex items-center justify-center text-muted-foreground"
                            title="Duplicate"
                          >
                            <PortalIcon name="content_copy" className="text-sm" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSavedSegments((prev) => prev.filter((item) => item.id !== seg.id));
                              recordAudit({
                                action: "segmentation.delete",
                                entity: "TraderSegment",
                                entityId: seg.id,
                                severity: "warning",
                                summary: `Deleted saved segment "${seg.name}".`,
                              });
                              toast({ title: "Segment Deleted", description: `Removed "${seg.name}" from registry.` });
                            }}
                            className="w-7 h-7 rounded hover:bg-surface-container flex items-center justify-center text-error"
                            title="Delete"
                          >
                            <PortalIcon name="delete" className="text-sm" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-surface-container text-xs text-muted-foreground">
              <div>
                Showing {filteredSegments.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} to{" "}
                {Math.min(currentPage * pageSize, filteredSegments.length)} of {filteredSegments.length} segments
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setRegistryPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded bg-surface-container text-muted-foreground hover:text-on-surface disabled:opacity-40"
                >
                  Previous
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setRegistryPage(p)}
                    className={`px-2.5 py-1 rounded ${
                      p === currentPage
                        ? "bg-primary text-primary-foreground font-bold"
                        : "bg-surface-container text-muted-foreground hover:text-on-surface"
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setRegistryPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded bg-surface-container text-muted-foreground hover:text-on-surface disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          <div className="pb-12 pt-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-[11px] font-mono text-outline">
            <div>SEC Rule 17a-4 / MiFID II RTS 25 Segmentation Engine</div>
            <div className="flex flex-wrap items-center gap-4">
              <span>Cache Invalidation Latency: 0.8ms</span>
              <span>•</span>
              <span>SHA-256 Checksum: 0x8a91f2c4</span>
              <span>•</span>
              <span>Cluster: LDN-01A (Primary)</span>
            </div>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          aria-labelledby="drawerTitle"
          aria-modal="true"
          className="fixed inset-0 z-50 overflow-hidden flex justify-end"
          id="cohortDrawerContainer"
          role="dialog"
        >
          <div
            className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-[2px] transition-opacity duration-300"
            id="drawerBackdrop"
            onClick={() => setSo0(false)}
          ></div>
          <div
            className="relative w-full max-w-[840px] bg-[#fcfbf9] text-on-surface shadow-2xl flex flex-col h-full z-10 animate-in slide-in-from-right duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-8 pt-6 pb-5 bg-surface-container-low/70">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-3">
                    <span className="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold tracking-wider uppercase bg-surface-container-highest text-tertiary">
                      COHORT AUDIT // LIVE REAL-TIME QUERY MEMBERSHIP
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-primary font-semibold">
                      <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                      <span>LIVE SYNC (14ms) · CLICKHOUSE OLAP</span>
                    </div>
                  </div>
                  <h2 className="text-2xl font-headline font-bold text-on-surface tracking-tight truncate" id="drawerTitle">
                    Matching Traders — {segmentName}
                  </h2>
                  <p className="text-xs text-on-surface-variant leading-relaxed max-w-2xl">
                    Full roster of <span className="font-bold text-on-surface">{matchedCount.toLocaleString()} qualified traders</span> matching active predicate:{" "}
                    <span className="font-mono text-[11px] text-tertiary">{generatedSql}</span>
                  </p>
                </div>
                <button
                  aria-label="Close drawer"
                  className="p-2 rounded-xl bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors focus:outline-none"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-3.5 mt-5">
                <div className="p-3.5 rounded-xl bg-surface-container shadow-sm flex flex-col justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">Total Matching</span>
                  <div className="mt-1">
                    <span className="text-xl font-headline font-bold text-on-surface">{matchedCount.toLocaleString()}</span>
                    <span className="text-[11px] text-primary font-medium block">{matchedPct}% active roster</span>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container shadow-sm flex flex-col justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">Combined Equity</span>
                  <div className="mt-1">
                    <span className="text-xl font-headline font-bold text-on-surface">$135.28M</span>
                    <span className="text-[11px] text-on-surface-variant font-mono block">Avg $108.4k / acct</span>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container shadow-sm flex flex-col justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">Aggregate 30d P&amp;L</span>
                  <div className="mt-1">
                    <span className="text-xl font-headline font-bold text-primary">+$18.49M</span>
                    <span className="text-[11px] text-on-surface-variant font-mono block">64.2% avg win rate</span>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container shadow-sm flex flex-col justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">Risk Flag Profile</span>
                  <div className="mt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xl font-headline font-bold text-on-surface">0</span>
                      <span className="text-xs text-on-surface-variant font-medium">Crit</span>
                      <span className="text-sm font-bold text-tertiary">/ 3</span>
                      <span className="text-[11px] text-tertiary font-medium">Caut</span>
                    </div>
                    <span className="text-[11px] text-primary font-medium block">Clean compliance</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-8 py-3.5 bg-surface-container/60 flex items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <PortalIcon name="search" className="absolute start-3 top-2.5 text-[18px] text-on-surface-variant" />
                <input
                  value={traderSearch}
                  onChange={(e) => setTraderSearch(e.target.value)}
                  className="w-full ps-9 pe-3 py-2 bg-surface-container-lowest rounded-xl text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                  placeholder="Search matched traders by name, login, email..."
                  type="text"
                />
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <select
                    value={traderSort}
                    onChange={(e) => setTraderSort(e.target.value as "date" | "pnl" | "winrate" | "equity")}
                    className="appearance-none ps-3 pe-8 py-2 bg-surface-container-lowest text-xs font-semibold text-on-surface rounded-xl shadow-sm focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                  >
                    <option value="date">Sort by: Phase 2 Pass Date (Newest)</option>
                    <option value="pnl">Sort by: Highest Net P&amp;L</option>
                    <option value="winrate">Sort by: Highest Win Rate</option>
                    <option value="equity">Sort by: Largest Balance/Equity</option>
                  </select>
                  <PortalIcon name="unfold_more" className="absolute end-2.5 top-2.5 text-[16px] text-on-surface-variant pointer-events-none" />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBulkTagged((prev) => !prev);
                    recordAudit({
                      action: "segmentation.bulk_tag",
                      entity: "TraderCohort",
                      summary: `Applied tag "${segmentName}" to ${sortedTraders.length} previewed cohort traders.`,
                    });
                    toast({
                      title: bulkTagged ? "Cohort Tag Removed" : "Bulk Tag Applied",
                      description: `${sortedTraders.length} matched accounts ${bulkTagged ? "untagged" : "tagged in CRM"}.`,
                    });
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors shadow-sm"
                >
                  <PortalIcon name="label" className="text-[16px] text-tertiary" />
                  <span>{bulkTagged ? "Tagged" : "Bulk Tag"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCohortTraders}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors shadow-sm"
                >
                  <PortalIcon name="download" className="text-[16px] text-primary" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-4 space-y-1">
              <table className="w-full text-start">
                <thead>
                  <tr className="text-[11px] font-mono uppercase tracking-wider text-on-surface-variant bg-surface-container-low/50 rounded-lg">
                    <th className="py-2.5 ps-3.5 pe-2 rounded-s-lg font-bold">Trader &amp; Country</th>
                    <th className="py-2.5 px-2 font-bold">Platform / Login</th>
                    <th className="py-2.5 px-2 font-bold">P2 Pass</th>
                    <th className="py-2.5 px-2 font-bold text-end">Win Rate</th>
                    <th className="py-2.5 px-2 font-bold text-end">Payouts</th>
                    <th className="py-2.5 px-2 font-bold text-end">Equity</th>
                    <th className="py-2.5 px-3 font-bold text-center">Compliance</th>
                    <th className="py-2.5 pe-3.5 ps-2 text-end rounded-e-lg font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="text-xs">
                  {sortedTraders.map((tr) => (
                    <tr
                      key={tr.id}
                      className={`hover:bg-surface-container transition-colors group ${tr.cautionRow ? "bg-tertiary-fixed/15" : ""}`}
                    >
                      <td className="py-3 ps-3.5 pe-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-[11px] ${tr.avatarBg}`}
                          >
                            {tr.initials}
                          </div>
                          <div>
                            <div className="font-bold text-on-surface flex items-center gap-1.5">
                              <span>{tr.name}</span>
                              <span className="text-xs">{tr.flag}</span>
                            </div>
                            <span className="text-[10px] text-on-surface-variant font-mono">{tr.email}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2 font-mono text-[11px] text-on-surface">
                        <div className="font-semibold">{tr.login}</div>
                        <span className="text-[10px] text-on-surface-variant">{tr.server}</span>
                      </td>
                      <td className="py-3 px-2 text-[11px] text-on-surface-variant whitespace-nowrap">
                        <span className="text-primary font-semibold">{tr.passAgo}</span>
                        <span className="block text-[10px] text-tertiary">{tr.passDate}</span>
                      </td>
                      <td className="py-3 px-2 text-end font-mono font-bold text-on-surface">{tr.winRate.toFixed(1)}%</td>
                      <td className="py-3 px-2 text-end font-mono font-bold text-primary">
                        ${tr.payouts.toLocaleString()}
                      </td>
                      <td className="py-3 px-2 text-end font-mono font-bold text-on-surface">
                        ${tr.equity.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${tr.complianceClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${tr.dotClass}`}></span>
                          {tr.compliance}
                        </span>
                      </td>
                      <td className="py-3 pe-3.5 ps-2 text-end">
                        <button
                          type="button"
                          onClick={() => {
                            recordAudit({
                              action: "segmentation.inspect_trader",
                              entity: "Trader",
                              entityId: tr.login,
                              summary: `Opened Trader Detail from segment cohort for ${tr.name} (${tr.login}).`,
                            });
                            setSo0(false);
                            navigate("trader-detail");
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:text-primary-foreground-fixed-variant transition-colors p-1 rounded hover:bg-surface-container-high"
                        >
                          <span>Inspect</span>
                          <PortalIcon name="arrow_outward" className="text-[13px]" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-8 py-3 bg-surface-container-low/70 flex items-center justify-between text-xs text-on-surface-variant">
              <div>
                <span>
                  Showing <strong className="text-on-surface font-mono">1–{sortedTraders.length}</strong> of{" "}
                  <strong className="text-on-surface font-mono">{matchedCount.toLocaleString()}</strong> matching traders
                </span>
                <span className="text-tertiary ms-2 font-mono font-semibold">· Page {sheetPage} of 156</span>
              </div>
              <div className="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  disabled={sheetPage <= 1}
                  onClick={() => setSheetPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg bg-surface-container-highest text-on-surface-variant disabled:opacity-50 font-medium"
                >
                  Prev
                </button>
                {[1, 2, 3].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setSheetPage(p)}
                    className={`px-2.5 py-1 rounded-lg ${
                      sheetPage === p
                        ? "bg-primary text-primary-foreground font-bold shadow-sm"
                        : "bg-surface-container hover:bg-surface-container-high text-on-surface font-medium"
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <span className="px-1 text-on-surface-variant">...</span>
                <button
                  type="button"
                  onClick={() => setSheetPage(156)}
                  className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-medium"
                >
                  156
                </button>
                <button
                  type="button"
                  onClick={() => setSheetPage((p) => Math.min(156, p + 1))}
                  className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold"
                >
                  Next
                </button>
              </div>
            </div>

            <div className="px-8 py-4 bg-surface-container-low flex items-center justify-between shadow-[0_-4px_20px_rgba(46,50,48,0.04)]">
              <button
                type="button"
                className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface transition-colors"
                onClick={() => setSo0(false)}
              >
                Close Sheet
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-secondary-container text-on-secondary-container hover:bg-surface-container-highest text-xs font-bold transition-colors"
                  onClick={() => {
                    recordAudit({
                      action: "segmentation.apply_to_blotter",
                      entity: "TraderCohort",
                      summary: `Applied live cohort (${matchedCount} traders) to Trading Blotter.`,
                    });
                    setSo0(false);
                    toast({
                      title: "Cohort Applied to Blotter",
                      description: `Routing to Trading Accounts with ${matchedCount.toLocaleString()} matched traders.`,
                    });
                    navigate("trading-accounts");
                  }}
                >
                  <PortalIcon name="bolt" className="text-[16px] text-tertiary" />
                  <span>Apply Segment to Blotter</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground hover:text-primary-foreground-container text-xs font-bold transition-all shadow-md active:scale-95"
                  onClick={handleExportCohortTraders}
                >
                  <PortalIcon name="file_download" className="text-[17px]" />
                  <span>Export Full Cohort ({matchedCount.toLocaleString()} CSV)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 bg-stone-900/40 backdrop-blur-[2px] z-50 transition-opacity duration-300"
          id="segment-modal-scrim"
          onClick={() => setSo1(false)}
        >
          <div
            className="fixed top-0 end-0 h-full w-full max-w-[720px] bg-[#fcfbf9] shadow-[0_4px_30px_rgba(46,50,48,0.18)] z-50 flex flex-col justify-between overflow-hidden"
            id="segment-modal-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-8 pt-7 pb-5 bg-[#fcfbf9] shrink-0">
              <div className="flex items-center justify-between gap-4 mb-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-tertiary font-bold">
                    Segmentation Engine // Cohort Definition Spec
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[11px] font-mono font-bold tracking-tight">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                    READY TO PERSIST // {matchedCount.toLocaleString()} TRADERS
                  </span>
                </div>
                <button
                  type="button"
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-all flex items-center justify-center shrink-0"
                  id="close-drawer-btn"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="space-y-1">
                <h2 className="text-2xl font-headline font-bold tracking-tight text-on-surface">
                  {editingSegmentId ? "Update Cohort Segment" : "Save Cohort Segment"}
                </h2>
                <p className="text-xs text-on-surface-variant leading-relaxed max-w-xl">
                  Save this filtered cohort configuration into the shared firm registry to use across blotters, risk alerts, and automated scheduled exports.
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-2 space-y-6">
              <div className="p-4 rounded-xl bg-surface-container-low shadow-[0_4px_20px_rgba(46,50,48,0.06)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                    <PortalIcon name="data_exploration" className="text-primary text-[16px]" />
                    Active Cohort Telemetry
                  </span>
                  <span className="text-[11px] font-mono text-primary font-bold">LIVE CACHE VERIFIED</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="p-3 rounded-lg bg-surface-container-lowest">
                    <div className="text-[10px] uppercase font-mono text-tertiary font-medium">Rules / Depth</div>
                    <div className="text-xs font-bold text-on-surface mt-0.5">
                      {rules.length + (groupEnabled ? groupRules.length : 0)} Rules
                    </div>
                    <div className="text-[10px] text-on-surface-variant">
                      {groupEnabled ? "1 Nested Group" : "Flat Predicate"}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest">
                    <div className="text-[10px] uppercase font-mono text-tertiary font-medium">Target Entity</div>
                    <div className="text-xs font-bold text-on-surface mt-0.5">
                      {sourceEntity.replace("Source Entity: ", "").split(" ")[0]} Profile
                    </div>
                    <div className="text-[10px] text-on-surface-variant">Behavioral + KYC</div>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest">
                    <div className="text-[10px] uppercase font-mono text-tertiary font-medium">Matched Pool</div>
                    <div className="text-xs font-bold text-primary mt-0.5">{matchedCount.toLocaleString()} Traders</div>
                    <div className="text-[10px] text-on-surface-variant">{matchedPct}% of 18,490</div>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest">
                    <div className="text-[10px] uppercase font-mono text-tertiary font-medium">Engine Scan</div>
                    <div className="text-xs font-bold text-on-surface mt-0.5">14ms latency</div>
                    <div className="text-[10px] text-on-surface-variant">ClickHouse OLAP</div>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1.5" htmlFor="segment-name">
                    Segment Name
                    <span className="text-error font-mono">*</span>
                  </label>
                  <div className="relative">
                    <input
                      value={segmentName}
                      onChange={(e) => setSegmentName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs font-semibold text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container transition-all"
                      id="segment-name"
                      type="text"
                    />
                    <span className="absolute end-3 top-2.5 text-[11px] font-mono text-tertiary font-medium">
                      ID: {editingSegmentId ?? "auto_gen"}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1.5" htmlFor="segment-category">
                      Category &amp; Operational Domain
                      <span className="text-error font-mono">*</span>
                    </label>
                    <div className="relative">
                      <select
                        value={segmentCategory}
                        onChange={(e) => setSegmentCategory(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:bg-surface-container appearance-none transition-all pe-9 font-medium"
                        id="segment-category"
                      >
                        <option value="milestones">Milestone &amp; Retention</option>
                        <option value="high-risk">High-Risk Surveillance</option>
                        <option value="geography">Geographic Cohorts</option>
                        <option value="styles">Scalpers &amp; High-Frequency Styles</option>
                        <option value="payouts">Pending Milestone Approvals</option>
                      </select>
                      <PortalIcon name="expand_more" className="absolute end-2.5 top-2.5 text-on-surface-variant pointer-events-none text-[18px]" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1.5" htmlFor="retention-ttl">
                      Cohort Evaluation Cadence
                    </label>
                    <div className="relative">
                      <select
                        value={retentionTtl}
                        onChange={(e) => setRetentionTtl(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface focus:outline-none focus:bg-surface-container appearance-none transition-all pe-9 font-medium"
                        id="retention-ttl"
                      >
                        <option value="realtime">Continuous Real-time (CDC Streams)</option>
                        <option value="hourly">Hourly Rollup (Standard)</option>
                        <option value="daily">Daily EOD Snapshot (21:00 UTC)</option>
                        <option value="static">Freeze Snapshot (Immutable Cohort)</option>
                      </select>
                      <PortalIcon name="schedule" className="absolute end-2.5 top-2.5 text-on-surface-variant pointer-events-none text-[18px]" />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-on-surface" htmlFor="segment-desc">
                      Description &amp; Operational Purpose
                    </label>
                    <span className="text-[11px] font-mono text-on-surface-variant">
                      {segmentDesc.length} / 300 chars
                    </span>
                  </div>
                  <textarea
                    value={segmentDesc}
                    maxLength={300}
                    onChange={(e) => setSegmentDesc(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container transition-all leading-relaxed resize-none"
                    id="segment-desc"
                    rows={3}
                  />
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <label className="block text-xs font-bold text-on-surface">Access Scope &amp; Permission Boundary</label>
                <div className="space-y-2.5">
                  <label
                    className={`flex items-start gap-3.5 p-3.5 rounded-xl cursor-pointer transition-all hover:bg-surface-container-high group ${
                      visibilityScope === "firm-wide" ? "bg-surface-container" : "bg-surface-container-low"
                    }`}
                  >
                    <div className="pt-0.5">
                      <input
                        checked={visibilityScope === "firm-wide"}
                        onChange={() => setVisibilityScope("firm-wide")}
                        className="w-4 h-4 text-primary accent-primary cursor-pointer"
                        name="visibility-scope"
                        type="radio"
                      />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-on-surface">Shared Firm-Wide (All Operations Desks)</span>
                        <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[10px] font-mono font-bold">
                          RECOMMENDED
                        </span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant mt-0.5 leading-normal">
                        Visible to Risk Operations, Analytics, Live Blotters, and Executive members across London, New York, and Singapore centers.
                      </p>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3.5 p-3.5 rounded-xl cursor-pointer transition-all hover:bg-surface-container group ${
                      visibilityScope === "desk-group" ? "bg-surface-container" : "bg-surface-container-low"
                    }`}
                  >
                    <div className="pt-0.5">
                      <input
                        checked={visibilityScope === "desk-group"}
                        onChange={() => setVisibilityScope("desk-group")}
                        className="w-4 h-4 text-primary accent-primary cursor-pointer"
                        name="visibility-scope"
                        type="radio"
                      />
                    </div>
                    <div className="flex-1">
                      <span className="text-xs font-bold text-on-surface">Restricted Desk Group</span>
                      <p className="text-[11px] text-on-surface-variant mt-0.5 leading-normal">
                        Limit access specifically to selected departments (e.g. Risk Surveillance &amp; Compliance Audit units only).
                      </p>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3.5 p-3.5 rounded-xl cursor-pointer transition-all hover:bg-surface-container group ${
                      visibilityScope === "private" ? "bg-surface-container" : "bg-surface-container-low"
                    }`}
                  >
                    <div className="pt-0.5">
                      <input
                        checked={visibilityScope === "private"}
                        onChange={() => setVisibilityScope("private")}
                        className="w-4 h-4 text-primary accent-primary cursor-pointer"
                        name="visibility-scope"
                        type="radio"
                      />
                    </div>
                    <div className="flex-1">
                      <span className="text-xs font-bold text-on-surface">Private Workspace (Marcus Vance only)</span>
                      <p className="text-[11px] text-on-surface-variant mt-0.5 leading-normal">
                        Restricted to your personal operator profile. Other team members cannot view, query, or attach exports to this cohort.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <label className="block text-xs font-bold text-on-surface">Automation &amp; Blotter Integrations</label>
                <div className="space-y-2">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-low">
                    <div className="space-y-0.5 max-w-[480px]">
                      <span className="text-xs font-semibold text-on-surface block">Make default filter in Trader Analytics</span>
                      <span className="text-[11px] text-on-surface-variant block">
                        Automatically applies this cohort view whenever launching the Analytics &amp; BI module.
                      </span>
                    </div>
                    <button
                      aria-checked={defaultAnalyticsFilter}
                      onClick={() => setDefaultAnalyticsFilter((v) => !v)}
                      className={`toggle-switch relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                        defaultAnalyticsFilter ? "bg-primary" : "bg-surface-dim"
                      }`}
                      role="switch"
                      type="button"
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white transition duration-200 ease-in-out self-center ${
                          defaultAnalyticsFilter ? "translate-x-6" : "translate-x-1"
                        }`}
                      ></span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-low">
                    <div className="space-y-0.5 max-w-[480px]">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-on-surface">Auto-subscribe to Daily Milestone Export</span>
                        <span className="px-1.5 py-0.2 rounded bg-secondary-container text-on-secondary-container text-[10px] font-mono">
                          06:00 UTC
                        </span>
                      </div>
                      <span className="text-[11px] text-on-surface-variant block">
                        Generates CSV / Parquet snapshot delivery straight to S3 bucket{" "}
                        <code className="font-mono text-[10px] text-tertiary">terra-data-lake/milestones/</code>.
                      </span>
                    </div>
                    <button
                      aria-checked={autoSubscribeExport}
                      onClick={() => setAutoSubscribeExport((v) => !v)}
                      className={`toggle-switch relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                        autoSubscribeExport ? "bg-primary" : "bg-surface-dim"
                      }`}
                      role="switch"
                      type="button"
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white transition duration-200 ease-in-out self-center ${
                          autoSubscribeExport ? "translate-x-6" : "translate-x-1"
                        }`}
                      ></span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-low">
                    <div className="space-y-0.5 max-w-[480px]">
                      <span className="text-xs font-semibold text-on-surface block">
                        Track real-time cohort membership delta alerts
                      </span>
                      <span className="text-[11px] text-on-surface-variant block">
                        Broadcasts event webhook whenever an account transitions in or out of this criteria boundary.
                      </span>
                    </div>
                    <button
                      aria-checked={deltaAlerts}
                      onClick={() => setDeltaAlerts((v) => !v)}
                      className={`toggle-switch relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                        deltaAlerts ? "bg-primary" : "bg-surface-dim"
                      }`}
                      role="switch"
                      type="button"
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white transition duration-200 ease-in-out self-center ${
                          deltaAlerts ? "translate-x-6" : "translate-x-1"
                        }`}
                      ></span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-secondary-container text-on-secondary-container flex items-start gap-3 text-xs leading-relaxed">
                <PortalIcon name="info" className="text-tertiary text-[20px] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <span className="font-bold text-on-surface block">Registry Immutability &amp; Cascade Notice</span>
                  <p className="text-[11px] text-on-secondary-container">
                    This segment will receive a unique immutable hash (<span className="font-mono font-bold text-on-surface">0x8f2a1b9c</span>). Modifications to this definition will automatically cascade to{" "}
                    <span className="font-bold text-on-surface">2 active scheduled exports</span> and{" "}
                    <span className="font-bold text-on-surface">1 BI executive dashboard</span> without interrupting stream subscribers.
                  </p>
                </div>
              </div>
              <div className="h-4"></div>
            </div>

            <div className="px-8 py-4 bg-[#fcfbf9] shrink-0 flex items-center justify-between gap-4">
              <button
                type="button"
                className="px-5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface transition-all flex items-center gap-1.5"
                id="cancel-action-btn"
                onClick={() => setSo1(false)}
              >
                <PortalIcon name="close" className="text-[16px]" />
                Cancel
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-xl bg-secondary-container hover:bg-surface-container-high text-on-secondary-container text-xs font-bold transition-all"
                  id="save-draft-btn"
                  onClick={() => handleSaveSegment("draft")}
                >
                  Save as Draft / Private
                </button>
                <button
                  type="button"
                  className="px-6 py-2.5 rounded-xl bg-primary hover:bg-[#3d6749] text-primary-foreground text-xs font-bold shadow-[0_4px_20px_rgba(46,50,48,0.06)] hover:shadow-md transition-all flex items-center gap-2"
                  id="publish-segment-btn"
                  onClick={() => handleSaveSegment("publish")}
                >
                  <span>Save &amp; Publish Segment</span>
                  <PortalIcon name="check_circle" className="text-[18px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
