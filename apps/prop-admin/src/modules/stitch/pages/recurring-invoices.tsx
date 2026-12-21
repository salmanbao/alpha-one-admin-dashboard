"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

type Frequency = "Daily" | "Weekly" | "Monthly" | "Quarterly" | "Yearly";
type ScheduleStatus = "Active" | "Paused" | "Failed";

interface LineItem {
  id: string;
  description: string;
  glCode: string;
  qty: number;
  unitPrice: number;
  taxRate: number;
}

interface RecurringSchedule {
  id: string;
  title: string;
  subtitle: string;
  traderName: string;
  initials: string;
  avatarBg: string;
  email: string;
  traderId: string;
  mt5Account: string;
  countryFlag: string;
  frequency: Frequency;
  cadenceLabel: string;
  executionDay: string;
  fallbackRule: string;
  nextIssueDate: string;
  nextRunRelative: string;
  amount: number;
  currency: string;
  autoDispatch: boolean;
  autoDebit: boolean;
  autoReconcile: boolean;
  gracePeriod: string;
  expirationTerm: string;
  status: ScheduleStatus;
  lastRun: string;
  lastRunOk: boolean;
  paymentRail: string;
  glDestination: string;
  lifetimeInvoiced: number;
  cyclesExecuted: number;
  lineItems: LineItem[];
  createdOrder: number;
}

interface GenerationLogEntry {
  id: string;
  timestamp: string;
  scheduleId: string;
  scheduleLabel: string;
  invoiceNo: string;
  traderName: string;
  traderInitials: string;
  traderBg: string;
  amount: number;
  dispatchStatus: "Sent (Delivered)" | "Dispatch Timeout";
  settlementStatus: string;
  failed: boolean;
}

interface BillingException {
  id: string;
  shortCode: string;
  scheduleId: string;
  title: string;
  counterparty: string;
  errorText: string;
  icon: string;
  amount: number;
  type: "smtp" | "token";
}

const INITIAL_SCHEDULES: RecurringSchedule[] = [
  {
    id: "SCH-2025-0104",
    title: "Elena Althaus — Monthly Retainer",
    subtitle: "Apex Pro Funding Tier 1",
    traderName: "Elena Althaus",
    initials: "EA",
    avatarBg: "bg-primary/10 text-primary",
    email: "elena.althaus@gmail.com",
    traderId: "#TR-88204",
    mt5Account: "MT5-882049",
    countryFlag: "🇨🇭",
    frequency: "Monthly",
    cadenceLabel: "Monthly (1st)",
    executionDay: "1st of month (00:00 UTC)",
    fallbackRule: "Last day of month",
    nextIssueDate: "May 19, 2025",
    nextRunRelative: "in 6 hours",
    amount: 1250,
    currency: "USD",
    autoDispatch: true,
    autoDebit: true,
    autoReconcile: true,
    gracePeriod: "3 Days",
    expirationTerm: "Perpetual (Notice)",
    status: "Active",
    lastRun: "May 01 · 100%",
    lastRunOk: true,
    paymentRail: "Visa ending in 4091 (Exp: 09/27)",
    glDestination: "#4100-02",
    lifetimeInvoiced: 15000,
    cyclesExecuted: 12,
    createdOrder: 1,
    lineItems: [
      {
        id: "li-1",
        description: "Apex Pro Proprietary Trading Retainer (Tier 1)",
        glCode: "GL Accrual Code: #4100-PRO-SUB · Recurring Base",
        qty: 1,
        unitPrice: 1000,
        taxRate: 0,
      },
      {
        id: "li-2",
        description: "NY4 Equinix Dedicated Cross-Connect Fiber Feed",
        glCode: "GL Accrual Code: #4220-INFRA-HW · Infrastructure Surcharge",
        qty: 1,
        unitPrice: 250,
        taxRate: 0,
      },
    ],
  },
  {
    id: "SCH-2025-0082",
    title: "Lukas Weber — Algorithm Infrastructure Fee",
    subtitle: "LD4 Dedicated Cross-Connect",
    traderName: "Lukas Weber",
    initials: "LW",
    avatarBg: "bg-secondary-container text-on-secondary-container",
    email: "l.weber@quant-apex.de",
    traderId: "#TR-77410",
    mt5Account: "MT5-774102",
    countryFlag: "🇩🇪",
    frequency: "Weekly",
    cadenceLabel: "Weekly (Mon)",
    executionDay: "Every Monday (00:00 UTC)",
    fallbackRule: "Next business day",
    nextIssueDate: "May 26, 2025",
    nextRunRelative: "in 7 days",
    amount: 850,
    currency: "USD",
    autoDispatch: true,
    autoDebit: false,
    autoReconcile: true,
    gracePeriod: "5 Days",
    expirationTerm: "Perpetual (Notice)",
    status: "Active",
    lastRun: "May 12 · 100%",
    lastRunOk: true,
    paymentRail: "SEPA / Fedwire Settlement",
    glDestination: "#4220-01",
    lifetimeInvoiced: 10200,
    cyclesExecuted: 12,
    createdOrder: 2,
    lineItems: [
      {
        id: "li-3",
        description: "LD4 Cross-Connect Fiber Maintenance",
        glCode: "GL Accrual Code: #4220-INFRA-HW · Weekly",
        qty: 1,
        unitPrice: 850,
        taxRate: 0,
      },
    ],
  },
  {
    id: "SCH-2025-0044",
    title: "Alpha Capital Media — Surveillance API",
    subtitle: "Institutional Audit Access Pack",
    traderName: "Alpha Capital Media",
    initials: "AC",
    avatarBg: "bg-secondary-fixed text-on-secondary-fixed",
    email: "billing@alphacapital.io",
    traderId: "#TR-55190",
    mt5Account: "MT5-551900",
    countryFlag: "🇬🇧",
    frequency: "Quarterly",
    cadenceLabel: "Quarterly (Net 30)",
    executionDay: "Quarter End (00:00 UTC)",
    fallbackRule: "Last day of month",
    nextIssueDate: "Jun 30, 2025",
    nextRunRelative: "on hold",
    amount: 12000,
    currency: "USD",
    autoDispatch: false,
    autoDebit: false,
    autoReconcile: false,
    gracePeriod: "7 Days",
    expirationTerm: "12 Months Auto-Renew",
    status: "Paused",
    lastRun: "Mar 31 · Paid",
    lastRunOk: true,
    paymentRail: "Manual Institutional Wire",
    glDestination: "#4310-API",
    lifetimeInvoiced: 48000,
    cyclesExecuted: 4,
    createdOrder: 3,
    lineItems: [
      {
        id: "li-4",
        description: "Institutional Market Surveillance API Pack",
        glCode: "GL Accrual Code: #4310-DATA · Quarterly",
        qty: 1,
        unitPrice: 12000,
        taxRate: 0,
      },
    ],
  },
  {
    id: "SCH-2025-0042",
    title: "Apex Capital VIP — Monthly Retainer",
    subtitle: "SMTP Dispatch Failure",
    traderName: "Marcus Vance (Apex Capital)",
    initials: "MV",
    avatarBg: "bg-error text-destructive-foreground",
    email: "marcus@apexcapitalmedia.com",
    traderId: "#TR-44012",
    mt5Account: "MT5-440120",
    countryFlag: "🇺🇸",
    frequency: "Monthly",
    cadenceLabel: "Monthly (15th)",
    executionDay: "15th of month (00:00 UTC)",
    fallbackRule: "Last day of month",
    nextIssueDate: "May 15, 2025",
    nextRunRelative: "Overdue (4d)",
    amount: 4500,
    currency: "USD",
    autoDispatch: true,
    autoDebit: true,
    autoReconcile: true,
    gracePeriod: "3 Days",
    expirationTerm: "Perpetual (Notice)",
    status: "Failed",
    lastRun: "May 15 · Error",
    lastRunOk: false,
    paymentRail: "Visa Corporate •••• 7718",
    glDestination: "#4100-VIP",
    lifetimeInvoiced: 22500,
    cyclesExecuted: 5,
    createdOrder: 4,
    lineItems: [
      {
        id: "li-5",
        description: "Apex Capital VIP Evaluation Retainer",
        glCode: "GL Accrual Code: #4100-VIP-RET · Monthly",
        qty: 1,
        unitPrice: 4500,
        taxRate: 0,
      },
    ],
  },
  {
    id: "SCH-2025-0112",
    title: "Sophia Sterling — Quant Sandbox Node",
    subtitle: "High-Frequency Tick Data Feed",
    traderName: "Sophia Sterling",
    initials: "SS",
    avatarBg: "bg-primary-fixed text-primary-foreground-fixed-variant",
    email: "sterling@northbridge-cap.co.uk",
    traderId: "#TR-91820",
    mt5Account: "MT5-918204",
    countryFlag: "🇬🇧",
    frequency: "Weekly",
    cadenceLabel: "Weekly (Fri)",
    executionDay: "Every Friday (00:00 UTC)",
    fallbackRule: "Previous business day",
    nextIssueDate: "May 23, 2025",
    nextRunRelative: "in 4 days",
    amount: 2100,
    currency: "USD",
    autoDispatch: true,
    autoDebit: true,
    autoReconcile: true,
    gracePeriod: "2 Days",
    expirationTerm: "Perpetual (Notice)",
    status: "Active",
    lastRun: "May 16 · 100%",
    lastRunOk: true,
    paymentRail: "Mastercard •••• 9932",
    glDestination: "#4240-TICK",
    lifetimeInvoiced: 16800,
    cyclesExecuted: 8,
    createdOrder: 5,
    lineItems: [
      {
        id: "li-6",
        description: "High-Frequency Tick Data Feed & Sandbox Node",
        glCode: "GL Accrual Code: #4240-TICK · Weekly",
        qty: 1,
        unitPrice: 2100,
        taxRate: 0,
      },
    ],
  },
  {
    id: "SCH-2025-0089",
    title: "QuantFlow Capital — LD4 Fiber Connect",
    subtitle: "Token Expired on Vault Debit",
    traderName: "QuantFlow Capital Ltd",
    initials: "QF",
    avatarBg: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
    email: "treasury@quantflow.sg",
    traderId: "#TR-66019",
    mt5Account: "MT5-660198",
    countryFlag: "🇸🇬",
    frequency: "Monthly",
    cadenceLabel: "Monthly (18th)",
    executionDay: "18th of month (00:00 UTC)",
    fallbackRule: "Last day of month",
    nextIssueDate: "May 18, 2025",
    nextRunRelative: "Retry Pending",
    amount: 1850,
    currency: "USD",
    autoDispatch: true,
    autoDebit: true,
    autoReconcile: false,
    gracePeriod: "3 Days",
    expirationTerm: "Perpetual (Notice)",
    status: "Failed",
    lastRun: "May 18 · Token Expired",
    lastRunOk: false,
    paymentRail: "Vault Token #TKN-8831 (Expired)",
    glDestination: "#4220-04",
    lifetimeInvoiced: 11100,
    cyclesExecuted: 6,
    createdOrder: 6,
    lineItems: [
      {
        id: "li-7",
        description: "Trader Desk Co-Location LD4 Fiber Connect",
        glCode: "GL Accrual Code: #4220-INFRA-HW · Monthly",
        qty: 1,
        unitPrice: 1850,
        taxRate: 0,
      },
    ],
  },
  {
    id: "SCH-2025-0118",
    title: "Nordic Prop Group — Annual Enterprise License",
    subtitle: "Multi-Desk Compliance Suite",
    traderName: "Henrik Lindholm",
    initials: "HL",
    avatarBg: "bg-surface-container-highest text-on-surface",
    email: "finance@nordicprop.se",
    traderId: "#TR-30911",
    mt5Account: "MT5-309110",
    countryFlag: "🇸🇪",
    frequency: "Yearly",
    cadenceLabel: "Yearly (Jan 1)",
    executionDay: "Jan 1 (00:00 UTC)",
    fallbackRule: "Next business day",
    nextIssueDate: "Jan 01, 2026",
    nextRunRelative: "in 228 days",
    amount: 24000,
    currency: "USD",
    autoDispatch: true,
    autoDebit: false,
    autoReconcile: true,
    gracePeriod: "14 Days",
    expirationTerm: "Annual Auto-Renew",
    status: "Active",
    lastRun: "Jan 01 · 100%",
    lastRunOk: true,
    paymentRail: "Swift Corporate Wire",
    glDestination: "#4500-ENT",
    lifetimeInvoiced: 48000,
    cyclesExecuted: 2,
    createdOrder: 7,
    lineItems: [
      {
        id: "li-8",
        description: "Enterprise Multi-Desk Compliance & Risk Suite",
        glCode: "GL Accrual Code: #4500-ENT · Annual",
        qty: 1,
        unitPrice: 24000,
        taxRate: 0,
      },
    ],
  },
];

