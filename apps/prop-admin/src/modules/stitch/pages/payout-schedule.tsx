"use client";

/**
 * Payout Schedule — Stitch conversion (view-id: `payout-schedule`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

interface ScheduleItem {
  id: string;
  name: string;
  subtitle: string;
  frequency: string;
  scheduleDay: string;
  executionUtc: string;
  methods: string[];
  extraMethods?: string;
  minTicket: string;
  capLabel: string;
  status: "Active" | "Paused";
  lastRunTitle: string;
  lastRunSub: string;
  nextRunTitle: string;
  nextRunSub: string;
  readyPayouts: number;
  grossValue: string;
  fallbackBehavior: "next_day" | "escrow";
}

interface BlackoutWindow {
  id: string;
  name: string;
  icon: string;
  iconTone: "error" | "tertiary";
  startUtc: string;
  endUtc: string;
  duration: string;
  affected: string;
  reason: string;
  status: "Past" | "Upcoming";
}

const INITIAL_SCHEDULES: ScheduleItem[] = [
  {
    id: "sch-crypto-daily",
    name: "Global Daily Crypto Sweep",
    subtitle: "High-speed ERC20 / TRC20 / Polygon ledger vault",
    frequency: "Daily",
    scheduleDay: "Every Day",
    executionUtc: "18:00 UTC",
    methods: ["USDT", "USDC"],
    extraMethods: "+1 rail",
    minTicket: "Min $100",
    capLabel: "Max 250 txns",
    status: "Active",
    lastRunTitle: "Yesterday, 18:00 UTC",
    lastRunSub: "Cleared 42/42 (100%)",
    nextRunTitle: "In 3h 22m",
    nextRunSub: "Today, 18:00 UTC",
    readyPayouts: 18,
    grossValue: "$142,850.00",
    fallbackBehavior: "next_day",
  },
  {
    id: "sch-sepa-midday",
    name: "European SEPA Mid-Day",
    subtitle: "Eurozone TARGET2 clearing corridor (EUR)",
    frequency: "Twice Weekly",
    scheduleDay: "Tue & Fri",
    executionUtc: "12:00 UTC",
    methods: ["SEPA", "Instant"],
    minTicket: "Min €250",
    capLabel: "Max 150 txns",
    status: "Active",
    lastRunTitle: "Today, 12:00 UTC",
    lastRunSub: "Cleared 18/18 (100%)",
    nextRunTitle: "In 2 days",
    nextRunSub: "Fri, May 30 · 12:00 UTC",
    readyPayouts: 12,
    grossValue: "$84,200.00",
    fallbackBehavior: "next_day",
  },
  {
    id: "sch-swift-weekly",
    name: "Bi-Weekly Institutional Wire",
    subtitle: "Global cross-border Fedwire / CHAPS clearing",
    frequency: "Weekly",
    scheduleDay: "Every Friday",
    executionUtc: "15:30 UTC",
    methods: ["SWIFT", "CHAPS"],
    minTicket: "Min $2,000",
    capLabel: "Max 60 txns",
    status: "Active",
    lastRunTitle: "May 23, 15:30 UTC",
    lastRunSub: "Cleared 11/11 (100%)",
    nextRunTitle: "In 2 days",
    nextRunSub: "Fri, May 30 · 15:30 UTC",
    readyPayouts: 9,
    grossValue: "$196,400.00",
    fallbackBehavior: "next_day",
  },
  {
    id: "sch-vip-monthly",
    name: "Monthly VIP Ledger Clear",
    subtitle: "High-watermark accounts over $50k profit allocation",
    frequency: "Monthly",
    scheduleDay: "Last Friday",
    executionUtc: "19:00 UTC",
    methods: ["All Rails"],
    minTicket: "Min $10,000",
    capLabel: "No Cap",
    status: "Active",
    lastRunTitle: "Apr 25, 19:00 UTC",
    lastRunSub: "Cleared 8/8 (100%)",
    nextRunTitle: "In 2 days",
    nextRunSub: "Fri, May 30 · 19:00 UTC",
    readyPayouts: 6,
    grossValue: "$315,000.00",
    fallbackBehavior: "escrow",
  },
  {
    id: "sch-wise-b2b",
    name: "Wise Direct B2B Multi-Currency",
    subtitle: "GBP / AUD / CAD direct local banking integration",
    frequency: "Twice Weekly",
    scheduleDay: "Mon & Thu",
    executionUtc: "14:00 UTC",
    methods: ["Wise"],
    minTicket: "Min $100",
    capLabel: "Max 200 txns",
    status: "Paused",
    lastRunTitle: "May 19, 14:00 UTC",
    lastRunSub: "Cleared 24/24",
    nextRunTitle: "Scheduler Paused",
    nextRunSub: "Awaiting API refresh",
    readyPayouts: 14,
    grossValue: "$48,900.00",
    fallbackBehavior: "escrow",
  },
  {
    id: "sch-apac-fast",
    name: "APAC Regional Fast-Clear",
    subtitle: "SGD FAST / AUD OSKO local clearing batch",
    frequency: "Daily",
    scheduleDay: "Every Day",
    executionUtc: "06:00 UTC",
    methods: ["Local Rail"],
    minTicket: "Min $50",
    capLabel: "Max 100 txns",
    status: "Paused",
    lastRunTitle: "May 15, 06:00 UTC",
    lastRunSub: "Cleared 9/9",
    nextRunTitle: "Scheduler Paused",
    nextRunSub: "Under review",
    readyPayouts: 5,
    grossValue: "$14,150.00",
    fallbackBehavior: "next_day",
  },
];

const INITIAL_BLACKOUTS: BlackoutWindow[] = [
  {
    id: "blk-uk-spring",
    name: "UK & EU Spring Bank Holiday",
    icon: "account_balance",
    iconTone: "error",
    startUtc: "May 26, 2025 · 00:00",
    endUtc: "May 26, 2025 · 23:59",
    duration: "24 Hours",
    affected: "SEPA & SWIFT Only (3)",
    reason: "TARGET2 & CHAPS interbank clearing closed",
    status: "Past",
  },
  {
    id: "blk-tron-hsm",
    name: "Tron HSM Vault Firmware Patch",
    icon: "security_update_warning",
    iconTone: "tertiary",
    startUtc: "Jun 04, 2025 · 02:00",
    endUtc: "Jun 04, 2025 · 08:00",
    duration: "6 Hours",
    affected: "Crypto Sweeps Only (1)",
    reason: "Scheduled HSM multi-sig node reboot",
    status: "Upcoming",
  },
  {
    id: "blk-us-july4",
    name: "US Independence Day Clearing Holiday",
    icon: "flag",
    iconTone: "error",
    startUtc: "Jul 04, 2025 · 00:00",
    endUtc: "Jul 04, 2025 · 23:59",
    duration: "24 Hours",
    affected: "All 6 Schedules",
    reason: "Federal Reserve Fedwire & ACH offline",
    status: "Upcoming",
  },
];

const DEFAULT_NOTICE_TEXT =
  "Automated payouts are cleared every Tuesday and Friday at 14:00 UTC, with daily crypto sweeps at 18:00 UTC. Expected settlement: T+1 business day for crypto, T+2 for bank wire. Next available clearing window: Friday, May 30 at 14:00 UTC.";

interface CalendarMonthSpec {
  label: string;
  offsetDays: number; // leading blank days from previous month
  prevDays: number[];
  daysInMonth: number;
  monthShort: string;
  todayDay?: number;
  eventsByDay: Record<number, { text: string; tone: "primary" | "neutral" | "tertiary" | "holiday" }>;
}

const CALENDAR_MONTHS: CalendarMonthSpec[] = [
  {
    label: "April 2025",
    offsetDays: 1,
    prevDays: [31],
    daysInMonth: 30,
    monthShort: "Apr",
    eventsByDay: {
      4: { text: "Wire Dispatch 15:30", tone: "neutral" },
      11: { text: "2 Runs: SEPA & Wire", tone: "neutral" },
      18: { text: "Good Friday (Holiday)", tone: "holiday" },
      21: { text: "Easter Monday (Holiday)", tone: "holiday" },
      25: { text: "VIP Monthly Ledger", tone: "tertiary" },
    },
  },
  {
    label: "May 2025",
    offsetDays: 3,
    prevDays: [28, 29, 30],
    daysInMonth: 31,
    monthShort: "May",
    todayDay: 28,
    eventsByDay: {
      1: { text: "Crypto 18:00", tone: "primary" },
      2: { text: "2 Runs: SEPA & Wire", tone: "neutral" },
      5: { text: "UK Early Bank Holiday", tone: "holiday" },
      6: { text: "High Vol Post-Holiday", tone: "tertiary" },
      7: { text: "Daily Crypto 18:00", tone: "primary" },
      8: { text: "Daily Crypto 18:00", tone: "primary" },
      9: { text: "Bi-Weekly Wire Batch", tone: "neutral" },
      12: { text: "Crypto 18:00", tone: "primary" },
      13: { text: "SEPA Mid-Day (12:00)", tone: "neutral" },
      14: { text: "Crypto 18:00", tone: "primary" },
      15: { text: "Mid-Month VIP Clear", tone: "tertiary" },
      16: { text: "Institutional Wire Run", tone: "neutral" },
      19: { text: "Crypto 18:00", tone: "primary" },
      20: { text: "SEPA & Crypto Runs", tone: "neutral" },
      21: { text: "Crypto 18:00", tone: "primary" },
      22: { text: "Crypto 18:00", tone: "primary" },
      23: { text: "Wire Dispatch 15:30", tone: "neutral" },
      26: { text: "Spring Bank Holiday", tone: "holiday" },
      27: { text: "Accumulated Catchup", tone: "tertiary" },
      28: { text: "Crypto Sweep 18:00", tone: "primary" },
      29: { text: "Daily Crypto 18:00", tone: "primary" },
      30: { text: "VIP Monthly Ledger", tone: "tertiary" },
    },
  },
  {
    label: "June 2025",
    offsetDays: 6,
    prevDays: [26, 27, 28, 29, 30, 31],
    daysInMonth: 30,
    monthShort: "Jun",
    eventsByDay: {
      4: { text: "Tron HSM Patch (02-08h)", tone: "holiday" },
      6: { text: "SEPA & Wire Runs", tone: "neutral" },
      13: { text: "Bi-Weekly Wire Batch", tone: "neutral" },
      19: { text: "Juneteenth US Wire Off", tone: "holiday" },
      27: { text: "VIP Monthly Ledger", tone: "tertiary" },
    },
  },
];

export function PayoutScheduleStitchPage() {
  const { navigate } = usePlatform();
  const [schedules, setSchedules] = React.useState<ScheduleItem[]>(INITIAL_SCHEDULES);
  const [blackouts, setBlackouts] = React.useState<BlackoutWindow[]>(INITIAL_BLACKOUTS);
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "paused">("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [monthIdx, setMonthIdx] = React.useState(1); // May 2025
  const [selectedDayLabel, setSelectedDayLabel] = React.useState<string>("May 28, 2025");

  // Configure Settlement Schedule Drawer
  const [scheduleSheetOpen, setScheduleSheetOpen] = React.useState(false);
  const [editingScheduleId, setEditingScheduleId] = React.useState<string | null>(null);
  const [schName, setSchName] = React.useState("Executive Tier On-Demand Liquidity");
  const [schFreq, setSchFreq] = React.useState("Twice Weekly");
  const [schDay, setSchDay] = React.useState("Tue & Fri");
  const [schTime, setSchTime] = React.useState("14:00 UTC");
  const [schCorridors, setSchCorridors] = React.useState<string[]>(["USDT", "SEPA", "SWIFT"]);
  const [schMinTicket, setSchMinTicket] = React.useState("250.00");
  const [schMaxTickets, setSchMaxTickets] = React.useState("500");
  const [schFallback, setSchFallback] = React.useState<"next_day" | "escrow">("next_day");

  // Run Now Immediate Execution AlertDialog
  const [runNowTarget, setRunNowTarget] = React.useState<ScheduleItem | "ALL_DUE" | null>(null);
  const [executionReason, setExecutionReason] = React.useState("maintenance");

  // Blackout Window Modal
  const [blackoutModalOpen, setBlackoutModalOpen] = React.useState(false);
  const [editingBlackoutId, setEditingBlackoutId] = React.useState<string | null>(null);
  const [blkName, setBlkName] = React.useState("");
  const [blkStart, setBlkStart] = React.useState("Jun 19, 2025 · 00:00");
  const [blkEnd, setBlkEnd] = React.useState("Jun 19, 2025 · 23:59");
  const [blkDuration, setBlkDuration] = React.useState("24 Hours");
  const [blkAffected, setBlkAffected] = React.useState("SWIFT & Fedwire (2)");
  const [blkReason, setBlkReason] = React.useState("");

  // Portal Notice State
  const [noticeText, setNoticeText] = React.useState(DEFAULT_NOTICE_TEXT);
  const [showBlackoutBanner, setShowBlackoutBanner] = React.useState(true);

  useEscapeKey(scheduleSheetOpen || Boolean(runNowTarget) || blackoutModalOpen, () => {
    if (runNowTarget) setRunNowTarget(null);
    else if (blackoutModalOpen) setBlackoutModalOpen(false);
    else setScheduleSheetOpen(false);
  });

  const activeCount = schedules.filter((s) => s.status === "Active").length;
  const pausedCount = schedules.filter((s) => s.status === "Paused").length;
  const livePct = Math.round((activeCount / Math.max(1, schedules.length)) * 100);

  const filteredSchedules = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schedules.filter((s) => {
      if (statusFilter === "active" && s.status !== "Active") return false;
      if (statusFilter === "paused" && s.status !== "Paused") return false;
      if (q) {
        return (
          s.name.toLowerCase().includes(q) ||
          s.subtitle.toLowerCase().includes(q) ||
          s.methods.join(" ").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [schedules, statusFilter, searchQuery]);

  const monthSpec = CALENDAR_MONTHS[monthIdx];

  const openCreateSchedule = () => {
    setEditingScheduleId(null);
    setSchName("Executive Tier On-Demand Liquidity");
    setSchFreq("Twice Weekly");
    setSchDay("Tue & Fri");
    setSchTime("14:00 UTC");
    setSchCorridors(["USDT", "SEPA", "SWIFT"]);
    setSchMinTicket("250.00");
    setSchMaxTickets("500");
    setSchFallback("next_day");
    setScheduleSheetOpen(true);
  };

  const openEditSchedule = (item: ScheduleItem) => {
    setEditingScheduleId(item.id);
    setSchName(item.name);
    setSchFreq(item.frequency);
    setSchDay(item.scheduleDay);
    setSchTime(item.executionUtc);
    setSchCorridors(item.methods);
    setSchMinTicket(item.minTicket.replace(/^Min\s+[$€]?/, ""));
    setSchMaxTickets(item.capLabel.replace(/^Max\s+/, "").replace(/\s+txns$/, ""));
    setSchFallback(item.fallbackBehavior);
    setScheduleSheetOpen(true);
  };

  const toggleCorridor = (code: string) => {
    setSchCorridors((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code]
    );
  };

  const handleSaveSchedule = () => {
    if (!schName.trim()) {
      toast({
        title: "Schedule name required",
        description: "Enter a descriptive settlement schedule name.",
        variant: "destructive",
      });
      return;
    }

    if (editingScheduleId) {
      setSchedules((prev) =>
        prev.map((item) =>
          item.id === editingScheduleId
            ? {
                ...item,
                name: schName.trim(),
                frequency: schFreq,
                scheduleDay: schDay,
                executionUtc: schTime,
                methods: schCorridors,
                minTicket: `Min $${schMinTicket}`,
                capLabel: schMaxTickets === "No Cap" ? "No Cap" : `Max ${schMaxTickets} txns`,
                fallbackBehavior: schFallback,
              }
            : item
        )
      );
      recordAudit({
        action: "payout_schedule.update",
        entityType: "payout_schedule",
        entityId: editingScheduleId,
        reason: `Updated schedule ${schName.trim()} (${schFreq} @ ${schTime})`,
      });
      toast({ title: `Updated ${schName.trim()}`, description: `${schFreq} at ${schTime}` });
    } else {
      const created: ScheduleItem = {
        id: `sch-${Date.now()}`,
        name: schName.trim(),
        subtitle: `Configured multi-rail batch (${schCorridors.join(" / ")})`,
        frequency: schFreq,
        scheduleDay: schDay,
        executionUtc: schTime,
        methods: schCorridors,
        minTicket: `Min $${schMinTicket}`,
        capLabel: `Max ${schMaxTickets} txns`,
        status: "Active",
        lastRunTitle: "Newly Created",
        lastRunSub: "Awaiting first window",
        nextRunTitle: "Scheduled Next",
        nextRunSub: `${schDay} · ${schTime}`,
        readyPayouts: 7,
        grossValue: "$38,400.00",
        fallbackBehavior: schFallback,
      };
      setSchedules((prev) => [created, ...prev]);
      recordAudit({
        action: "payout_schedule.create",
        entityType: "payout_schedule",
        entityId: created.id,
        reason: `Created automated batch schedule ${created.name}`,
      });
      toast({ title: `Created ${created.name}`, description: `Automated dispatch scheduled (${schFreq}).` });
    }
    setScheduleSheetOpen(false);
  };

  const handleToggleScheduleStatus = (item: ScheduleItem) => {
    const nextStatus = item.status === "Active" ? "Paused" : "Active";
    setSchedules((prev) =>
      prev.map((s) =>
        s.id === item.id
          ? {
              ...s,
              status: nextStatus,
              nextRunTitle: nextStatus === "Active" ? "In 4h 10m" : "Scheduler Paused",
              nextRunSub: nextStatus === "Active" ? `Next · ${s.executionUtc}` : "Paused by operator",
            }
          : s
      )
    );
    recordAudit({
      action: `payout_schedule.${nextStatus.toLowerCase()}`,
      entityType: "payout_schedule",
      entityId: item.id,
      reason: `${nextStatus === "Paused" ? "Paused" : "Resumed"} schedule ${item.name}`,
    });
    toast({
      title: `${item.name} ${nextStatus === "Paused" ? "paused" : "resumed"}`,
      description: nextStatus === "Active" ? "Cron trigger restored." : "Automated cron suspended.",
    });
  };

  const handleDeleteSchedule = (item: ScheduleItem) => {
    setSchedules((prev) => prev.filter((s) => s.id !== item.id));
    recordAudit({
      action: "payout_schedule.delete",
      entityType: "payout_schedule",
      entityId: item.id,
      reason: `Deleted payout schedule ${item.name}`,
    });
    toast({
      title: `Removed ${item.name}`,
      description: "Schedule removed from clearing rotation.",
    });
  };

  const handleConfirmExecuteBatch = () => {
    if (!runNowTarget) return;
    if (runNowTarget === "ALL_DUE") {
      const activeTotal = schedules
        .filter((s) => s.status === "Active")
        .reduce((sum, s) => sum + s.readyPayouts, 0);
      setSchedules((prev) =>
        prev.map((s) =>
          s.status === "Active"
            ? { ...s, lastRunTitle: "Just now (Manual)", lastRunSub: `Dispatched ${s.readyPayouts} tickets` }
            : s
        )
      );
      recordAudit({
        action: "payout_schedule.run_all_due",
        entityType: "payout_schedule",
        entityId: "all-due",
        reason: `Executed immediate manual settlement across active schedules (${activeTotal} tickets) · reason=${executionReason}`,
      });
      toast({
        title: `Dispatched ${activeTotal} due payouts`,
        description: "Multi-sig payload packets transmitted to settlement rails.",
      });
    } else {
      setSchedules((prev) =>
        prev.map((s) =>
          s.id === runNowTarget.id
            ? {
                ...s,
                lastRunTitle: "Just now (Manual)",
                lastRunSub: `Cleared ${s.readyPayouts}/${s.readyPayouts} (100%)`,
              }
            : s
        )
      );
      recordAudit({
        action: "payout_schedule.run_immediate",
        entityType: "payout_schedule",
        entityId: runNowTarget.id,
        reason: `Manual immediate execution of ${runNowTarget.name} (${runNowTarget.readyPayouts} payouts) · reason=${executionReason}`,
      });
      toast({
        title: `Executed ${runNowTarget.name}`,
        description: `${runNowTarget.readyPayouts} payouts (${runNowTarget.grossValue}) dispatched immediately.`,
      });
    }
    setRunNowTarget(null);
  };

  const openCreateBlackout = () => {
    setEditingBlackoutId(null);
    setBlkName("");
    setBlkStart("Jun 19, 2025 · 00:00");
    setBlkEnd("Jun 19, 2025 · 23:59");
    setBlkDuration("24 Hours");
    setBlkAffected("All 6 Schedules");
    setBlkReason("Federal Reserve Juneteenth Bank Holiday");
    setBlackoutModalOpen(true);
  };

  const openEditBlackout = (blk: BlackoutWindow) => {
    setEditingBlackoutId(blk.id);
    setBlkName(blk.name);
    setBlkStart(blk.startUtc);
    setBlkEnd(blk.endUtc);
    setBlkDuration(blk.duration);
    setBlkAffected(blk.affected);
    setBlkReason(blk.reason);
    setBlackoutModalOpen(true);
  };

  const handleSaveBlackout = () => {
    if (!blkName.trim()) {
      toast({
        title: "Window name required",
        description: "Provide a holiday or maintenance blackout title.",
        variant: "destructive",
      });
      return;
    }
    if (editingBlackoutId) {
      setBlackouts((prev) =>
        prev.map((b) =>
          b.id === editingBlackoutId
            ? {
                ...b,
                name: blkName.trim(),
                startUtc: blkStart,
                endUtc: blkEnd,
                duration: blkDuration,
                affected: blkAffected,
                reason: blkReason,
              }
            : b
        )
      );
      toast({ title: `Updated blackout "${blkName.trim()}"` });
    } else {
      const created: BlackoutWindow = {
        id: `blk-${Date.now()}`,
        name: blkName.trim(),
        icon: "event_busy",
        iconTone: "error",
        startUtc: blkStart,
        endUtc: blkEnd,
        duration: blkDuration,
        affected: blkAffected,
        reason: blkReason || "Interbank clearing closed",
        status: "Upcoming",
      };
      setBlackouts((prev) => [...prev, created]);
      recordAudit({
        action: "payout_blackout.create",
        entityType: "payout_schedule",
        entityId: created.id,
        reason: `Added blackout window ${created.name} (${created.startUtc})`,
      });
      toast({ title: `Added blackout "${created.name}"`, description: `${created.startUtc} (${created.duration})` });
    }
    setBlackoutModalOpen(false);
  };

  const handleDeleteBlackout = (blk: BlackoutWindow) => {
    setBlackouts((prev) => prev.filter((b) => b.id !== blk.id));
    recordAudit({
      action: "payout_blackout.delete",
      entityType: "payout_schedule",
      entityId: blk.id,
      reason: `Removed blackout window ${blk.name}`,
    });
    toast({ title: `Deleted "${blk.name}"` });
  };

  const insertNoticeToken = (token: string) => {
    setNoticeText((prev) => `${prev.trimEnd()} ${token}`);
    toast({ title: `Inserted ${token}`, description: "Live trader notice preview updated." });
  };

  const handleSaveNotice = () => {
    recordAudit({
      action: "payout_notice.save",
      entityType: "payout_schedule",
      entityId: "trader-portal-notice",
      reason: `Published updated trader settlement notice (${showBlackoutBanner ? "with" : "without"} blackout alert banner)`,
    });
    toast({
      title: "Settlement notice published",
      description: "Live Trader Terminal payout forms updated.",
    });
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="p-8 space-y-8 max-w-7xl mx-auto w-full">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-1">
            <div className="flex items-center gap-2 text-[11px] tracking-wide font-medium text-muted-foreground uppercase">
              <button
                type="button"
                onClick={() => navigate("overview")}
                className="hover:text-on-surface cursor-pointer uppercase"
              >
                OPERATIONS CORE
              </button>
              <span className="text-muted-foreground/60">/</span>
              <button
                type="button"
                onClick={() => navigate("payouts")}
                className="hover:text-on-surface cursor-pointer uppercase"
              >
                PAYOUTS
              </button>
              <span className="text-muted-foreground/60">/</span>
              <span className="text-primary font-bold">PAYOUT SCHEDULE</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-primary-container/20 text-on-surface text-[11px] font-semibold">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                <span>AUTOMATED SETTLEMENT DISPATCH ENGINE</span>
                <span className="text-muted-foreground/60">•</span>
                <span className="text-primary uppercase">ACTIVE</span>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-[11px] text-muted-foreground font-medium">
                <PortalIcon name="verified" className="text-[14px] text-tertiary" />
                SOX 404 / SEC RULE 17A-4 SETTLEMENT COMPLIANCE
              </div>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 bg-surface-container-lowest p-6 rounded-xl shadow-sm">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <PortalIcon name="schedule" className="text-[24px]" />
                </div>
                <h1 className="font-headline font-bold text-2xl tracking-tight text-on-surface">
                  Payout Schedule
                </h1>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed ps-13">
                Configure automated batch payout windows, blackout dates (bank holidays, maintenance), and trader-facing settlement expectations across institutional corridors.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={openCreateBlackout}
                className="px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center gap-2 transition-all"
              >
                <PortalIcon name="event_busy" className="text-[18px] text-error" />
                + Add Blackout Window
              </button>
              <button
                type="button"
                onClick={openCreateSchedule}
                className="px-4 py-2.5 rounded-lg bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-semibold flex items-center gap-2 shadow-sm transition-all"
              >
                <PortalIcon name="add" className="text-[18px]" />
                + Add Schedule
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm space-y-2 relative overflow-hidden group hover:shadow-md transition-all">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                <span>Active Schedules</span>
                <PortalIcon name="calendar_month" className="text-[18px] text-primary" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline font-bold text-2xl text-on-surface">{activeCount} Active</span>
                <span className="text-xs text-muted-foreground font-normal">({schedules.length} configured)</span>
              </div>
              <div className="pt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="text-tertiary font-medium">{pausedCount} schedules currently paused</span>
                <span className="text-primary font-semibold">{livePct}% Live</span>
              </div>
              <div className="w-full bg-surface-container h-1 rounded-full overflow-hidden">
                <div className="bg-primary h-full rounded-full" style={{ width: `${livePct}%` }}></div>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm space-y-2 relative overflow-hidden group hover:shadow-md transition-all">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                <span>Next Automated Run</span>
                <PortalIcon name="forward_media" className="text-[18px] text-tertiary" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline font-bold text-2xl text-on-surface">18:00 UTC</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary-container/20 text-primary">
                  in 3h 22m
                </span>
              </div>
              <div className="pt-1 text-[11px] text-on-surface font-medium truncate">
                USDT &amp; Crypto Fast-Track Batch
              </div>
              <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span>Corridor: Multi-chain Fireblocks</span>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm space-y-2 relative overflow-hidden group hover:shadow-md transition-all">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                <span>Blackout Windows</span>
                <PortalIcon name="beach_access" className="text-[18px] text-muted-foreground" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline font-bold text-2xl text-on-surface">
                  {blackouts.length} Configured
                </span>
                <span className="text-xs text-muted-foreground font-normal">Active calendar</span>
              </div>
              <div className="pt-1 text-[11px] text-muted-foreground font-medium truncate">
                Next:{" "}
                <span className="text-on-surface font-semibold">
                  {blackouts.find((b) => b.status === "Upcoming")?.name ?? "None upcoming"}
                </span>
              </div>
              <div className="text-[11px] text-error flex items-center gap-1">
                <PortalIcon name="notification_important" className="text-[13px]" />
                <span>Settlements defer to T+1</span>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-surface-container-lowest shadow-sm space-y-2 relative overflow-hidden group hover:shadow-md transition-all">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                <span>Avg Settlement Window</span>
                <PortalIcon name="speed" className="text-[18px] text-primary" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-headline font-bold text-2xl text-on-surface">T+1 Business Day</span>
              </div>
              <div className="pt-1 text-[11px] text-muted-foreground flex items-center justify-between">
                <span className="text-primary font-semibold">98.4% within SLA</span>
                <span className="text-muted-foreground">Target: 95.0%</span>
              </div>
              <div className="w-full bg-surface-container h-1 rounded-full overflow-hidden">
                <div className="bg-primary h-full rounded-full" style={{ width: "98.4%" }}></div>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
            <div className="p-6 bg-surface-container-low flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-surface-container-highest flex items-center justify-center text-on-surface">
                  <PortalIcon name="calendar_today" className="text-[20px]" />
                </div>
                <div>
                  <h2 className="font-headline font-semibold text-base text-on-surface">
                    Interactive Settlement &amp; Batch Calendar
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Selected Day: <strong className="text-on-surface">{selectedDayLabel}</strong> · Visual clearing timelines and interbank holidays
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center bg-surface-container rounded-lg p-1">
                  <button
                    type="button"
                    disabled={monthIdx === 0}
                    onClick={() => setMonthIdx((m) => Math.max(0, m - 1))}
                    className="p-1 rounded text-muted-foreground hover:text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-40"
                    title="Previous Month"
                  >
                    <PortalIcon name="chevron_left" className="text-[18px]" />
                  </button>
                  <span className="px-3 text-xs font-bold text-on-surface font-headline">{monthSpec.label}</span>
                  <button
                    type="button"
                    disabled={monthIdx === CALENDAR_MONTHS.length - 1}
                    onClick={() => setMonthIdx((m) => Math.min(CALENDAR_MONTHS.length - 1, m + 1))}
                    className="p-1 rounded text-muted-foreground hover:text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-40"
                    title="Next Month"
                  >
                    <PortalIcon name="chevron_right" className="text-[18px]" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMonthIdx(1);
                    setSelectedDayLabel("May 28, 2025");
                  }}
                  className="px-2.5 py-1.5 bg-surface-container hover:bg-surface-container-high text-xs font-semibold rounded-lg text-muted-foreground transition-colors"
                >
                  Today
                </button>
              </div>
            </div>

            <div className="px-6 py-2.5 bg-surface-container-lowest flex flex-wrap items-center justify-between gap-3 text-[11px] text-muted-foreground">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-primary"></span>
                  <span>Batch Run Scheduled</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-2 rounded bg-error/30"></span>
                  <span>Blackout / Bank Holiday</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-tertiary"></span>
                  <span>High Velocity Window</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary/20 flex items-center justify-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                  </span>
                  <span className="font-medium text-on-surface">Today (May 28)</span>
                </div>
              </div>
              <div className="text-[10px] text-muted-foreground">
                Displaying London &amp; European Banking Calendars (TARGET2)
              </div>
            </div>

            <div className="p-6">
              <div className="grid grid-cols-7 gap-2 mb-2 text-center text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                <div className="py-1">Mon</div>
                <div className="py-1">Tue</div>
                <div className="py-1">Wed</div>
                <div className="py-1">Thu</div>
                <div className="py-1">Fri</div>
                <div className="py-1">Sat</div>
                <div className="py-1">Sun</div>
              </div>
              <div className="grid grid-cols-7 gap-2">
                {monthSpec.prevDays.map((d) => (
                  <div
                    key={`prev-${d}`}
                    className="min-h-[96px] p-2 rounded-lg bg-surface-container/30 opacity-40 text-xs"
                  >
                    <span className="font-medium">{d}</span>
                  </div>
                ))}
                {Array.from({ length: monthSpec.daysInMonth }, (_, i) => i + 1).map((day) => {
                  const colIdx = (monthSpec.offsetDays + day - 1) % 7;
                  const isWeekend = colIdx === 5 || colIdx === 6;
                  const ev = monthSpec.eventsByDay[day];
                  const isToday = monthSpec.todayDay === day;
                  const dayLabel = `${monthSpec.monthShort} ${day}, 2025`;
                  const isSelected = selectedDayLabel === dayLabel;

                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => {
                        setSelectedDayLabel(dayLabel);
                        if (ev) {
                          toast({ title: dayLabel, description: ev.text });
                        }
                      }}
                      className={`text-left min-h-[96px] p-2 rounded-lg flex flex-col justify-between transition-colors ${
                        ev?.tone === "holiday"
                          ? "bg-error-container/20 hover:bg-error-container/30"
                          : isToday
                          ? "bg-primary-container/25 shadow-sm ring-2 ring-primary"
                          : isWeekend
                          ? "bg-surface-container/40 text-muted-foreground hover:bg-surface-container/70"
                          : "bg-surface-container-low hover:bg-surface-container"
                      } ${isSelected && !isToday ? "ring-2 ring-tertiary" : ""}`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-xs font-semibold ${
                            ev?.tone === "holiday" ? "text-error font-bold" : "text-on-surface"
                          }`}
                        >
                          {day}
                        </span>
                        {isToday ? (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground font-bold tracking-wide uppercase">
                            Today
                          </span>
                        ) : ev?.tone === "holiday" ? (
                          <span className="text-[9px] font-bold px-1 rounded bg-error/10 text-error">
                            HOLIDAY
                          </span>
                        ) : day === 1 ? (
                          <span className="text-[10px] text-muted-foreground">{monthSpec.monthShort}</span>
                        ) : null}
                      </div>

                      {ev ? (
                        <div
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium truncate w-full ${
                            ev.tone === "holiday"
                              ? "text-error font-semibold"
                              : ev.tone === "tertiary"
                              ? "bg-tertiary-fixed text-on-tertiary-fixed"
                              : ev.tone === "primary"
                              ? "bg-primary/10 text-primary"
                              : "bg-primary-container/30 text-on-surface"
                          }`}
                        >
                          {ev.text}
                        </div>
                      ) : isWeekend ? (
                        <span className="text-[10px] italic text-muted-foreground">Non-clearing</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
            <div className="p-6 bg-surface-container-low space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="font-headline font-semibold text-base text-on-surface">
                    Automated Batch Schedules
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Define recurrence timing, threshold caps, and automated payment rail targeting
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRunNowTarget("ALL_DUE")}
                    className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-2 transition-colors"
                  >
                    <PortalIcon name="flash_on" className="text-[16px] text-tertiary" />
                    Run All Due Now
                  </button>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      statusFilter === "all"
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-container text-muted-foreground hover:text-on-surface"
                    }`}
                  >
                    All ({schedules.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter("active")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      statusFilter === "active"
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-container text-muted-foreground hover:text-on-surface"
                    }`}
                  >
                    Active ({activeCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter("paused")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      statusFilter === "paused"
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-container text-muted-foreground hover:text-on-surface"
                    }`}
                  >
                    Paused ({pausedCount})
                  </button>
                </div>
                <div className="relative w-full sm:w-64">
                  <PortalIcon name="search" className="absolute start-3 top-2 text-muted-foreground text-[18px]" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-surface-container ps-9 pe-3 py-1.5 rounded-lg text-xs text-on-surface placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    id="schedule-search"
                    placeholder="Filter corridors..."
                    type="text"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs" id="schedules-table">
                <thead>
                  <tr className="bg-surface-container text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 px-6">Name / Corridor</th>
                    <th className="py-3 px-4">Frequency</th>
                    <th className="py-3 px-4">Schedule Day</th>
                    <th className="py-3 px-4">Execution (UTC)</th>
                    <th className="py-3 px-4">Payment Methods</th>
                    <th className="py-3 px-4">Min / Cap</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Last Run</th>
                    <th className="py-3 px-4">Next Run</th>
                    <th className="py-3 px-6 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-on-surface divide-y-0">
                  {filteredSchedules.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-muted-foreground">
                        No payout schedules match the active filter.
                      </td>
                    </tr>
                  ) : (
                    filteredSchedules.map((row) => (
                      <tr
                        key={row.id}
                        className={`hover:bg-surface-container-low transition-colors ${
                          row.status === "Paused" ? "opacity-75" : ""
                        }`}
                      >
                        <td className="py-4 px-6">
                          <div className="font-semibold text-on-surface">{row.name}</div>
                          <div className="text-[11px] text-muted-foreground">{row.subtitle}</div>
                        </td>
                        <td className="py-4 px-4">
                          <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold">
                            {row.frequency}
                          </span>
                        </td>
                        <td className="py-4 px-4 font-medium text-muted-foreground">{row.scheduleDay}</td>
                        <td className="py-4 px-4 font-mono font-medium text-on-surface">{row.executionUtc}</td>
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-1 flex-wrap">
                            {row.methods.map((m) => (
                              <span
                                key={m}
                                className="px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-bold text-primary"
                              >
                                {m}
                              </span>
                            ))}
                            {row.extraMethods && (
                              <span className="text-[10px] text-muted-foreground font-medium">{row.extraMethods}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-4 text-muted-foreground">
                          <div>{row.minTicket}</div>
                          <div className="text-[10px] text-muted-foreground">{row.capLabel}</div>
                        </td>
                        <td className="py-4 px-4">
                          {row.status === "Active" ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-container/25 text-primary text-[11px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-high text-muted-foreground text-[11px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground"></span>
                              Paused
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4 text-muted-foreground">
                          <div className="text-on-surface font-medium">{row.lastRunTitle}</div>
                          <div className="text-[10px] text-primary">{row.lastRunSub}</div>
                        </td>
                        <td className="py-4 px-4">
                          <div
                            className={`font-semibold ${
                              row.status === "Paused" ? "italic text-muted-foreground" : "text-primary"
                            }`}
                          >
                            {row.nextRunTitle}
                          </div>
                          <div className="text-[10px] text-muted-foreground">{row.nextRunSub}</div>
                        </td>
                        <td className="py-4 px-6 text-end">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setRunNowTarget(row)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-tertiary hover:bg-surface-container transition-colors"
                              title="Run Now"
                            >
                              <PortalIcon name="bolt" className="text-[18px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditSchedule(row)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                              title="Edit"
                            >
                              <PortalIcon name="edit" className="text-[18px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleScheduleStatus(row)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-surface-container transition-colors"
                              title={row.status === "Active" ? "Pause" : "Resume"}
                            >
                              <PortalIcon
                                name={row.status === "Active" ? "pause_circle" : "play_circle"}
                                className="text-[18px]"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSchedule(row)}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-error hover:bg-surface-container transition-colors"
                              title="Delete"
                            >
                              <PortalIcon name="delete" className="text-[18px]" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
            <div className="p-6 bg-surface-container-low flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-headline font-semibold text-base text-on-surface">
                    Holiday &amp; Maintenance Blackout Windows
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-error-container/30 text-error text-[10px] font-bold">
                    {blackouts.length} Rules
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  During blackout windows, automated disbursements are deferred to the next clearing business day.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateBlackout}
                className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-2 transition-colors"
              >
                <PortalIcon name="add" className="text-[16px] text-error" />
                New Blackout Window
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="bg-surface-container text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 px-6">Window Name</th>
                    <th className="py-3 px-4">Start (UTC)</th>
                    <th className="py-3 px-4">End (UTC)</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Affected Schedules</th>
                    <th className="py-3 px-4">Interbank Reason / Notes</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-6 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-on-surface divide-y-0">
                  {blackouts.map((blk) => (
                    <tr key={blk.id} className="hover:bg-surface-container-low transition-colors">
                      <td className="py-4 px-6 font-semibold text-on-surface flex items-center gap-2">
                        <PortalIcon
                          name={blk.icon}
                          className={`text-[16px] ${
                            blk.iconTone === "error" ? "text-error" : "text-tertiary"
                          }`}
                        />
                        <span>{blk.name}</span>
                      </td>
                      <td className="py-4 px-4 font-mono text-muted-foreground">{blk.startUtc}</td>
                      <td className="py-4 px-4 font-mono text-muted-foreground">{blk.endUtc}</td>
                      <td className="py-4 px-4 font-medium text-on-surface">{blk.duration}</td>
                      <td className="py-4 px-4">
                        <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold">
                          {blk.affected}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-muted-foreground max-w-xs truncate" title={blk.reason}>
                        {blk.reason}
                      </td>
                      <td className="py-4 px-4">
                        {blk.status === "Past" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container text-muted-foreground text-[10px] font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground"></span>
                            Past
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed text-[10px] font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                            Upcoming
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-6 text-end">
                        <div className="flex items-center justify-end gap-1 text-muted-foreground">
                          <button
                            type="button"
                            onClick={() => openEditBlackout(blk)}
                            className="p-1.5 rounded-lg hover:text-on-surface hover:bg-surface-container transition-colors"
                            title="Edit"
                          >
                            <PortalIcon name="edit" className="text-[16px]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBlackout(blk)}
                            className="p-1.5 rounded-lg hover:text-error hover:bg-surface-container transition-colors"
                            title="Delete"
                          >
                            <PortalIcon name="delete" className="text-[16px]" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
            <div className="p-6 bg-surface-container-low flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-surface-container-highest flex items-center justify-center text-on-surface">
                <PortalIcon name="chat_bubble_outline" className="text-[20px]" />
              </div>
              <div>
                <h2 className="font-headline font-semibold text-base text-on-surface">
                  Trader Portal Settlement Notice
                </h2>
                <p className="text-xs text-muted-foreground">
                  This live text is dynamically rendered on trader payout request forms and withdrawal receipt dashboards
                </p>
              </div>
            </div>
            <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-bold uppercase tracking-wider text-[11px]">Live Interactive Preview</span>
                  <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-bold text-[10px]">
                    Client Web App v3.4
                  </span>
                </div>
                <div className="p-5 rounded-xl bg-surface-container-low shadow-xs space-y-3">
                  <div className="flex items-start gap-3">
                    <PortalIcon name="info" className="text-primary text-[22px] shrink-0 mt-0.5" />
                    <div className="space-y-2">
                      <div className="font-headline font-semibold text-xs text-on-surface tracking-tight">
                        Payout Policy &amp; Settlement SLA
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed" id="preview-text">
                        {noticeText}
                      </p>
                    </div>
                  </div>
                  {showBlackoutBanner && (
                    <div
                      className="mt-3 p-3 rounded-lg bg-secondary-container/60 flex items-start gap-2.5 text-xs text-on-secondary-container"
                      id="preview-alert-banner"
                    >
                      <PortalIcon name="event_note" className="text-tertiary text-[18px] shrink-0" />
                      <span className="leading-snug text-[11px]">
                        <strong>Clearing Notice:</strong> Bank wire settlement pauses during scheduled TARGET2 / Fedwire holidays. Crypto sweeps remain unaffected.
                      </span>
                    </div>
                  )}
                </div>
                <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                  <PortalIcon name="visibility" className="text-[14px] text-primary" />
                  <span>Renders identically on iOS, Android, and Desktop Trader Terminals</span>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-on-surface">Notice Body Content</label>
                    <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <span>Variables:</span>
                      <button
                        className="px-1.5 py-0.5 rounded bg-surface-container hover:bg-surface-container-high text-primary font-mono text-[10px]"
                        type="button"
                        onClick={() => insertNoticeToken("{next_batch_date}")}
                      >
                        &#123;next_batch_date&#125;
                      </button>
                      <button
                        className="px-1.5 py-0.5 rounded bg-surface-container hover:bg-surface-container-high text-primary font-mono text-[10px]"
                        type="button"
                        onClick={() => insertNoticeToken("{avg_settlement_window}")}
                      >
                        &#123;avg_settlement_window&#125;
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={noticeText}
                    onChange={(e) => setNoticeText(e.target.value)}
                    className="w-full bg-surface-container p-3 rounded-lg text-xs text-on-surface leading-relaxed focus:outline-none focus:ring-1 focus:ring-primary resize-none font-body"
                    id="notice-textarea"
                    rows={4}
                  />
                </div>
                <div className="p-3.5 rounded-lg bg-surface-container flex items-center justify-between">
                  <div className="space-y-0.5 pe-4">
                    <div className="text-xs font-semibold text-on-surface">
                      Show Blackout Alert Banner automatically
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Display warning banner within 48h of upcoming bank holidays or scheduled HSM maintenance
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      checked={showBlackoutBanner}
                      onChange={(e) => setShowBlackoutBanner(e.target.checked)}
                      className="sr-only peer"
                      id="toggle-alert-banner"
                      type="checkbox"
                    />
                    <div className="w-11 h-6 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                  </label>
                </div>
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNoticeText(DEFAULT_NOTICE_TEXT);
                      setShowBlackoutBanner(true);
                      toast({ title: "Notice reset to system default" });
                    }}
                    className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-muted-foreground hover:text-on-surface transition-colors"
                  >
                    Reset to System Default
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveNotice}
                    className="px-4 py-2 rounded-lg bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-semibold shadow-sm transition-all flex items-center gap-1.5"
                    id="btn-save-notice"
                  >
                    <span>Save Notice Changes</span>
                    <PortalIcon name="check" className="text-[16px]" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary"></span>
                <span>CRON_DAEMON_OK</span>
                <span className="font-mono text-[10px] text-on-surface bg-surface-container px-1.5 py-0.5 rounded">
                  drift: +14ms
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <PortalIcon name="verified" className="text-[16px]" />
                <span>
                  SOX 404 Settlement Hash: <span className="font-mono text-on-surface">0x9c3d...b881</span>
                </span>
              </div>
              <div className="hidden sm:inline">
                Route: <span className="font-medium text-on-surface">LDN-GATEWAY-01</span>
              </div>
            </div>
            <div className="text-[11px] text-muted-foreground flex items-center gap-3">
              <span>Dual Multi-Sig Escrow Active</span>
              <span className="text-muted-foreground/60">•</span>
              <span>Institutional Surveillance © 2025</span>
            </div>
          </div>
        </div>
      </div>

      {scheduleSheetOpen && (
        <div
          aria-labelledby="slide-over-title"
          aria-modal="true"
          className="fixed inset-0 z-50 overflow-hidden"
          id="schedule-sheet"
          role="dialog"
        >
          <div
            onClick={() => setScheduleSheetOpen(false)}
            className="absolute inset-0 bg-on-surface/30 backdrop-blur-xs transition-opacity"
          ></div>
          <div className="fixed inset-y-0 end-0 ps-10 max-w-full flex">
            <div className="w-screen max-w-md bg-surface-container-lowest shadow-xl flex flex-col">
              <div className="p-6 bg-surface-container-low flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <PortalIcon name="calendar_add_on" className="text-[20px]" />
                  </div>
                  <div>
                    <h3 className="font-headline font-semibold text-base text-on-surface" id="slide-over-title">
                      {editingScheduleId ? "Edit Settlement Schedule" : "Configure Settlement Schedule"}
                    </h3>
                    <p className="text-[11px] text-muted-foreground">Institutional Automated Batch Engine</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setScheduleSheetOpen(false)}
                  className="p-1 rounded-lg text-muted-foreground hover:bg-surface-container transition-colors"
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-on-surface">Schedule Name</label>
                  <input
                    value={schName}
                    onChange={(e) => setSchName(e.target.value)}
                    className="w-full bg-surface-container px-3.5 py-2.5 rounded-lg text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                    type="text"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-on-surface">Recurrence</label>
                    <select
                      value={schFreq}
                      onChange={(e) => setSchFreq(e.target.value)}
                      className="w-full bg-surface-container px-3 py-2.5 rounded-lg text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option>Daily</option>
                      <option>Twice Weekly</option>
                      <option>Weekly</option>
                      <option>Monthly</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-on-surface">Clearing Time (UTC)</label>
                    <input
                      value={schTime}
                      onChange={(e) => setSchTime(e.target.value)}
                      className="w-full bg-surface-container px-3.5 py-2.5 rounded-lg text-xs font-mono text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                      type="text"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-on-surface">Schedule Day Window</label>
                  <input
                    value={schDay}
                    onChange={(e) => setSchDay(e.target.value)}
                    className="w-full bg-surface-container px-3.5 py-2.5 rounded-lg text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                    type="text"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-on-surface">Supported Corridors</label>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {[
                      { code: "USDT", label: "USDT / USDC Crypto" },
                      { code: "SEPA", label: "SEPA Instant" },
                      { code: "SWIFT", label: "SWIFT Institutional" },
                      { code: "Wise", label: "Wise B2B Direct" },
                    ].map((cor) => (
                      <label
                        key={cor.code}
                        className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-container cursor-pointer"
                      >
                        <input
                          checked={schCorridors.includes(cor.code)}
                          onChange={() => toggleCorridor(cor.code)}
                          className="rounded text-primary focus:ring-primary"
                          type="checkbox"
                        />
                        <span>{cor.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-on-surface">Min Batch Ticket ($)</label>
                    <input
                      value={schMinTicket}
                      onChange={(e) => setSchMinTicket(e.target.value)}
                      className="w-full bg-surface-container px-3.5 py-2.5 rounded-lg text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                      type="text"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-on-surface">Max Tickets per Batch</label>
                    <input
                      value={schMaxTickets}
                      onChange={(e) => setSchMaxTickets(e.target.value)}
                      className="w-full bg-surface-container px-3.5 py-2.5 rounded-lg text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                      type="text"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-on-surface">Compliance Fallback Behavior</label>
                  <div className="p-3 rounded-lg bg-surface-container-low text-[11px] text-muted-foreground space-y-1.5">
                    <label className="flex items-center gap-2 text-on-surface cursor-pointer">
                      <input
                        checked={schFallback === "next_day"}
                        onChange={() => setSchFallback("next_day")}
                        className="text-primary focus:ring-primary"
                        name="fallback"
                        type="radio"
                      />
                      <span>Roll automatically to next clearing business day</span>
                    </label>
                    <label className="flex items-center gap-2 text-on-surface cursor-pointer">
                      <input
                        checked={schFallback === "escrow"}
                        onChange={() => setSchFallback("escrow")}
                        className="text-primary focus:ring-primary"
                        name="fallback"
                        type="radio"
                      />
                      <span>Hold in escrow queue until manual clearance</span>
                    </label>
                  </div>
                </div>
              </div>
              <div className="p-4 bg-surface-container-low flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setScheduleSheetOpen(false)}
                  className="px-4 py-2 rounded-lg bg-surface-container text-xs font-semibold text-muted-foreground hover:text-on-surface transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveSchedule}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-on-primary-fixed-variant transition-colors"
                >
                  Save Schedule
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {blackoutModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-xl overflow-hidden">
            <div className="p-5 bg-surface-container-low flex items-center justify-between">
              <div>
                <h3 className="font-headline font-bold text-base text-on-surface">
                  {editingBlackoutId ? "Edit Blackout Window" : "Add Holiday / Maintenance Blackout"}
                </h3>
                <p className="text-[11px] text-muted-foreground">Payouts automatically roll forward during active blackouts</p>
              </div>
              <button
                type="button"
                onClick={() => setBlackoutModalOpen(false)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-on-surface block">Window Title</label>
                <input
                  value={blkName}
                  onChange={(e) => setBlkName(e.target.value)}
                  placeholder="e.g. Juneteenth Federal Reserve Closure"
                  className="w-full bg-surface-container px-3 py-2 rounded-lg text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-on-surface block">Start (UTC)</label>
                  <input
                    value={blkStart}
                    onChange={(e) => setBlkStart(e.target.value)}
                    className="w-full bg-surface-container px-3 py-2 rounded-lg font-mono text-on-surface"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-on-surface block">End (UTC)</label>
                  <input
                    value={blkEnd}
                    onChange={(e) => setBlkEnd(e.target.value)}
                    className="w-full bg-surface-container px-3 py-2 rounded-lg font-mono text-on-surface"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-on-surface block">Duration</label>
                  <input
                    value={blkDuration}
                    onChange={(e) => setBlkDuration(e.target.value)}
                    className="w-full bg-surface-container px-3 py-2 rounded-lg text-on-surface"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-on-surface block">Affected Schedules</label>
                  <input
                    value={blkAffected}
                    onChange={(e) => setBlkAffected(e.target.value)}
                    className="w-full bg-surface-container px-3 py-2 rounded-lg text-on-surface"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-on-surface block">Interbank Reason / Notes</label>
                <textarea
                  value={blkReason}
                  onChange={(e) => setBlkReason(e.target.value)}
                  rows={2}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface resize-none"
                />
              </div>
            </div>
            <div className="p-4 bg-surface-container-low flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBlackoutModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-surface-container text-xs font-semibold text-muted-foreground hover:text-on-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveBlackout}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
              >
                Save Blackout Rule
              </button>
            </div>
          </div>
        </div>
      )}

      {runNowTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#2e3230]/70 backdrop-blur-[4px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto transition-opacity duration-200"
          id="alert-backdrop"
        >
          <div
            aria-describedby="dialog-subtitle"
            aria-labelledby="dialog-title"
            aria-modal="true"
            className="w-full max-w-[620px] bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_rgba(46,50,48,0.28)] overflow-hidden flex flex-col my-auto transform transition-transform duration-200"
            id="alert-dialog-box"
            role="alertdialog"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-tertiary via-primary to-primary-container"></div>
            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex items-start gap-4">
                <div className="relative shrink-0 w-12 h-12 rounded-2xl bg-secondary-container flex items-center justify-center text-primary shadow-sm">
                  <PortalIcon name="bolt" className="text-[26px]" />
                  <span className="absolute -bottom-1 -end-1 w-5 h-5 rounded-full bg-tertiary text-on-tertiary flex items-center justify-center text-[12px] shadow">
                    <PortalIcon name="schedule" className="text-[13px]" />
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed">
                      MANUAL OUT-OF-BAND DISPATCH // IMMEDIATE RUN
                    </span>
                  </div>
                  <h2 className="font-headline text-2xl font-bold text-on-surface leading-tight" id="dialog-title">
                    Trigger Immediate Batch Run?
                  </h2>
                  <p className="text-sm text-muted-foreground mt-1 leading-relaxed" id="dialog-subtitle">
                    You are about to execute{" "}
                    <strong className="text-on-surface font-semibold">
                      {runNowTarget === "ALL_DUE" ? "All Active Due Batch Schedules" : `“${runNowTarget.name}”`}
                    </strong>{" "}
                    ahead of its automated schedule.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-surface-container-low p-4 space-y-3 shadow-inner">
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span>Live Queue Impact Assessment</span>
                  <span className="flex items-center gap-1.5 text-primary text-[10px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
                    REAL-TIME SYNC
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <div className="p-3 rounded-lg bg-surface-container-lowest shadow-sm">
                    <div className="text-[11px] text-muted-foreground font-medium">Ready Payouts</div>
                    <div className="text-lg font-headline font-bold text-on-surface mt-0.5 tabular-nums">
                      {runNowTarget === "ALL_DUE"
                        ? schedules.filter((s) => s.status === "Active").reduce((acc, s) => acc + s.readyPayouts, 0)
                        : runNowTarget.readyPayouts}{" "}
                      Requests
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">In pending queue</div>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest shadow-sm">
                    <div className="text-[11px] text-muted-foreground font-medium">Gross Disbursement</div>
                    <div className="text-lg font-headline font-bold text-primary mt-0.5 tabular-nums">
                      {runNowTarget === "ALL_DUE" ? "$738,450.00" : runNowTarget.grossValue}
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">USD equivalent value</div>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container-lowest shadow-sm">
                    <div className="text-[11px] text-muted-foreground font-medium">Target Rails</div>
                    <div className="text-xs font-bold text-on-surface mt-1 leading-tight">
                      {runNowTarget === "ALL_DUE" ? "Multi-Rail Treasury" : runNowTarget.methods.join(" · ")}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="block text-xs font-semibold text-on-surface" htmlFor="execution-reason">
                  Reason for Manual Run <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <select
                    value={executionReason}
                    onChange={(e) => setExecutionReason(e.target.value)}
                    className="w-full bg-surface-container-low text-xs text-on-surface font-medium rounded-lg px-3 py-2.5 pe-8 appearance-none focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                    id="execution-reason"
                  >
                    <option value="maintenance">Clearing Queue Ahead of Scheduled Node Maintenance</option>
                    <option value="settlement-sla">High Trader Volume Settlement SLA Preservation</option>
                    <option value="liquidity-rebalance">Treasury Vault Rebalance / Pre-Weekend Clearing</option>
                    <option value="compliance-order">Desk Compliance / Expedited Manual Instruction</option>
                  </select>
                  <PortalIcon
                    name="arrow_drop_down"
                    className="absolute end-2.5 top-2.5 text-muted-foreground text-[18px] pointer-events-none"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3 shadow-inner">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <PortalIcon name="lock" className="text-[15px] text-tertiary" />
                <span>
                  Audit Spec <strong className="text-on-surface font-semibold">#SEC-17a-4</strong>
                </span>
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                <button
                  className="px-4 py-2.5 rounded-lg bg-surface-container-lowest text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors shadow-sm"
                  id="btn-cancel"
                  type="button"
                  onClick={() => setRunNowTarget(null)}
                >
                  Cancel &amp; Await Scheduled Run
                </button>
                <button
                  className="px-5 py-2.5 rounded-lg bg-primary hover:bg-[#3d6749] text-primary-foreground text-xs font-bold transition-all shadow-md flex items-center justify-center gap-1.5 active:scale-[0.98]"
                  id="btn-execute"
                  type="button"
                  onClick={handleConfirmExecuteBatch}
                >
                  <span>Execute Immediate Batch</span>
                  <PortalIcon name="bolt" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