const INITIAL_LOGS: GenerationLogEntry[] = [
  {
    id: "log-1",
    timestamp: "May 18, 2025 · 00:00:14 UTC",
    scheduleId: "SCH-2025-0104",
    scheduleLabel: "Monthly Desk Cloud Compute",
    invoiceNo: "INV-2025-0842",
    traderName: "Sarah Jenkins (Treasury)",
    traderInitials: "SJ",
    traderBg: "bg-primary/10 text-primary",
    amount: 1250,
    dispatchStatus: "Sent (Delivered)",
    settlementStatus: "Auto-Paid (Card •••• 4091)",
    failed: false,
  },
  {
    id: "log-2",
    timestamp: "May 17, 2025 · 00:00:22 UTC",
    scheduleId: "SCH-2025-0082",
    scheduleLabel: "Weekly Risk Modeling Feed",
    invoiceNo: "INV-2025-0841",
    traderName: "David Alvarez",
    traderInitials: "DA",
    traderBg: "bg-secondary-container text-on-secondary-container",
    amount: 620,
    dispatchStatus: "Sent (Delivered)",
    settlementStatus: "Awaiting Net 7 Wire",
    failed: false,
  },
  {
    id: "log-3",
    timestamp: "May 15, 2025 · 00:00:19 UTC",
    scheduleId: "SCH-2025-0042",
    scheduleLabel: "Monthly Retainer — Marcus Vance",
    invoiceNo: "INV-2025-0840",
    traderName: "Marcus Vance (Apex)",
    traderInitials: "MV",
    traderBg: "bg-error text-destructive-foreground",
    amount: 4500,
    dispatchStatus: "Dispatch Timeout",
    settlementStatus: "Pending Send",
    failed: true,
  },
];

const INITIAL_EXCEPTIONS: BillingException[] = [
  {
    id: "exc-1",
    shortCode: "SCH-042",
    scheduleId: "SCH-2025-0042",
    title: "Apex Capital VIP — Monthly Evaluation Retainer",
    counterparty: "Marcus Vance",
    errorText: "SMTP Connection Timeout: Relay port 587 refused handshake (Retry 3/3 exhausted)",
    icon: "sync_problem",
    amount: 4500,
    type: "smtp",
  },
  {
    id: "exc-2",
    shortCode: "SCH-089",
    scheduleId: "SCH-2025-0089",
    title: "Trader Desk Co-Location LD4 Fiber Connect",
    counterparty: "QuantFlow Capital Ltd",
    errorText: "Payment Token Expired on Auto-Debit (Custody Vault Ref #TKN-8831)",
    icon: "credit_card_off",
    amount: 1850,
    type: "token",
  },
];

function downloadJsonBlob(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function RecurringInvoicesStitchPage() {
  const [schedules, setSchedules] = React.useState<RecurringSchedule[]>(INITIAL_SCHEDULES);
  const [logs, setLogs] = React.useState<GenerationLogEntry[]>(INITIAL_LOGS);
  const [exceptions, setExceptions] = React.useState<BillingException[]>(INITIAL_EXCEPTIONS);

  const [searchQuery, setSearchQuery] = React.useState("");
  const [freqFilter, setFreqFilter] = React.useState<"All" | Frequency>("All");
  const [statusFilter, setStatusFilter] = React.useState<"All" | ScheduleStatus>("All");
  const [sortBy, setSortBy] = React.useState<"next" | "amount" | "name" | "created">("next");
  const [compactDensity, setCompactDensity] = React.useState(false);
  const [currentPage, setCurrentPage] = React.useState(1);
  const [showAllLogs, setShowAllLogs] = React.useState(false);

  // Schedule editor sheet (`so0`)
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingScheduleId, setEditingScheduleId] = React.useState<string | null>(null);
  const [formFrequency, setFormFrequency] = React.useState<Frequency>("Monthly");
  const [formExecDay, setFormExecDay] = React.useState("1st of month (00:00 UTC)");
  const [formFallback, setFormFallback] = React.useState("Last day of month");
  const [formTitle, setFormTitle] = React.useState("Elena Althaus — Monthly Retainer (Apex Pro Tier 1)");
  const [formTraderName, setFormTraderName] = React.useState("Elena Althaus");
  const [formEmail, setFormEmail] = React.useState("elena.althaus@gmail.com");
  const [formCurrency, setFormCurrency] = React.useState("USD");
  const [formStartDate, setFormStartDate] = React.useState("2025-05-19");
  const [formTerm, setFormTerm] = React.useState("Perpetual (Notice)");
  const [formLineItems, setFormLineItems] = React.useState<LineItem[]>(INITIAL_SCHEDULES[0].lineItems);
  const [formAutoDispatch, setFormAutoDispatch] = React.useState(true);
  const [formAutoDebit, setFormAutoDebit] = React.useState(true);
  const [formAutoReconcile, setFormAutoReconcile] = React.useState(true);
  const [formGrace, setFormGrace] = React.useState("3 Days");

  // Schedule inspection sheet (`so1`)
  const [inspectScheduleId, setInspectScheduleId] = React.useState<string | null>(null);

  useEscapeKey(editorOpen || Boolean(inspectScheduleId), () => {
    if (editorOpen) setEditorOpen(false);
    else if (inspectScheduleId) setInspectScheduleId(null);
  });

  const inspectedSchedule = React.useMemo(
    () => schedules.find((s) => s.id === inspectScheduleId) ?? null,
    [schedules, inspectScheduleId]
  );

  const formSubtotal = React.useMemo(
    () => formLineItems.reduce((sum, li) => sum + li.qty * li.unitPrice, 0),
    [formLineItems]
  );

  const openCreateDrawer = () => {
    setEditingScheduleId(null);
    setFormFrequency("Monthly");
    setFormExecDay("1st of month (00:00 UTC)");
    setFormFallback("Last day of month");
    setFormTitle("New Prop Desk Billing Retainer");
    setFormTraderName("Elena Althaus");
    setFormEmail("elena.althaus@gmail.com");
    setFormCurrency("USD");
    setFormStartDate("2025-06-01");
    setFormTerm("Perpetual (Notice)");
    setFormLineItems([
      {
        id: `li-${Date.now()}`,
        description: "Apex Pro Proprietary Trading Retainer (Tier 1)",
        glCode: "GL Accrual Code: #4100-PRO-SUB · Recurring Base",
        qty: 1,
        unitPrice: 1250,
        taxRate: 0,
      },
    ]);
    setFormAutoDispatch(true);
    setFormAutoDebit(true);
    setFormAutoReconcile(true);
    setFormGrace("3 Days");
    setEditorOpen(true);
  };

  const openEditDrawer = (sched: RecurringSchedule) => {
    setInspectScheduleId(null);
    setEditingScheduleId(sched.id);
    setFormFrequency(sched.frequency);
    setFormExecDay(sched.executionDay);
    setFormFallback(sched.fallbackRule);
    setFormTitle(sched.title);
    setFormTraderName(sched.traderName);
    setFormEmail(sched.email);
    setFormCurrency(sched.currency);
    setFormStartDate("2025-05-19");
    setFormTerm(sched.expirationTerm);
    setFormLineItems(sched.lineItems.map((item) => ({ ...item })));
    setFormAutoDispatch(sched.autoDispatch);
    setFormAutoDebit(sched.autoDebit);
    setFormAutoReconcile(sched.autoReconcile);
    setFormGrace(sched.gracePeriod);
    setEditorOpen(true);
  };

  const handleAddLineItem = () => {
    setFormLineItems((prev) => [
      ...prev,
      {
        id: `li-${Date.now()}-${prev.length}`,
        description: "Dedicated Risk Feed / Co-Location Add-on",
        glCode: "GL Accrual Code: #4220-INFRA-HW · Add-on Fee",
        qty: 1,
        unitPrice: 350,
        taxRate: 0,
      },
    ]);
    toast({ title: "Line item added", description: "Update quantity or rate below before saving schedule." });
  };

  const handleRemoveLineItem = (id: string) => {
    if (formLineItems.length <= 1) {
      toast({ title: "At least one line item required", description: "Recurring billing schedules require at least 1 fee template item." });
      return;
    }
    setFormLineItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveSchedule = (targetStatus: "Active" | "Paused") => {
    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      toast({ title: "Schedule descriptor required", description: "Please enter a descriptive schedule name before saving." });
      return;
    }
    const cleanAmount = formSubtotal > 0 ? formSubtotal : 1000;
    const initials = formTraderName
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "TR";

    if (editingScheduleId) {
      setSchedules((prev) =>
        prev.map((s) =>
          s.id === editingScheduleId
            ? {
                ...s,
                title: cleanTitle,
                traderName: formTraderName.trim() || s.traderName,
                initials,
                email: formEmail.trim() || s.email,
                frequency: formFrequency,
                cadenceLabel: `${formFrequency} (${formExecDay.split(" ")[0]})`,
                executionDay: formExecDay,
                fallbackRule: formFallback,
                amount: cleanAmount,
                currency: formCurrency,
                autoDispatch: formAutoDispatch,
                autoDebit: formAutoDebit,
                autoReconcile: formAutoReconcile,
                gracePeriod: formGrace,
                expirationTerm: formTerm,
                status: targetStatus,
                lineItems: formLineItems,
              }
            : s
        )
      );
      recordAudit({
        actor: "Finance Controller",
        action: `schedule.${targetStatus === "Active" ? "activated" : "saved_draft"}`,
        resource: `recurring:${editingScheduleId}`,
        result: "success",
        detail: `Updated ${cleanTitle} ($${cleanAmount.toLocaleString()} ${formCurrency}, ${formFrequency})`,
      });
      toast({
        title: targetStatus === "Active" ? "Schedule updated & activated" : "Schedule saved as draft",
        description: `${editingScheduleId} — $${cleanAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })} ${formCurrency}`,
      });
    } else {
      const nextNum = 120 + schedules.length;
      const newId = `SCH-2025-0${nextNum}`;
      const newSchedule: RecurringSchedule = {
        id: newId,
        title: cleanTitle,
        subtitle: `${formFrequency} Billing Cadence`,
        traderName: formTraderName.trim() || "Institutional Counterparty",
        initials,
        avatarBg: "bg-primary/10 text-primary",
        email: formEmail.trim() || "billing@propfirm.io",
        traderId: `#TR-${92000 + schedules.length}`,
        mt5Account: `MT5-${920000 + schedules.length}`,
        countryFlag: "🇬🇧",
        frequency: formFrequency,
        cadenceLabel: `${formFrequency} (${formExecDay.split(" ")[0]})`,
        executionDay: formExecDay,
        fallbackRule: formFallback,
        nextIssueDate: formStartDate || "Jun 01, 2025",
        nextRunRelative: targetStatus === "Active" ? "scheduled" : "on hold",
        amount: cleanAmount,
        currency: formCurrency,
        autoDispatch: formAutoDispatch,
        autoDebit: formAutoDebit,
        autoReconcile: formAutoReconcile,
        gracePeriod: formGrace,
        expirationTerm: formTerm,
        status: targetStatus,
        lastRun: "New · Ready",
        lastRunOk: true,
        paymentRail: formAutoDebit ? "Tokenized Card •••• 4091" : "Manual Settlement",
        glDestination: "#4100-02",
        lifetimeInvoiced: 0,
        cyclesExecuted: 0,
        createdOrder: schedules.length + 1,
        lineItems: formLineItems,
      };
      setSchedules((prev) => [newSchedule, ...prev]);
      recordAudit({
        actor: "Finance Controller",
        action: "schedule.created",
        resource: `recurring:${newId}`,
        result: "success",
        detail: `Created ${cleanTitle} ($${cleanAmount.toLocaleString()} ${formCurrency}) as ${targetStatus}`,
      });
      toast({
        title: targetStatus === "Active" ? "New schedule activated" : "Draft schedule saved",
        description: `${newId} added to recurring billing ledger.`,
      });
    }
    setEditorOpen(false);
  };

  const executeSingleSchedule = (sched: RecurringSchedule) => {
    if (sched.status === "Paused") {
      toast({
        title: "Schedule is paused",
        description: `Enable ${sched.id} before running a billing cycle.`,
      });
      return;
    }
    const nextInv = `INV-2025-${843 + logs.length}`;
    const nowUtc = new Date().toISOString().replace("T", " · ").slice(0, 21) + " UTC";

    setSchedules((prev) =>
      prev.map((s) =>
        s.id === sched.id
          ? {
              ...s,
              status: "Active",
              lastRun: "Just now · 100%",
              lastRunOk: true,
              nextRunRelative: "completed",
              lifetimeInvoiced: s.lifetimeInvoiced + s.amount,
              cyclesExecuted: s.cyclesExecuted + 1,
            }
          : s
      )
    );
    setExceptions((prev) => prev.filter((e) => e.scheduleId !== sched.id));
    setLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowUtc,
        scheduleId: sched.id,
        scheduleLabel: sched.title,
        invoiceNo: nextInv,
        traderName: sched.traderName,
        traderInitials: sched.initials,
        traderBg: sched.avatarBg,
        amount: sched.amount,
        dispatchStatus: "Sent (Delivered)",
        settlementStatus: sched.autoDebit ? "Auto-Paid (Tokenized)" : "Awaiting Net 7 Wire",
        failed: false,
      },
      ...prev,
    ]);
    recordAudit({
      actor: "Finance Controller",
      action: sched.status === "Failed" ? "schedule.retried" : "schedule.executed",
      resource: `recurring:${sched.id}`,
      result: "success",
      detail: `Generated ${nextInv} for $${sched.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
    });
    toast({
      title: sched.status === "Failed" ? "Retry dispatch succeeded" : "Billing cycle executed",
      description: `${nextInv} ($${sched.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}) dispatched to ${sched.traderName}.`,
    });
  };

  const handleRunBatchCycle = () => {
    const eligible = schedules.filter((s) => s.status === "Active");
    if (eligible.length === 0) {
      toast({ title: "No active schedules due", description: "Activate at least one schedule to run the batch cycle." });
      return;
    }
    const nowUtc = new Date().toISOString().replace("T", " · ").slice(0, 21) + " UTC";
    const newEntries: GenerationLogEntry[] = eligible.map((s, idx) => ({
      id: `batch-${Date.now()}-${idx}`,
      timestamp: nowUtc,
      scheduleId: s.id,
      scheduleLabel: s.title,
      invoiceNo: `INV-2025-${845 + logs.length + idx}`,
      traderName: s.traderName,
      traderInitials: s.initials,
      traderBg: s.avatarBg,
      amount: s.amount,
      dispatchStatus: "Sent (Delivered)",
      settlementStatus: s.autoDebit ? "Auto-Paid (Batch)" : "Awaiting Settlement",
      failed: false,
    }));
    const totalBatch = eligible.reduce((sum, s) => sum + s.amount, 0);
    setLogs((prev) => [...newEntries, ...prev]);
    setSchedules((prev) =>
      prev.map((s) =>
        s.status === "Active"
          ? {
              ...s,
              lastRun: "Batch · 100%",
              lastRunOk: true,
              lifetimeInvoiced: s.lifetimeInvoiced + s.amount,
              cyclesExecuted: s.cyclesExecuted + 1,
            }
          : s
      )
    );
    recordAudit({
      actor: "Finance Controller",
      action: "recurring.batch_cycle",
      resource: "recurring-invoices",
      result: "success",
      detail: `Batch cycle materialized ${eligible.length} invoices totaling $${totalBatch.toLocaleString()}`,
    });
    toast({
      title: "Batch cycle completed",
      description: `Generated ${eligible.length} invoices totaling $${totalBatch.toLocaleString("en-US", { minimumFractionDigits: 2 })} USD.`,
    });
  };

  const handleToggleScheduleStatus = (sched: RecurringSchedule) => {
    const nextStatus: ScheduleStatus = sched.status === "Paused" ? "Active" : "Paused";
    setSchedules((prev) =>
      prev.map((s) =>
        s.id === sched.id
          ? {
              ...s,
              status: nextStatus,
              nextRunRelative: nextStatus === "Paused" ? "on hold" : "scheduled",
            }
          : s
      )
    );
    recordAudit({
      actor: "Finance Controller",
      action: nextStatus === "Active" ? "schedule.resumed" : "schedule.paused",
      resource: `recurring:${sched.id}`,
      result: "success",
      detail: `${sched.id} changed from ${sched.status} to ${nextStatus}`,
    });
    toast({
      title: `Schedule ${nextStatus === "Active" ? "activated" : "paused"}`,
      description: `${sched.id} (${sched.traderName}) is now ${nextStatus}.`,
    });
  };

  const handleDeleteSchedule = (sched: RecurringSchedule) => {
    setSchedules((prev) => prev.filter((s) => s.id !== sched.id));
    setExceptions((prev) => prev.filter((e) => e.scheduleId !== sched.id));
    setInspectScheduleId(null);
    recordAudit({
      actor: "Finance Controller",
      action: "schedule.deleted",
      resource: `recurring:${sched.id}`,
      result: "success",
      detail: `Deleted recurring schedule ${sched.title}`,
    });
    toast({
      title: "Schedule removed",
      description: `${sched.id} has been archived from active billing schedules.`,
    });
  };

  const handleResolveException = (exc: BillingException, mode: "retry" | "skip" | "notify") => {
    if (mode === "retry") {
      const target = schedules.find((s) => s.id === exc.scheduleId);
      if (target) executeSingleSchedule(target);
      else setExceptions((prev) => prev.filter((e) => e.id !== exc.id));
      return;
    }
    if (mode === "skip") {
      setExceptions((prev) => prev.filter((e) => e.id !== exc.id));
      recordAudit({
        actor: "Finance Controller",
        action: "exception.skipped",
        resource: `recurring:${exc.scheduleId}`,
        result: "success",
        detail: `Skipped & logged ${exc.shortCode} (${exc.title})`,
      });
      toast({
        title: "Exception skipped & logged",
        description: `${exc.shortCode} recorded in SEC Rule 17a-4 exception journal.`,
      });
      return;
    }
    recordAudit({
      actor: "Finance Controller",
      action: "exception.trader_notified",
      resource: `recurring:${exc.scheduleId}`,
      result: "success",
      detail: `Dispatched payment token renewal request to ${exc.counterparty}`,
    });
    toast({
      title: "Trader notification sent",
      description: `Encrypted token renewal link dispatched to ${exc.counterparty}.`,
    });
  };

  const handleRetryLogEntry = (entry: GenerationLogEntry) => {
    setLogs((prev) =>
      prev.map((item) =>
        item.id === entry.id
          ? {
              ...item,
              dispatchStatus: "Sent (Delivered)",
              settlementStatus: "Dispatched (Retry OK)",
              failed: false,
            }
          : item
      )
    );
    setSchedules((prev) =>
      prev.map((s) =>
        s.id === entry.scheduleId ? { ...s, status: "Active", lastRun: "Retried · 100%", lastRunOk: true } : s
      )
    );
    setExceptions((prev) => prev.filter((e) => e.scheduleId !== entry.scheduleId));
    recordAudit({
      actor: "Finance Controller",
      action: "invoice.dispatch_retried",
      resource: `invoice:${entry.invoiceNo}`,
      result: "success",
      detail: `Re-dispatched ${entry.invoiceNo} for ${entry.traderName}`,
    });
    toast({
      title: "Invoice re-dispatched",
      description: `${entry.invoiceNo} successfully delivered via primary SMTP relay.`,
    });
  };

  const handleDownloadInvoicePdf = (invoiceNo: string, traderName: string, amount: number) => {
    downloadJsonBlob(`${invoiceNo.toLowerCase()}-receipt.json`, {
      invoiceNo,
      traderName,
      amountUsd: amount,
      attestation: "SEC Rule 17a-4 WORM Receipt",
      generatedAt: new Date().toISOString(),
    });
    recordAudit({
      actor: "Finance Controller",
      action: "invoice.receipt_downloaded",
      resource: `invoice:${invoiceNo}`,
      result: "success",
      detail: `Downloaded cryptographic receipt for ${invoiceNo}`,
    });
    toast({
      title: "Invoice receipt downloaded",
      description: `${invoiceNo} structured receipt exported.`,
    });
  };

  const freqCounts = React.useMemo(() => {
    return {
      All: schedules.length,
      Daily: schedules.filter((s) => s.frequency === "Daily").length,
      Weekly: schedules.filter((s) => s.frequency === "Weekly").length,
      Monthly: schedules.filter((s) => s.frequency === "Monthly").length,
      Quarterly: schedules.filter((s) => s.frequency === "Quarterly").length,
      Yearly: schedules.filter((s) => s.frequency === "Yearly").length,
    };
  }, [schedules]);

  const filteredSchedules = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = schedules.filter((s) => {
      if (freqFilter !== "All" && s.frequency !== freqFilter) return false;
      if (statusFilter !== "All" && s.status !== statusFilter) return false;
      if (q) {
        const hay = `${s.id} ${s.title} ${s.subtitle} ${s.traderName} ${s.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === "amount") sorted.sort((a, b) => b.amount - a.amount);
    else if (sortBy === "name") sorted.sort((a, b) => a.traderName.localeCompare(b.traderName));
    else if (sortBy === "created") sorted.sort((a, b) => b.createdOrder - a.createdOrder);
    return sorted;
  }, [schedules, freqFilter, statusFilter, searchQuery, sortBy]);

  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(filteredSchedules.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedSchedules = filteredSchedules.slice((safePage - 1) * pageSize, safePage * pageSize);

  const activeCount = schedules.filter((s) => s.status === "Active").length;
  const pausedCount = schedules.filter((s) => s.status === "Paused").length;
  const totalMtdAmount = 248600 + (logs.length - INITIAL_LOGS.length) * 1250;
  const displayedLogs = showAllLogs ? logs : logs.slice(0, 3);

  const cellPad = compactDensity ? "py-2.5" : "py-4";

  return (
    <>
      <div className="flex flex-col w-full space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground">
              <span>FINANCIAL LEDGER</span>
              <span className="text-muted-foreground/60">/</span>
              <span>BILLING &amp; INVOICING</span>
              <span className="text-muted-foreground/60">/</span>
              <span className="text-primary font-bold">RECURRING INVOICES</span>
            </div>
            <h1 className="font-headline text-3xl font-semibold text-on-surface tracking-tight">Recurring Invoices</h1>
            <p className="text-sm text-muted-foreground font-normal">
              Schedule recurring billing cycles, automated invoice dispatches, and auto-settlement rules across institutional prop desks.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container text-xs text-on-surface-variant shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
              </span>
              <span className="font-mono text-[11px] font-semibold text-primary">CRON: ACTIVE (UTC)</span>
              <span className="text-muted-foreground/60">•</span>
              <span className="text-[11px] text-muted-foreground">DISPATCH NOMINAL</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                className="px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-xs tracking-wide transition-all shadow-sm flex items-center gap-1.5"
                id="btn-batch-cycle"
                type="button"
                onClick={handleRunBatchCycle}
              >
                <span>Run Batch Cycle</span>
                <span className="text-tertiary">⚡</span>
              </button>
              <button
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground hover:text-primary-foreground-container font-semibold text-xs tracking-wide transition-all shadow-md flex items-center gap-2"
                id="btn-new-schedule"
                type="button"
                onClick={openCreateDrawer}
              >
                <PortalIcon name="calendar_add_on" className="text-[18px]" />
                <span>+ New Schedule</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Active Schedules</span>
              <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                <PortalIcon name="event_repeat" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3">
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-on-surface">{activeCount}</span>
                <span className="text-xs font-semibold text-primary">Schedules</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {freqCounts.Weekly} Weekly · {freqCounts.Monthly} Monthly · {freqCounts.Quarterly} Qtr
              </p>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Paused / Idle</span>
              <span className="w-8 h-8 rounded-lg bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed-variant">
                <PortalIcon name="pause_circle" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3">
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-on-surface">{pausedCount}</span>
                <span className="text-xs font-semibold text-muted-foreground">Hold</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">Awaiting renewal or manual pause</p>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Next Scheduled Run</span>
              <span className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-primary">
                <PortalIcon name="schedule" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3">
              <span className="font-headline text-lg font-bold text-on-surface leading-tight block">May 19, 00:00 UTC</span>
              <p className="text-xs text-muted-foreground mt-1 truncate" title="Elena Althaus (Apex Pro Funding) — $1,250.00">
                Elena Althaus — $1,250.00
              </p>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">MTD Generated</span>
              <span className="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant">
                <PortalIcon name="receipt_long" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3">
              <div className="flex items-baseline gap-1">
                <span className="font-headline text-2xl font-bold text-on-surface">
                  ${(totalMtdAmount / 1000).toFixed(1)}k
                </span>
                <span className="text-[11px] font-semibold text-muted-foreground">/ {181 + logs.length} Inv</span>
              </div>
              <p className="text-xs text-primary font-medium mt-1 flex items-center gap-1">
                <PortalIcon name="verified" className="text-[14px]" />
                100% Reconciled to GL
              </p>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Exceptions (7d)</span>
              <span className="w-8 h-8 rounded-lg bg-error-container flex items-center justify-center text-error">
                <PortalIcon name="error" className="text-[18px]" />
              </span>
            </div>
            <div className="mt-3">
              <div className="flex items-baseline gap-2">
                <span className="font-headline text-2xl font-bold text-error">{exceptions.length}</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-error-container text-destructive-foreground-container">
                  {exceptions.length > 0 ? "Critical" : "Clear"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {exceptions.length > 0 ? `${exceptions.length} active alert(s)` : "All relays healthy"}
              </p>
            </div>
          </div>
        </div>

        {exceptions.length > 0 && (
          <div className="rounded-xl bg-error-container/40 p-5 shadow-sm">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-error text-destructive-foreground flex items-center justify-center shrink-0">
                  <PortalIcon name="warning" className="text-[22px]" />
                </div>
                <div>
                  <h2 className="font-headline text-base font-bold text-on-surface">
                    {exceptions.length} Automated Invoicing Run{exceptions.length > 1 ? "s" : ""} Encountered Errors
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Immediate manual intervention or retry required to prevent automated ledger breach.
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-error/15 text-error">
                Rule 17a-4 Discrepancy Flag
              </span>
            </div>
            <div className="space-y-2.5 mt-2">
              {exceptions.map((exc) => (
                <div
                  key={exc.id}
                  className="bg-surface-container-lowest/90 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs"
                >
                  <div className="flex items-start md:items-center gap-3">
                    <span className="font-mono text-xs font-bold px-2 py-1 rounded bg-surface-container-high text-on-surface">
                      {exc.shortCode}
                    </span>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-on-surface">{exc.title}</span>
                        <span className="text-xs text-muted-foreground">· {exc.counterparty}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-error font-medium mt-0.5">
                        <PortalIcon name={exc.icon} className="text-[14px]" />
                        <span>{exc.errorText}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 self-end md:self-center">
                    <span className="font-headline font-bold text-sm text-on-surface">
                      ${exc.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </span>
                    {exc.type === "smtp" ? (
                      <>
                        <button
                          className="px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-xs font-semibold text-on-surface transition-colors"
                          type="button"
                          onClick={() => setInspectScheduleId(exc.scheduleId)}
                        >
                          Inspect Log
                        </button>
                        <button
                          className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-container text-primary-foreground hover:text-primary-foreground-container text-xs font-semibold transition-colors flex items-center gap-1"
                          type="button"
                          onClick={() => handleResolveException(exc, "retry")}
                        >
                          <PortalIcon name="refresh" className="text-[14px]" />
                          <span>Retry Send</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className="px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-xs font-semibold text-on-surface transition-colors"
                          type="button"
                          onClick={() => handleResolveException(exc, "skip")}
                        >
                          Skip &amp; Log
                        </button>
                        <button
                          className="px-3 py-1.5 rounded-lg bg-tertiary-container hover:bg-tertiary text-on-tertiary-container hover:text-on-tertiary text-xs font-semibold transition-colors flex items-center gap-1"
                          type="button"
                          onClick={() => handleResolveException(exc, "notify")}
                        >
                          <PortalIcon name="mail" className="text-[14px]" />
                          <span>Notify Trader</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[18px]" />
              <input
                className="w-full bg-surface-container-low ps-9 pe-4 py-2.5 rounded-xl text-xs text-on-surface placeholder-tsc focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                id="schedule-search"
                placeholder="Search schedule, trader, company, or reference..."
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="font-medium">
                Showing <strong className="text-on-surface font-bold">{filteredSchedules.length}</strong> of{" "}
                {schedules.length} recurring billing profiles
              </span>
              <button
                className="p-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant transition-colors"
                title="Export CSV"
                type="button"
                onClick={() => {
                  exportToCsv(
                    "recurring-billing-schedules.csv",
                    filteredSchedules.map((s) => ({
                      ScheduleID: s.id,
                      Title: s.title,
                      Trader: s.traderName,
                      Frequency: s.frequency,
                      NextIssueDate: s.nextIssueDate,
                      Amount: s.amount,
                      Currency: s.currency,
                      Status: s.status,
                    }))
                  );
                  toast({ title: "Schedules exported", description: `Exported ${filteredSchedules.length} recurring billing profiles.` });
                }}
              >
                <PortalIcon name="download" className="text-[18px]" />
              </button>
              <button
                className={`p-2 rounded-lg transition-colors ${
                  compactDensity
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface-container-low hover:bg-surface-container text-on-surface-variant"
                }`}
                title="Toggle Column Density"
                type="button"
                onClick={() => setCompactDensity((v) => !v)}
              >
                <PortalIcon name="view_column" className="text-[18px]" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              {(["All", "Weekly", "Monthly", "Quarterly", "Yearly"] as const).map((freq) => {
                const active = freqFilter === freq;
                const count = freqCounts[freq];
                return (
                  <button
                    key={freq}
                    type="button"
                    className={`px-3 py-1.5 rounded-xl text-xs transition-colors ${
                      active
                        ? "font-semibold bg-primary text-primary-foreground shadow-xs"
                        : "font-medium bg-surface-container hover:bg-surface-container-high text-on-surface-variant"
                    }`}
                    onClick={() => {
                      setFreqFilter(freq);
                      setCurrentPage(1);
                    }}
                  >
                    {freq === "All" ? `All Frequencies (${count})` : `${freq} (${count})`}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 bg-surface-container-low px-3 py-1.5 rounded-xl text-xs text-muted-foreground font-medium">
                <span>Status:</span>
                <select
                  className="bg-transparent text-on-surface font-semibold focus:outline-none cursor-pointer"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as "All" | ScheduleStatus);
                    setCurrentPage(1);
                  }}
                >
                  <option value="All">All Statuses</option>
                  <option value="Active">Active Only</option>
                  <option value="Paused">Paused</option>
                  <option value="Failed">Failed / Exception</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5 bg-surface-container-low px-3 py-1.5 rounded-xl text-xs text-muted-foreground font-medium">
                <span>Sort:</span>
                <select
                  className="bg-transparent text-on-surface font-semibold focus:outline-none cursor-pointer"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as "next" | "amount" | "name" | "created")}
                >
                  <option value="next">Next Run (Nearest)</option>
                  <option value="amount">Amount (High to Low)</option>
                  <option value="name">Trader Name (A-Z)</option>
                  <option value="created">Schedule Created</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 flex items-center justify-between bg-surface-container-low/40">
            <div className="flex items-center gap-2">
              <PortalIcon name="calendar_view_week" className="text-primary text-[20px]" />
              <h3 className="font-headline text-base font-semibold text-on-surface">Active Recurring Schedules</h3>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="w-2 h-2 rounded-full bg-primary"></span>
              Auto-Sync Enabled (NY4 Match)
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="bg-surface-container-low text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 px-5">Schedule &amp; Plan</th>
                  <th className="py-3 px-5">Trader / Counterparty</th>
                  <th className="py-3 px-4">Cadence</th>
                  <th className="py-3 px-4">Next Issue Date</th>
                  <th className="py-3 px-4 text-end">Invoice Amount</th>
                  <th className="py-3 px-4">Automations</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Last Run</th>
                  <th className="py-3 px-5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="text-xs divide-y divide-surface-container-low font-normal text-on-surface">
                {pagedSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-muted-foreground">
                      No recurring schedules match your active search or filters.
                    </td>
                  </tr>
                ) : (
                  pagedSchedules.map((sched) => {
                    const isFailed = sched.status === "Failed";
                    const isPaused = sched.status === "Paused";
                    return (
                      <tr
                        key={sched.id}
                        className={
                          isFailed
                            ? "bg-error-container/20 hover:bg-error-container/30 transition-colors"
                            : "hover:bg-surface-container-low/60 transition-colors"
                        }
                      >
                        <td className={`${cellPad} px-5`}>
                          <div className="flex flex-col">
                            <button
                              type="button"
                              className={`font-mono text-[11px] font-semibold text-left hover:underline ${
                                isFailed ? "text-error" : isPaused ? "text-muted-foreground" : "text-primary"
                              }`}
                              onClick={() => setInspectScheduleId(sched.id)}
                            >
                              {sched.id}
                            </button>
                            <span className="font-semibold text-on-surface text-sm mt-0.5">{sched.title}</span>
                            <span className={`text-[11px] ${isFailed ? "text-error font-medium" : "text-muted-foreground"}`}>
                              {sched.subtitle}
                            </span>
                          </div>
                        </td>
                        <td className={`${cellPad} px-5`}>
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-8 h-8 rounded-full font-bold flex items-center justify-center shrink-0 text-xs ${sched.avatarBg}`}
                            >
                              {sched.initials}
                            </div>
                            <div className="flex flex-col min-w-0">
                              <span className="font-semibold text-on-surface truncate">{sched.traderName}</span>
                              <span className="text-[11px] text-muted-foreground truncate">{sched.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className={`${cellPad} px-4 whitespace-nowrap`}>
                          <span className="px-2.5 py-1 rounded-full bg-surface-container text-[11px] font-semibold text-muted-foreground">
                            {sched.cadenceLabel}
                          </span>
                        </td>
                        <td className={`${cellPad} px-4 whitespace-nowrap`}>
                          <div className="flex flex-col">
                            <span className={`font-medium ${isFailed ? "text-error" : isPaused ? "text-muted-foreground" : "text-on-surface"}`}>
                              {sched.nextIssueDate}
                            </span>
                            <span
                              className={`text-[10px] ${
                                isFailed ? "text-error font-bold" : sched.status === "Active" ? "text-primary font-bold" : "text-muted-foreground"
                              }`}
                            >
                              {sched.nextRunRelative}
                            </span>
                          </div>
                        </td>
                        <td className={`${cellPad} px-4 text-end whitespace-nowrap`}>
                          <span className="font-headline font-bold text-sm text-on-surface">
                            ${sched.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </span>
                          <span className="text-[10px] text-muted-foreground block">{sched.currency}</span>
                        </td>
                        <td className={`${cellPad} px-4 whitespace-nowrap`}>
                          <div className="flex flex-col gap-1">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full w-fit ${
                                isFailed
                                  ? "text-error bg-error-container"
                                  : sched.autoDispatch
                                  ? "text-primary bg-primary-fixed/50"
                                  : "text-muted-foreground bg-surface-container"
                              }`}
                            >
                              <PortalIcon
                                name={isFailed ? "error" : sched.autoDispatch ? "send" : "pause"}
                                className="text-[12px]"
                              />
                              {isFailed ? "Dispatch Stalled" : sched.autoDispatch ? "Auto-Dispatched" : "Draft Only"}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground bg-surface-container px-2 py-0.5 rounded-full w-fit">
                              <PortalIcon
                                name={sched.autoDebit ? "credit_card" : "account_balance"}
                                className="text-[12px]"
                              />
                              {sched.autoDebit ? "Auto-Debit" : "Wire / Manual"}
                            </span>
                          </div>
                        </td>
                        <td className={`${cellPad} px-4 whitespace-nowrap`}>
                          {sched.status === "Active" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                              Active
                            </span>
                          )}
                          {sched.status === "Paused" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground"></span>
                              Paused
                            </span>
                          )}
                          {sched.status === "Failed" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-error-container text-destructive-foreground-container text-[11px] font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                              Failed
                            </span>
                          )}
                        </td>
                        <td className={`${cellPad} px-4 whitespace-nowrap`}>
                          <div
                            className={`flex items-center gap-1 text-xs font-medium ${
                              isFailed ? "text-error font-semibold" : sched.lastRunOk ? "text-primary" : "text-muted-foreground"
                            }`}
                          >
                            <PortalIcon
                              name={isFailed ? "cancel" : isPaused ? "history" : "check_circle"}
                              className="text-[14px]"
                            />
                            <span>{sched.lastRun}</span>
                          </div>
                        </td>
                        <td className={`${cellPad} px-5 text-center whitespace-nowrap`}>
                          <div className="flex items-center justify-center gap-1">
                            <button
                              className={`p-1.5 rounded-lg transition-colors ${
                                isFailed
                                  ? "hover:bg-error-container text-error"
                                  : isPaused
                                  ? "text-tertiary opacity-50 hover:bg-surface-container"
                                  : "hover:bg-surface-container text-tertiary"
                              }`}
                              title={isFailed ? "Retry Now ⚡" : "Run Now ⚡"}
                              type="button"
                              onClick={() => executeSingleSchedule(sched)}
                            >
                              <PortalIcon name={isFailed ? "replay" : "bolt"} className="text-[18px]" />
                            </button>
                            <button
                              className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground hover:text-on-surface transition-colors"
                              title="Edit Schedule"
                              type="button"
                              onClick={() => openEditDrawer(sched)}
                            >
                              <PortalIcon name="edit" className="text-[18px]" />
                            </button>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={sched.status !== "Paused"}
                              aria-label={`Toggle ${sched.id} active`}
                              className={`relative inline-flex items-center cursor-pointer ml-1 w-8 h-4 rounded-full transition-colors ${
                                sched.status !== "Paused" ? "bg-primary justify-end" : "bg-surface-container-highest justify-start"
                              } p-0.5`}
                              onClick={() => handleToggleScheduleStatus(sched)}
                            >
                              <span className="bg-white rounded-full h-3 w-3 shadow-xs transition-all"></span>
                            </button>
                            <button
                              className="p-1.5 rounded-lg hover:bg-surface-container text-muted-foreground transition-colors"
                              title="Inspect Schedule"
                              type="button"
                              onClick={() => setInspectScheduleId(sched.id)}
                            >
                              <PortalIcon name="more_vert" className="text-[18px]" />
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

          <div className="px-6 py-3.5 bg-surface-container-low/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
            <div>
              <span>
                Showing{" "}
                <strong className="text-on-surface">
                  {filteredSchedules.length === 0 ? 0 : (safePage - 1) * pageSize + 1} -{" "}
                  {Math.min(safePage * pageSize, filteredSchedules.length)}
                </strong>{" "}
                of {filteredSchedules.length} profiles
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold disabled:opacity-40 transition-colors"
                disabled={safePage <= 1}
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    className={`w-7 h-7 rounded-lg transition-colors ${
                      pageNum === safePage
                        ? "bg-primary text-primary-foreground font-bold"
                        : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                    }`}
                    onClick={() => setCurrentPage(pageNum)}
                  >
                    {pageNum}
                  </button>
                ))}
              </div>
              <button
                className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold disabled:opacity-40 transition-colors"
                disabled={safePage >= totalPages}
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <PortalIcon name="history_edu" className="text-primary text-[20px]" />
                <h3 className="font-headline text-lg font-semibold text-on-surface">
                  Recent Generation Log (Automated Cadence Execution)
                </h3>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Historical audit record of invoices materialized and dispatched via active recurring cron jobs.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
                type="button"
                onClick={() => setShowAllLogs((v) => !v)}
              >
                <span>{showAllLogs ? "Show Latest 3" : `View Full Generation Blotter (${logs.length})`}</span>
                <PortalIcon name="arrow_forward" className="text-[16px]" />
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="bg-surface-container-low text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 px-4">Generated Timestamp (UTC)</th>
                  <th className="py-3 px-4">Originating Schedule</th>
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-4">Trader / Account</th>
                  <th className="py-3 px-4 text-end">Billed Amount</th>
                  <th className="py-3 px-4">Dispatch Status</th>
                  <th className="py-3 px-4">Settlement Status</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low text-on-surface">
                {displayedLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-surface-container-low/40 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-[11px] text-muted-foreground">{entry.timestamp}</td>
                    <td className="py-3.5 px-4">
                      <span className="font-medium text-on-surface">{entry.scheduleId}</span>
                      <span className="text-[11px] text-muted-foreground block">{entry.scheduleLabel}</span>
                    </td>
                    <td className={`py-3.5 px-4 font-mono font-semibold ${entry.failed ? "text-error" : "text-primary"}`}>
                      <button
                        type="button"
                        className="hover:underline"
                        onClick={() => setInspectScheduleId(entry.scheduleId)}
                      >
                        {entry.invoiceNo}
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-6 h-6 rounded-full font-bold flex items-center justify-center text-[10px] ${entry.traderBg}`}
                        >
                          {entry.traderInitials}
                        </span>
                        <span className="font-medium">{entry.traderName}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-end font-headline font-bold text-on-surface">
                      ${entry.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} USD
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                          entry.failed ? "text-error" : "text-primary"
                        }`}
                      >
                        <PortalIcon name={entry.failed ? "error" : "mark_email_read"} className="text-[14px]" />
                        {entry.dispatchStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          entry.failed
                            ? "bg-error-container text-destructive-foreground-container"
                            : entry.settlementStatus.includes("Auto-Paid")
                            ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                            : "bg-secondary-container text-on-secondary-container"
                        }`}
                      >
                        {entry.settlementStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-2 text-xs">
                        <button
                          className="text-primary hover:underline font-semibold flex items-center gap-0.5"
                          type="button"
                          onClick={() => setInspectScheduleId(entry.scheduleId)}
                        >
                          <span>View</span>
                          <PortalIcon name="open_in_new" className="text-[12px]" />
                        </button>
                        <span className="text-muted-foreground/60">•</span>
                        {entry.failed ? (
                          <button
                            className="text-error hover:underline font-semibold flex items-center gap-0.5"
                            type="button"
                            onClick={() => handleRetryLogEntry(entry)}
                          >
                            <span>Retry</span>
                            <PortalIcon name="refresh" className="text-[12px]" />
                          </button>
                        ) : (
                          <button
                            className="text-muted-foreground hover:text-on-surface font-semibold flex items-center gap-0.5"
                            type="button"
                            onClick={() => handleDownloadInvoicePdf(entry.invoiceNo, entry.traderName, entry.amount)}
                          >
                            <span>PDF</span>
                            <PortalIcon name="download" className="text-[12px]" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl bg-surface-container p-4 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-surface-container-highest flex items-center justify-center text-on-surface shrink-0">
              <PortalIcon name="verified_user" className="text-[18px]" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="font-bold text-on-surface">SEC Rule 17a-4 &amp; FINRA Rule 4511 Attestation</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-primary/10 text-primary font-bold">IMMUTABLE WORM</span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                All recurrent invoicing dispatches are cryptographically hashed and indexed to the distributed custody vault.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-mono">
            <div className="flex items-center gap-1">
              <span className="text-muted-foreground">Merkle Hash:</span>
              <span className="text-on-surface font-semibold bg-surface-container-low px-2 py-0.5 rounded">
                0x8a92f4c019d...e8812
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-muted-foreground">Ingest:</span>
              <span className="text-primary font-bold">0.42ms</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-muted-foreground">Node:</span>
              <span className="text-on-surface font-semibold">LDN-01A (Primary)</span>
            </div>
          </div>
        </div>
      </div>

      {editorOpen && (
        <>
          <div
            className="fixed inset-0 z-50 bg-[#1a2e22]/40 backdrop-blur-sm transition-opacity duration-300"
            id="slideOverBackdrop"
            onClick={() => setEditorOpen(false)}
          ></div>
          <aside
            className="fixed top-0 end-0 z-50 h-screen w-full max-w-[680px] bg-surface-bright shadow-2xl flex flex-col justify-between overflow-hidden transform translate-x-0 transition-transform duration-300 ease-out"
            id="recurringSheet"
            style={{ boxShadow: "-12px 0 36px rgba(46, 50, 48, 0.16)" }}
          >
            <div className="px-8 pt-7 pb-5 bg-surface-container-low shrink-0 shadow-sm relative">
              <div className="flex items-center justify-between mb-2">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-surface-container-highest text-[10px] font-mono font-bold tracking-widest text-on-surface-variant uppercase">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                  </span>
                  Billing Cadence Engine // SEC Rule 17a-4 Audit Compliant
                </div>
                <button
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-highest text-muted-foreground hover:text-on-surface flex items-center justify-center transition-colors"
                  id="closeSheetBtn"
                  type="button"
                  onClick={() => setEditorOpen(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <h2 className="font-headline text-2xl font-bold text-on-surface tracking-tight">
                {editingScheduleId ? `Edit Schedule (${editingScheduleId})` : "Configure Recurring Billing Schedule"}
              </h2>
              <p className="text-xs text-muted-foreground mt-1 max-w-lg leading-relaxed">
                Set automated generation frequency, billing rules, line-item templates, and auto-collection rails.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-7 bg-surface-bright">
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Billing Cadence Frequency</label>
                  <span className="text-[11px] font-mono text-primary font-semibold">Deterministic Execution</span>
                </div>
                <div className="grid grid-cols-5 gap-2 p-1.5 rounded-xl bg-surface-container text-xs font-semibold text-center">
                  {(["Daily", "Weekly", "Monthly", "Quarterly", "Yearly"] as const).map((freq) => {
                    const selected = formFrequency === freq;
                    return (
                      <button
                        key={freq}
                        type="button"
                        className={`py-2 rounded-lg transition-all flex items-center justify-center gap-1 ${
                          selected
                            ? "bg-surface-bright text-primary font-bold shadow-sm"
                            : "text-muted-foreground hover:text-on-surface"
                        }`}
                        onClick={() => setFormFrequency(freq)}
                      >
                        {selected && <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>}
                        {freq}
                      </button>
                    );
                  })}
                </div>
                <div className="p-4 rounded-xl bg-surface-container-low grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Execution Day</span>
                    <select
                      className="w-full p-2 rounded-lg bg-surface-bright font-medium text-on-surface focus:outline-none"
                      value={formExecDay}
                      onChange={(e) => setFormExecDay(e.target.value)}
                    >
                      <option>1st of month (00:00 UTC)</option>
                      <option>15th of month (00:00 UTC)</option>
                      <option>Every Monday (00:00 UTC)</option>
                      <option>Every Friday (00:00 UTC)</option>
                      <option>Quarter End (00:00 UTC)</option>
                    </select>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Short Month Fallback</span>
                    <select
                      className="w-full p-2 rounded-lg bg-surface-bright font-medium text-on-surface focus:outline-none"
                      value={formFallback}
                      onChange={(e) => setFormFallback(e.target.value)}
                    >
                      <option>Last day of month</option>
                      <option>Next business day</option>
                      <option>Previous business day</option>
                    </select>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Timezone Anchor</span>
                    <div className="p-2 rounded-lg bg-surface-bright font-mono text-[11px] text-on-surface truncate">
                      UTC (London/NY Synced)
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Counterparty &amp; Schedule Metadata</label>
                <div className="space-y-3">
                  <div>
                    <span className="block text-xs font-semibold text-on-surface mb-1">Schedule Descriptor Name</span>
                    <input
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container text-xs text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary shadow-sm"
                      type="text"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <span className="block text-xs font-semibold text-on-surface mb-1">Counterparty / Trader Name</span>
                      <input
                        className="w-full px-3.5 py-2 rounded-xl bg-surface-container text-xs text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary"
                        type="text"
                        value={formTraderName}
                        onChange={(e) => setFormTraderName(e.target.value)}
                      />
                    </div>
                    <div>
                      <span className="block text-xs font-semibold text-on-surface mb-1">Dispatch Email</span>
                      <input
                        className="w-full px-3.5 py-2 rounded-xl bg-surface-container text-xs text-on-surface font-medium focus:outline-none focus:ring-2 focus:ring-primary"
                        type="email"
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <span className="block text-xs font-semibold text-on-surface mb-1">Billing Currency</span>
                      <select
                        className="w-full px-3 py-2 rounded-xl bg-surface-container text-xs font-mono font-medium text-on-surface focus:outline-none"
                        value={formCurrency}
                        onChange={(e) => setFormCurrency(e.target.value)}
                      >
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                      </select>
                    </div>
                    <div>
                      <span className="block text-xs font-semibold text-on-surface mb-1">Effective Start</span>
                      <input
                        className="w-full px-3 py-2 rounded-xl bg-surface-container text-xs font-medium text-on-surface focus:outline-none"
                        type="date"
                        value={formStartDate}
                        onChange={(e) => setFormStartDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <span className="block text-xs font-semibold text-on-surface mb-1">Expiration / Term</span>
                      <select
                        className="w-full px-3 py-2 rounded-xl bg-surface-container text-xs font-medium text-on-surface focus:outline-none"
                        value={formTerm}
                        onChange={(e) => setFormTerm(e.target.value)}
                      >
                        <option>Perpetual (Notice)</option>
                        <option>12 Months Auto-Renew</option>
                        <option>Annual Auto-Renew</option>
                        <option>6 Cycles Fixed</option>
                      </select>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Line Items &amp; Fee Structure Template
                  </label>
                  <button
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-xs font-semibold text-primary hover:bg-surface-container-high transition-colors"
                    type="button"
                    onClick={handleAddLineItem}
                  >
                    <PortalIcon name="add" className="text-[15px]" />
                    Add Line Item
                  </button>
                </div>
                <div className="space-y-2">
                  {formLineItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <input
                          className="w-full bg-surface-bright px-2.5 py-1 rounded-lg text-xs font-bold text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                          value={item.description}
                          onChange={(e) =>
                            setFormLineItems((prev) =>
                              prev.map((li) => (li.id === item.id ? { ...li, description: e.target.value } : li))
                            )
                          }
                        />
                        <div className="text-[11px] font-mono text-muted-foreground">{item.glCode}</div>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-mono shrink-0">
                        <input
                          type="number"
                          min={1}
                          className="w-12 px-2 py-1 rounded bg-surface-bright text-on-surface text-center"
                          value={item.qty}
                          onChange={(e) =>
                            setFormLineItems((prev) =>
                              prev.map((li) =>
                                li.id === item.id ? { ...li, qty: Math.max(1, Number(e.target.value) || 1) } : li
                              )
                            )
                          }
                        />
                        <span className="text-muted-foreground">@</span>
                        <input
                          type="number"
                          min={0}
                          className="w-24 px-2 py-1 rounded bg-surface-bright text-on-surface text-end"
                          value={item.unitPrice}
                          onChange={(e) =>
                            setFormLineItems((prev) =>
                              prev.map((li) =>
                                li.id === item.id ? { ...li, unitPrice: Math.max(0, Number(e.target.value) || 0) } : li
                              )
                            )
                          }
                        />
                        <span className="font-bold text-on-surface text-sm w-20 text-end">
                          ${(item.qty * item.unitPrice).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </span>
                        <button
                          className="text-muted-foreground hover:text-error transition-colors p-1"
                          title="Remove Line Item"
                          type="button"
                          onClick={() => handleRemoveLineItem(item.id)}
                        >
                          <PortalIcon name="delete" className="text-[16px]" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="p-4 rounded-xl bg-surface-container flex items-center justify-between text-xs">
                  <div className="flex items-center gap-6">
                    <span className="text-muted-foreground">
                      Subtotal:{" "}
                      <strong className="text-on-surface font-mono">
                        ${formSubtotal.toLocaleString("en-US", { minimumFractionDigits: 2 })} {formCurrency}
                      </strong>
                    </span>
                    <span className="text-muted-foreground">
                      Tax Exempt: <strong className="text-on-surface font-mono">$0.00</strong>
                    </span>
                  </div>
                  <div className="text-end">
                    <span className="text-[11px] uppercase tracking-wider text-muted-foreground me-2">Total Due Per Cycle</span>
                    <span className="font-headline text-lg font-bold text-primary font-mono">
                      ${formSubtotal.toLocaleString("en-US", { minimumFractionDigits: 2 })} {formCurrency}
                    </span>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Automated Dispatch &amp; Collection Rails
                </label>
                <div className="space-y-2.5">
                  <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-on-surface">Auto-Dispatch Invoice on Materialization</div>
                      <div className="text-[11px] text-muted-foreground">
                        Dispatches tamper-evident cryptographic PDF to {formEmail} upon generation.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={formAutoDispatch}
                      className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                        formAutoDispatch ? "bg-primary justify-end" : "bg-surface-variant justify-start"
                      }`}
                      onClick={() => setFormAutoDispatch((v) => !v)}
                    >
                      <span className="w-5 h-5 rounded-full bg-surface-bright shadow-sm"></span>
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-on-surface">Auto-Debit via Tokenized Payment Rail</div>
                      <div className="text-[11px] text-muted-foreground">
                        Linked Card ending in <span className="font-mono font-semibold text-on-surface">•••• 4091</span> / Stripe PSP Token{" "}
                        <span className="font-mono text-primary font-semibold">#TKN-8831</span>.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={formAutoDebit}
                      className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                        formAutoDebit ? "bg-primary justify-end" : "bg-surface-variant justify-start"
                      }`}
                      onClick={() => setFormAutoDebit((v) => !v)}
                    >
                      <span className="w-5 h-5 rounded-full bg-surface-bright shadow-sm"></span>
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-on-surface">Auto-Mark as Reconciled on PSP Webhook Confirmation</div>
                      <div className="text-[11px] text-muted-foreground">
                        Posts automated balancing double-entry to General Ledger{" "}
                        <span className="font-mono font-semibold">GL #1100</span> / Accounts Receivable{" "}
                        <span className="font-mono font-semibold">AR #1200</span>.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={formAutoReconcile}
                      className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                        formAutoReconcile ? "bg-primary justify-end" : "bg-surface-variant justify-start"
                      }`}
                      onClick={() => setFormAutoReconcile((v) => !v)}
                    >
                      <span className="w-5 h-5 rounded-full bg-surface-bright shadow-sm"></span>
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold text-on-surface">Grace Period Before Escalation</div>
                      <div className="text-[11px] text-muted-foreground">
                        Duration before trading desk halts margin privilege upon settlement default.
                      </div>
                    </div>
                    <select
                      className="px-3 py-1.5 rounded-lg bg-surface-bright text-xs font-mono font-bold text-on-surface focus:outline-none"
                      value={formGrace}
                      onChange={(e) => setFormGrace(e.target.value)}
                    >
                      <option>2 Days</option>
                      <option>3 Days</option>
                      <option>5 Days</option>
                      <option>7 Days</option>
                      <option>14 Days</option>
                    </select>
                  </div>
                </div>
              </section>

              <div className="p-3.5 rounded-xl bg-secondary-container/40 flex items-start gap-3">
                <PortalIcon name="verified_user" className="text-[18px] text-tertiary shrink-0 mt-0.5" />
                <div className="text-xs text-on-secondary-container leading-relaxed">
                  <strong className="font-semibold">Rule 17a-4 Attestation:</strong> Modifying this cadence updates the automated billing daemon and logs an immutable Merkle hash tree timestamp to the institutional prop desk compliance register.
                </div>
              </div>
            </div>

            <div className="px-8 py-4 bg-surface-container-low shrink-0 flex items-center justify-between shadow-lg">
              <button
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface transition-colors"
                id="cancelBtn"
                type="button"
                onClick={() => setEditorOpen(false)}
              >
                Cancel
              </button>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-surface-container text-on-surface hover:bg-surface-container-highest transition-colors"
                  type="button"
                  onClick={() => handleSaveSchedule("Paused")}
                >
                  Save as Inactive Draft
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:opacity-95 shadow-sm transition-all flex items-center gap-2"
                  id="saveBtn"
                  type="button"
                  onClick={() => handleSaveSchedule("Active")}
                >
                  <span>Save &amp; Activate Schedule</span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </div>
            </div>
          </aside>
        </>
      )}

      {inspectedSchedule && (
        <>
          <div
            className="fixed inset-0 bg-[#1a2e22]/40 backdrop-blur-sm z-50 transition-opacity"
            onClick={() => setInspectScheduleId(null)}
          ></div>
          <aside
            className="fixed top-0 end-0 h-full w-[700px] max-w-full bg-[#faf8f5] z-50 shadow-2xl flex flex-col justify-between overflow-hidden"
            style={{ boxShadow: "-12px 0 40px -4px rgba(46, 50, 48, 0.16)" }}
          >
            <div className="px-7 pt-6 pb-5 bg-surface-container-low/90 backdrop-blur shrink-0 flex flex-col gap-3 shadow-[0_1px_4px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                  </span>
                  <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-on-surface-variant">
                    SCHEDULE INSPECTION // SEC RULE 17A-4 IMMUTABLE RECORD
                  </span>
                </div>
                <button
                  className="w-8 h-8 rounded-lg bg-surface-container hover:bg-surface-container-highest text-on-surface flex items-center justify-center transition-colors"
                  title="Close Inspector"
                  type="button"
                  onClick={() => setInspectScheduleId(null)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-2xl font-headline font-bold text-on-surface tracking-tight">
                      {inspectedSchedule.title}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-xs font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                      {inspectedSchedule.status} Cadence
                    </span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface-container-highest text-muted-foreground font-semibold">
                      {inspectedSchedule.id}
                    </span>
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <PortalIcon name="lock" className="text-[14px] text-tertiary" />
                      WORM Compliant Vault
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1 shrink-0">
                  <button
                    className="h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 flex items-center gap-1.5 shadow-sm transition-transform active:scale-95"
                    type="button"
                    onClick={() => executeSingleSchedule(inspectedSchedule)}
                  >
                    <PortalIcon name="bolt" className="text-[15px]" />
                    <span>Run Now</span>
                  </button>
                  <button
                    className="h-8 px-3 rounded-lg bg-surface-container-high hover:bg-surface-variant text-tertiary text-xs font-bold flex items-center gap-1.5 transition-colors"
                    type="button"
                    onClick={() => handleToggleScheduleStatus(inspectedSchedule)}
                  >
                    <PortalIcon name={inspectedSchedule.status === "Paused" ? "play_arrow" : "pause"} className="text-[15px]" />
                    <span>{inspectedSchedule.status === "Paused" ? "Resume" : "Pause"}</span>
                  </button>
                  <button
                    className="h-8 px-2.5 rounded-lg bg-surface-container hover:bg-surface-container-highest text-muted-foreground text-xs font-semibold flex items-center transition-colors"
                    title="Edit Schedule"
                    type="button"
                    onClick={() => openEditDrawer(inspectedSchedule)}
                  >
                    <PortalIcon name="edit" className="text-[16px]" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-7 py-5 space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-surface-container-low p-4 rounded-xl shadow-[0_1px_4px_rgba(0,0,0,0.03)]">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Execution Cadence</span>
                  <span className="text-sm font-bold text-on-surface">{inspectedSchedule.cadenceLabel}</span>
                  <span className="text-[10px] text-primary font-medium">{inspectedSchedule.nextIssueDate}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Cycle Amount</span>
                  <span className="text-sm font-bold text-on-surface font-headline">
                    ${inspectedSchedule.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </span>
                  <span className="text-[10px] text-muted-foreground">Fixed tier fee</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Lifetime Invoiced</span>
                  <span className="text-sm font-bold text-on-surface font-headline">
                    ${inspectedSchedule.lifetimeInvoiced.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </span>
                  <span className="text-[10px] text-muted-foreground">{inspectedSchedule.cyclesExecuted} cycles executed</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Success Health</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-primary font-mono">
                      {inspectedSchedule.status === "Failed" ? "92%" : "100%"}
                    </span>
                    <PortalIcon name="verified" className="text-primary text-[14px]" />
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    {inspectedSchedule.status === "Failed" ? "1 active relay exception" : "0 disputes · 0 failed"}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground font-label">
                    Counterparty &amp; Settlement Target
                  </span>
                  <span className="text-[11px] font-mono text-muted-foreground">KYC: L3 VERIFIED</span>
                </div>
                <div className="bg-surface-container-low rounded-xl p-4.5 flex flex-col gap-4 shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-headline font-bold text-base shadow-sm">
                        {inspectedSchedule.initials}
                      </div>
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-on-surface font-headline">{inspectedSchedule.traderName}</span>
                          <span className="text-[11px] px-1.5 py-0.2 rounded bg-surface-container font-medium text-muted-foreground">
                            Trader ID: {inspectedSchedule.traderId}
                          </span>
                          <span className="text-xs">{inspectedSchedule.countryFlag}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                          <span>{inspectedSchedule.email}</span>
                          <span>•</span>
                          <span className="text-primary font-medium">{inspectedSchedule.subtitle}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-end">
                      <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider block">Prop Account</span>
                      <span className="font-mono text-xs font-bold text-on-surface">{inspectedSchedule.mt5Account}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-3 bg-surface-container/60 p-3 rounded-lg">
                    <div className="flex items-start gap-2.5">
                      <PortalIcon name="credit_card" className="text-[18px] text-primary mt-0.5" />
                      <div className="flex flex-col">
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Settlement Rail</span>
                        <span className="text-xs font-semibold text-on-surface mt-0.5">{inspectedSchedule.paymentRail}</span>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <PortalIcon name="account_tree" className="text-[18px] text-tertiary mt-0.5" />
                      <div className="flex flex-col">
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">GL Ingress Destination</span>
                        <span className="text-xs font-mono font-semibold text-on-surface mt-0.5">
                          {inspectedSchedule.glDestination}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground font-label">
                  Billing Blueprint Breakdown
                </span>
                <div className="bg-surface-container rounded-lg p-3 space-y-2">
                  {inspectedSchedule.lineItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface-container-highest text-muted-foreground">
                          QTY {item.qty}
                        </span>
                        <span className="font-medium text-on-surface">{item.description}</span>
                      </div>
                      <span className="font-mono font-bold text-on-surface">
                        ${(item.qty * item.unitPrice).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  ))}
                  <div className="pt-2 flex items-center justify-between text-xs font-bold bg-surface-container-high/60 -mx-3 -mb-3 px-3 py-2 rounded-b-lg">
                    <span className="text-muted-foreground uppercase tracking-wider text-[10px]">Net Recurring Charge</span>
                    <span className="font-mono text-sm text-primary font-headline">
                      ${inspectedSchedule.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}{" "}
                      {inspectedSchedule.currency}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground font-label">
                      Execution History Ledger
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface-container-highest text-muted-foreground font-mono">
                      Recent Cycles
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground font-mono">Real-time Block Proof</span>
                </div>
                <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-[0_1px_4px_rgba(0,0,0,0.02)]">
                  <table className="w-full text-start text-xs">
                    <thead className="bg-surface-container text-muted-foreground text-[10px] font-bold uppercase tracking-wider">
                      <tr>
                        <th className="py-2.5 ps-4 pe-2">Execution Date</th>
                        <th className="py-2.5 px-2">Invoice #</th>
                        <th className="py-2.5 px-2">Amount</th>
                        <th className="py-2.5 px-2">Dispatch</th>
                        <th className="py-2.5 pe-4 ps-2 text-end">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y-0 text-on-surface text-[11px]">
                      {["May 1, 2025", "Apr 1, 2025", "Mar 1, 2025"].map((dt, idx) => {
                        const invNo = `INV-2025-0${720 - idx * 130}`;
                        return (
                          <tr key={invNo} className="hover:bg-surface-container/50 transition-colors">
                            <td className="py-3 ps-4 pe-2 font-medium">{dt}</td>
                            <td className="py-3 px-2 font-mono font-semibold text-primary">{invNo}</td>
                            <td className="py-3 px-2 font-mono font-bold">
                              ${inspectedSchedule.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                            </td>
                            <td className="py-3 px-2">
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary">
                                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                                Delivered
                              </span>
                            </td>
                            <td className="py-3 pe-4 ps-2 text-end whitespace-nowrap">
                              <button
                                className="p-1 rounded hover:bg-surface-container text-muted-foreground hover:text-on-surface"
                                title="Preview Receipt"
                                type="button"
                                onClick={() =>
                                  toast({
                                    title: `Receipt ${invNo}`,
                                    description: `${inspectedSchedule.traderName} — $${inspectedSchedule.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} Settled.`,
                                  })
                                }
                              >
                                <PortalIcon name="open_in_new" className="text-[15px]" />
                              </button>
                              <button
                                className="p-1 rounded hover:bg-surface-container text-muted-foreground hover:text-on-surface"
                                title="Download Receipt"
                                type="button"
                                onClick={() =>
                                  handleDownloadInvoicePdf(invNo, inspectedSchedule.traderName, inspectedSchedule.amount)
                                }
                              >
                                <PortalIcon name="download" className="text-[15px]" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="p-6 bg-surface-container-low shrink-0 flex flex-col gap-3 shadow-[0_-2px_12px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between text-[11px] px-3.5 py-2 rounded-lg bg-surface-container font-mono text-muted-foreground">
                <div className="flex items-center gap-2">
                  <PortalIcon name="shield_lock" className="text-primary text-[15px]" />
                  <span>MERKLE: 0x7c4e28a9b1...f08812</span>
                </div>
                <span className="text-[10px] font-semibold tracking-wider text-on-surface-variant">SIGNED BY HSM-LDN-01</span>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  className="h-10 px-3.5 rounded-xl bg-error-container/60 hover:bg-error-container text-error text-xs font-bold flex items-center gap-1.5 transition-colors"
                  type="button"
                  onClick={() => handleDeleteSchedule(inspectedSchedule)}
                >
                  <PortalIcon name="delete" className="text-[16px]" />
                  <span>Delete Schedule</span>
                </button>
                <div className="flex items-center gap-2.5">
                  <button
                    className="h-10 px-4 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold flex items-center gap-1.5 transition-colors"
                    type="button"
                    onClick={() => {
                      downloadJsonBlob(`${inspectedSchedule.id.toLowerCase()}-worm-certificate.json`, {
                        schedule: inspectedSchedule,
                        regulation: "SEC Rule 17a-4 / FINRA Rule 4511",
                        merkleRoot: "0x7c4e28a9b1f08812",
                        exportedAt: new Date().toISOString(),
                      });
                      recordAudit({
                        actor: "Finance Controller",
                        action: "schedule.certificate_exported",
                        resource: `recurring:${inspectedSchedule.id}`,
                        result: "success",
                        detail: `Exported WORM audit certificate for ${inspectedSchedule.id}`,
                      });
                      toast({ title: "Audit certificate downloaded", description: `${inspectedSchedule.id} SEC Rule 17a-4 certificate exported.` });
                    }}
                  >
                    <PortalIcon name="verified_user" className="text-[16px] text-tertiary" />
                    <span>Audit Certificate (PDF)</span>
                  </button>
                  <button
                    className="h-10 px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-md shadow-primary/20 flex items-center gap-2 transition-transform active:scale-95"
                    type="button"
                    onClick={() => setInspectScheduleId(null)}
                  >
                    <span>Close Inspection</span>
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
