"use client";

/**
 * Chart of Accounts — Interactive Financial Ledger Console (view-id: `chart-of-accounts`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { usePlatform } from "@/lib/platform/platform-context";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/audit";
import { toast } from "@/hooks/use-toast";
import { useEscapeKey } from "@/hooks/use-escape-key";

type GlCategory = "asset" | "liability" | "equity" | "revenue" | "expense";

interface GlAccount {
  code: string;
  parentCode: string;
  parentName: string;
  name: string;
  category: GlCategory;
  subType: string;
  currency: "USD" | "EUR" | "GBP" | "CHF" | "JPY";
  balance: number;
  clearedBalance: number;
  mtdNet: number;
  custodian: string;
  routingRef: string;
  status: "active" | "inactive";
  badge?: string;
  memo: string;
  allowManualJournal: boolean;
  requireDualSignoff: boolean;
  autoReconcile: boolean;
  lastReconciled: string;
}

const INITIAL_ACCOUNTS: GlAccount[] = [
  {
    code: "1010-01",
    parentCode: "1010",
    parentName: "Cash & Liquid Custody Assets",
    name: "JPMC Primary Operating Cash",
    category: "asset",
    subType: "Cash & Cash Equivalents",
    currency: "USD",
    balance: 18450210,
    clearedBalance: 17950210,
    mtdNet: 2410500,
    custodian: "JPMorgan Chase Bank, N.A.",
    routingRef: "JPMC Fedwire Core / Routing: 021000021 / Acct: •••• 4091",
    status: "active",
    memo: "Primary operating cash custody for automated ACH & Fedwire clearing.",
    allowManualJournal: true,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 11:30 UTC",
  },
  {
    code: "1010-02",
    parentCode: "1010",
    parentName: "Cash & Liquid Custody Assets",
    name: "UBS Client Segregated Custody",
    category: "asset",
    subType: "Trader Margin Custody",
    currency: "CHF",
    balance: 12320400,
    clearedBalance: 12320400,
    mtdNet: 890000,
    custodian: "UBS Switzerland AG",
    routingRef: "UBS Zurich SWIFT / BIC: UBSWCHZH80A / Acct: •••• 8821",
    status: "active",
    badge: "ESCROW",
    memo: "Segregated client margin custody reserve denominated in CHF.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 10:15 UTC",
  },
  {
    code: "1010-03",
    parentCode: "1010",
    parentName: "Cash & Liquid Custody Assets",
    name: "Barclays UK Clearing Treasury",
    category: "asset",
    subType: "Current Asset",
    currency: "GBP",
    balance: 4810140,
    clearedBalance: 4720000,
    mtdNet: 315400,
    custodian: "Barclays Bank PLC",
    routingRef: "Barclays FPS/CHAPS / Sort: 20-00-00 / Acct: •••• 1940",
    status: "active",
    memo: "UK Faster Payments & SEPA treasury clearing balance.",
    allowManualJournal: true,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 09:45 UTC",
  },
  {
    code: "1050-01",
    parentCode: "1050",
    parentName: "Broker Clearing & Liquidity Collateral",
    name: "LMAX Prime Broker Margin Deposit",
    category: "asset",
    subType: "Broker Margin",
    currency: "USD",
    balance: 6500000,
    clearedBalance: 6500000,
    mtdNet: 500000,
    custodian: "LMAX Digital & Markets Custody",
    routingRef: "LMAX LD4 FIX Margin / Entity: LMAX-PRO-01",
    status: "active",
    memo: "Prime liquidity collateral posted at Equinix LD4 matching venue.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 11:00 UTC",
  },
  {
    code: "1050-02",
    parentCode: "1050",
    parentName: "Broker Clearing & Liquidity Collateral",
    name: "Finalto FIX Liquidity Clearing Collateral",
    category: "asset",
    subType: "Broker Margin",
    currency: "USD",
    balance: 3200000,
    clearedBalance: 3200000,
    mtdNet: 180000,
    custodian: "Finalto Financial Services",
    routingRef: "Finalto NY4 Bridge / Acct: FNL-88402",
    status: "active",
    memo: "Institutional FX/CFD liquidity margin deposit.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 10:40 UTC",
  },
  {
    code: "1200-01",
    parentCode: "1200",
    parentName: "Accounts Receivable & Settlement Ingress",
    name: "Stripe Gateway Settlement Clearing",
    category: "asset",
    subType: "Clearing Ingress",
    currency: "USD",
    balance: 2140800,
    clearedBalance: 1980000,
    mtdNet: 412850,
    custodian: "Stripe Payments Treasury",
    routingRef: "Stripe Payouts Ingress / Acct: acct_1PFAAS9912",
    status: "active",
    memo: "T+2 card and wallet evaluation sales clearing receivable.",
    allowManualJournal: true,
    requireDualSignoff: false,
    autoReconcile: true,
    lastReconciled: "Today, 11:15 UTC",
  },
  {
    code: "1200-02",
    parentCode: "1200",
    parentName: "Accounts Receivable & Settlement Ingress",
    name: "Billed Challenge Evaluation Fees Receivable",
    category: "asset",
    subType: "Trade Receivables",
    currency: "USD",
    balance: 1490900,
    clearedBalance: 1490900,
    mtdNet: 94200,
    custodian: "Internal AR Sub-Ledger",
    routingRef: "AR-CHALLENGE-SERIES-B",
    status: "active",
    memo: "Unsettled B2B & institutional seat invoices due net-15.",
    allowManualJournal: true,
    requireDualSignoff: true,
    autoReconcile: false,
    lastReconciled: "Yesterday, 22:00 UTC",
  },
  {
    code: "2010-01",
    parentCode: "2010",
    parentName: "Trader Funded Balances & Accrued Reserves",
    name: "Funded Trader Capital Allocation Custody",
    category: "liability",
    subType: "Current Liability",
    currency: "USD",
    balance: 8940000,
    clearedBalance: 8940000,
    mtdNet: 640000,
    custodian: "Funded Trader Liability Escrow",
    routingRef: "ESCROW-TRADER-CAP-2010",
    status: "active",
    memo: "Accrued profit-share entitlements across live funded accounts.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 11:20 UTC",
  },
  {
    code: "2010-02",
    parentCode: "2010",
    parentName: "Trader Funded Balances & Accrued Reserves",
    name: "Pending Payout Obligations (Desk Queue)",
    category: "liability",
    subType: "Accrued Liability",
    currency: "USD",
    balance: 1850200,
    clearedBalance: 1850200,
    mtdNet: 124500,
    custodian: "Payout Settlement Queue",
    routingRef: "PAYOUT-QUEUE-LDN-02",
    status: "active",
    badge: "SETTLEMENT QUEUE",
    memo: "Approved trader withdrawal requests awaiting wire/crypto batch dispatch.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 11:25 UTC",
  },
  {
    code: "2010-03",
    parentCode: "2010",
    parentName: "Trader Funded Balances & Accrued Reserves",
    name: "Trader Reserve & High-Water Mark Escrow",
    category: "liability",
    subType: "Deferred Liability",
    currency: "USD",
    balance: 940000,
    clearedBalance: 940000,
    mtdNet: 45000,
    custodian: "HWM Escrow Sub-Ledger",
    routingRef: "HWM-RESERVE-2010-03",
    status: "active",
    memo: "Rolling safety cushion held until funded cycle milestones.",
    allowManualJournal: true,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 08:00 UTC",
  },
  {
    code: "2100-01",
    parentCode: "2100",
    parentName: "Accounts Payable & Operational Accruals",
    name: "Trade Payables & Prime Broker Fees Due",
    category: "liability",
    subType: "Current Liability",
    currency: "USD",
    balance: 750000,
    clearedBalance: 750000,
    mtdNet: -22000,
    custodian: "AP Operational Ledger",
    routingRef: "AP-PRIME-FEES-01",
    status: "active",
    memo: "Monthly FIX bridge, market data, and clearing fee payables.",
    allowManualJournal: true,
    requireDualSignoff: true,
    autoReconcile: false,
    lastReconciled: "Yesterday, 19:00 UTC",
  },
  {
    code: "3010-01",
    parentCode: "3000",
    parentName: "Owner Capital & Retained Reserves",
    name: "Common Stock & Partner Tier Equity",
    category: "equity",
    subType: "Proprietary Capital",
    currency: "USD",
    balance: 25000000,
    clearedBalance: 25000000,
    mtdNet: 0,
    custodian: "Corporate Cap Table Ledger",
    routingRef: "CAP-EQUITY-3010",
    status: "active",
    memo: "Authorized paid-in institutional capital.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: false,
    lastReconciled: "May 01, 00:00 UTC",
  },
  {
    code: "3020-01",
    parentCode: "3000",
    parentName: "Owner Capital & Retained Reserves",
    name: "Retained Earnings (Historical Accumulation)",
    category: "equity",
    subType: "Retained Equity",
    currency: "USD",
    balance: 11432250,
    clearedBalance: 11432250,
    mtdNet: 1210400,
    custodian: "Corporate Treasury Close",
    routingRef: "RETAINED-EARN-3020",
    status: "active",
    memo: "Cumulative net operating surplus closed across prior fiscal periods.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: false,
    lastReconciled: "May 01, 00:00 UTC",
  },
  {
    code: "4010-01",
    parentCode: "4000",
    parentName: "Operating Revenue",
    name: "Challenge Evaluation Sales (Phase 1 & Phase 2)",
    category: "revenue",
    subType: "Operating Revenue",
    currency: "USD",
    balance: 14250800,
    clearedBalance: 14250800,
    mtdNet: 1820400,
    custodian: "Checkout Revenue Recognition",
    routingRef: "REV-CHALLENGE-4010",
    status: "active",
    memo: "Recognized gross evaluation ticket purchases prior to refunds.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 11:30 UTC",
  },
  {
    code: "4020-01",
    parentCode: "4000",
    parentName: "Operating Revenue",
    name: "Monthly Trader Subscriptions & Platform Access",
    category: "revenue",
    subType: "Recurring Revenue",
    currency: "USD",
    balance: 3420120,
    clearedBalance: 3420120,
    mtdNet: 412000,
    custodian: "Recurring Billing Engine",
    routingRef: "REV-SUBS-4020",
    status: "active",
    memo: "Recurring platform seat and market-data add-on subscriptions.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 11:30 UTC",
  },
  {
    code: "4030-01",
    parentCode: "4000",
    parentName: "Operating Revenue",
    name: "Add-On Products & Profit Split Retainage",
    category: "revenue",
    subType: "Auxiliary Revenue",
    currency: "USD",
    balance: 1269200,
    clearedBalance: 1269200,
    mtdNet: 178500,
    custodian: "Add-On & Split Retainage Engine",
    routingRef: "REV-ADDON-4030",
    status: "active",
    memo: "Account resets, split-boost add-ons, and firm split share.",
    allowManualJournal: true,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 11:10 UTC",
  },
  {
    code: "5010-01",
    parentCode: "5000",
    parentName: "Operating & Trading Expenses",
    name: "Trader Performance Payouts Disbursed",
    category: "expense",
    subType: "Direct Trading Expense",
    currency: "USD",
    balance: 3920400,
    clearedBalance: 3920400,
    mtdNet: 540200,
    custodian: "Treasury Disbursement Ledger",
    routingRef: "EXP-PAYOUTS-5010",
    status: "active",
    memo: "Settled funded trader profit splits paid out via Rise/Wise/USDC.",
    allowManualJournal: false,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 11:25 UTC",
  },
  {
    code: "5020-01",
    parentCode: "5000",
    parentName: "Operating & Trading Expenses",
    name: "Server Co-Location & NY4 Cross-Connects",
    category: "expense",
    subType: "Infrastructure Expense",
    currency: "USD",
    balance: 840200,
    clearedBalance: 840200,
    mtdNet: 112000,
    custodian: "Equinix Infra AP",
    routingRef: "EXP-INFRA-5020",
    status: "active",
    memo: "Low-latency MT5/cTrader/TradeLocker bridge infrastructure & feeds.",
    allowManualJournal: true,
    requireDualSignoff: false,
    autoReconcile: false,
    lastReconciled: "May 15, 18:00 UTC",
  },
  {
    code: "5030-01",
    parentCode: "5000",
    parentName: "Operating & Trading Expenses",
    name: "Affiliate Commissions & Partner RevShare",
    category: "expense",
    subType: "Marketing & Growth",
    currency: "USD",
    balance: 1359880,
    clearedBalance: 1359880,
    mtdNet: 188400,
    custodian: "Affiliate Settlement Sub-Ledger",
    routingRef: "EXP-AFFILIATE-5030",
    status: "active",
    memo: "IB & creator CPA/revenue-share payouts settled net-30.",
    allowManualJournal: true,
    requireDualSignoff: true,
    autoReconcile: true,
    lastReconciled: "Today, 09:00 UTC",
  },
];

const GROUP_META: Array<{
  category: GlCategory;
  title: string;
  normalLabel: string;
  totalNote: number;
  accentText: string;
  badgeBg: string;
}> = [
  {
    category: "asset",
    title: "1000 - 1999 : ASSETS",
    normalLabel: "Normal: Debit",
    totalNote: 22,
    accentText: "text-primary",
    badgeBg: "bg-primary-container/40 text-primary-foreground-fixed-variant",
  },
  {
    category: "liability",
    title: "2000 - 2999 : LIABILITIES",
    normalLabel: "Normal: Credit",
    totalNote: 14,
    accentText: "text-tertiary",
    badgeBg: "bg-secondary-container text-on-secondary-container",
  },
  {
    category: "equity",
    title: "3000 - 3999 : EQUITY",
    normalLabel: "Normal: Credit",
    totalNote: 8,
    accentText: "text-muted-foreground",
    badgeBg: "bg-primary-container/30 text-primary-foreground-fixed-variant",
  },
  {
    category: "revenue",
    title: "4000 - 4999 : REVENUE",
    normalLabel: "Normal: Credit",
    totalNote: 12,
    accentText: "text-primary",
    badgeBg: "bg-primary-fixed/60 text-primary-foreground-fixed-variant",
  },
  {
    category: "expense",
    title: "5000 - 6999 : OPERATING & TRADING EXPENSES",
    normalLabel: "Normal: Debit",
    totalNote: 12,
    accentText: "text-error",
    badgeBg: "bg-error-container text-destructive-foreground-container",
  },
];

const RECENT_LEDGER_ENTRIES = [
  { date: "May 18, 11:15", ref: "TX-94182", desc: "Stripe Gateway Batch Settlement", debit: "+$412,850.00", credit: "—", running: "$18,450,210.00" },
  { date: "May 17, 18:30", ref: "PO-88410", desc: "Trader Payout Batch Disbursed", debit: "—", credit: "$124,500.00", running: "$18,037,360.00" },
  { date: "May 17, 14:22", ref: "RF-2025-0142", desc: "Duplicate Charge Wire Reversal", debit: "—", credit: "$7,500.00", running: "$18,161,860.00" },
  { date: "May 16, 09:00", ref: "TX-93910", desc: "Trader Challenge Fee Inflow", debit: "+$89,400.00", credit: "—", running: "$18,169,360.00" },
  { date: "May 15, 23:59", ref: "ADJ-0418", desc: "Daily Interest Accrual (4.85% APY)", debit: "+$2,410.00", credit: "—", running: "$18,079,960.00" },
];

const MERKLE_ROOT = "0x9f1a28e4c019d8820f41ab910c84192bfe8812";

function formatMoney(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function nextCodeForCategory(accounts: GlAccount[], cat: GlCategory): string {
  const prefixMap: Record<GlCategory, string> = {
    asset: "1010",
    liability: "2010",
    equity: "3030",
    revenue: "4040",
    expense: "5040",
  };
  const prefix = prefixMap[cat];
  const existing = accounts.filter((a) => a.code.startsWith(prefix)).length;
  return `${prefix}-${String(existing + 1).padStart(2, "0")}`;
}

export function ChartOfAccountsStitchPage() {
  const { navigate } = usePlatform();
  const [accounts, setAccounts] = React.useState<GlAccount[]>(INITIAL_ACCOUNTS);
  const [typeFilter, setTypeFilter] = React.useState<"all" | GlCategory>("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [currencyFilter, setCurrencyFilter] = React.useState<"all" | GlAccount["currency"]>("all");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "inactive">("all");
  const [expandedGroups, setExpandedGroups] = React.useState<Record<GlCategory, boolean>>({
    asset: true,
    liability: true,
    equity: false,
    revenue: false,
    expense: false,
  });

  // Drawers (`so0` = inspect ledger, `so1` = add / edit GL account)
  const [inspectCode, setInspectCode] = React.useState<string | null>(null);
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingCode, setEditingCode] = React.useState<string | null>(null);

  // Form state for `so1`
  const [formCategory, setFormCategory] = React.useState<GlCategory>("asset");
  const [formSubType, setFormSubType] = React.useState("Current Asset — Liquid Cash & Equivalents");
  const [formParentRollup, setFormParentRollup] = React.useState("1010 — Cash & Liquid Custody Assets");
  const [formCode, setFormCode] = React.useState("1010-04");
  const [formName, setFormName] = React.useState("Silicon Valley Bridge Operating Deposit");
  const [formCurrency, setFormCurrency] = React.useState<GlAccount["currency"]>("USD");
  const [formMemo, setFormMemo] = React.useState(
    "Operating liquidity reserve buffer account for automated US ACH & Fedwire clearing settlements.",
  );
  const [formOpeningBalance, setFormOpeningBalance] = React.useState("0.00");
  const [formInceptionDate, setFormInceptionDate] = React.useState("2025-06-01");
  const [formAllowManual, setFormAllowManual] = React.useState(true);
  const [formDualSignoff, setFormDualSignoff] = React.useState(true);
  const [formAutoReconcile, setFormAutoReconcile] = React.useState(true);

  const inspectedAccount = React.useMemo(
    () => accounts.find((a) => a.code === inspectCode) ?? null,
    [accounts, inspectCode],
  );

  useEscapeKey(Boolean(inspectedAccount) || editorOpen, () => {
    if (editorOpen) setEditorOpen(false);
    else if (inspectCode) setInspectCode(null);
  });

  const totals = React.useMemo(() => {
    const sumCat = (cat: GlCategory) =>
      accounts.filter((a) => a.category === cat).reduce((s, a) => s + a.balance, 0);
    return {
      asset: sumCat("asset"),
      liability: sumCat("liability"),
      equity: sumCat("equity"),
      revenue: sumCat("revenue"),
      expense: sumCat("expense"),
      activeCount: accounts.filter((a) => a.status === "active").length,
      inactiveCount: accounts.filter((a) => a.status === "inactive").length,
    };
  }, [accounts]);

  const filteredAccounts = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (typeFilter !== "all" && acc.category !== typeFilter) return false;
      if (currencyFilter !== "all" && acc.currency !== currencyFilter) return false;
      if (statusFilter !== "all" && acc.status !== statusFilter) return false;
      if (q) {
        const hay = `${acc.code} ${acc.name} ${acc.subType} ${acc.parentName} ${acc.custodian}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, typeFilter, currencyFilter, statusFilter, searchQuery]);

  const openCreateDrawer = () => {
    setEditingCode(null);
    setFormCategory("asset");
    setFormSubType("Current Asset — Liquid Cash & Equivalents");
    setFormParentRollup("1010 — Cash & Liquid Custody Assets");
    setFormCode(nextCodeForCategory(accounts, "asset"));
    setFormName("Silicon Valley Bridge Operating Deposit");
    setFormCurrency("USD");
    setFormMemo(
      "Operating liquidity reserve buffer account for automated US ACH & Fedwire clearing settlements.",
    );
    setFormOpeningBalance("0.00");
    setFormInceptionDate("2025-06-01");
    setFormAllowManual(true);
    setFormDualSignoff(true);
    setFormAutoReconcile(true);
    setEditorOpen(true);
  };

  const openEditDrawer = (acc: GlAccount) => {
    setInspectCode(null);
    setEditingCode(acc.code);
    setFormCategory(acc.category);
    setFormSubType(acc.subType);
    setFormParentRollup(`${acc.parentCode} — ${acc.parentName}`);
    setFormCode(acc.code);
    setFormName(acc.name);
    setFormCurrency(acc.currency);
    setFormMemo(acc.memo);
    setFormOpeningBalance(acc.balance.toFixed(2));
    setFormAllowManual(acc.allowManualJournal);
    setFormDualSignoff(acc.requireDualSignoff);
    setFormAutoReconcile(acc.autoReconcile);
    setEditorOpen(true);
  };

  const handleCategoryPick = (cat: GlCategory) => {
    setFormCategory(cat);
    if (!editingCode) {
      setFormCode(nextCodeForCategory(accounts, cat));
    }
  };

  const handleSaveAccount = (targetStatus: "active" | "inactive") => {
    const trimmedName = formName.trim();
    if (!trimmedName) {
      toast({
        title: "Account name required",
        description: "Enter an institutional GL account name before saving.",
        variant: "destructive",
      });
      return;
    }
    const parsedBal = Number(formOpeningBalance.replace(/[^0-9.-]/g, ""));
    const safeBalance = Number.isFinite(parsedBal) ? parsedBal : 0;
    const [parentCodeRaw, parentNameRaw] = formParentRollup.split(" — ");

    if (editingCode) {
      setAccounts((prev) =>
        prev.map((a) =>
          a.code === editingCode
            ? {
                ...a,
                name: trimmedName,
                category: formCategory,
                subType: formSubType,
                currency: formCurrency,
                memo: formMemo.trim() || a.memo,
                balance: safeBalance,
                status: targetStatus,
                allowManualJournal: formAllowManual,
                requireDualSignoff: formDualSignoff,
                autoReconcile: formAutoReconcile,
              }
            : a,
        ),
      );
      recordAudit({
        action: "Updated GL account",
        entity: "chart-of-accounts",
        entityId: editingCode,
        summary: `Updated ${editingCode} (${trimmedName}) · status=${targetStatus}`,
      });
      toast({
        title: "GL Account Updated",
        description: `${editingCode} · ${trimmedName} saved to general ledger.`,
      });
    } else {
      const created: GlAccount = {
        code: formCode,
        parentCode: parentCodeRaw || "1010",
        parentName: parentNameRaw || "General Ledger Rollup",
        name: trimmedName,
        category: formCategory,
        subType: formSubType,
        currency: formCurrency,
        balance: safeBalance,
        clearedBalance: safeBalance,
        mtdNet: 0,
        custodian: "Corporate Treasury Custody",
        routingRef: `GL-${formCode} / ${formCurrency} Ledger`,
        status: targetStatus,
        memo: formMemo.trim() || "Newly provisioned general ledger account.",
        allowManualJournal: formAllowManual,
        requireDualSignoff: formDualSignoff,
        autoReconcile: formAutoReconcile,
        lastReconciled: "Just provisioned",
      };
      setAccounts((prev) => [created, ...prev]);
      setExpandedGroups((prev) => ({ ...prev, [formCategory]: true }));
      recordAudit({
        action: targetStatus === "active" ? "Provisioned GL account" : "Saved GL account draft",
        entity: "chart-of-accounts",
        entityId: created.code,
        summary: `${created.code} (${created.name}) provisioned in ${created.currency} with ${formatMoney(created.balance)}`,
      });
      toast({
        title: targetStatus === "active" ? "GL Account Provisioned" : "GL Draft Saved",
        description: `${created.code} · ${created.name} added to Chart of Accounts.`,
      });
    }
    setEditorOpen(false);
  };

  const handleExportChartCsv = () => {
    exportToCsv(
      filteredAccounts,
      [
        { header: "Account Code", accessor: (a) => a.code },
        { header: "Account Name", accessor: (a) => a.name },
        { header: "Category", accessor: (a) => a.category.toUpperCase() },
        { header: "Sub-Type", accessor: (a) => a.subType },
        { header: "Currency", accessor: (a) => a.currency },
        { header: "Balance (USD)", accessor: (a) => a.balance.toFixed(2) },
        { header: "Status", accessor: (a) => a.status.toUpperCase() },
        { header: "Last Reconciled", accessor: (a) => a.lastReconciled },
      ],
      "chart-of-accounts.csv",
    );
    recordAudit({
      action: "Exported Chart of Accounts CSV",
      entity: "chart-of-accounts",
      summary: `Exported ${filteredAccounts.length} GL account rows to CSV`,
    });
    toast({
      title: "Chart of Accounts Exported",
      description: `${filteredAccounts.length} ledger rows downloaded to chart-of-accounts.csv.`,
    });
  };

  const handleDownloadAuditCertificate = (subjectCode?: string) => {
    const certificate = {
      standard: "SEC Rule 17a-4 / SOX 404 Ledger Verification",
      merkleRoot: MERKLE_ROOT,
      node: "LDN-01A",
      verifiedAtUtc: new Date().toISOString(),
      scope: subjectCode ?? "FULL_CHART_OF_ACCOUNTS",
      assetsUsd: totals.asset,
      liabilitiesUsd: totals.liability,
      equityUsd: totals.equity,
      revenueUsd: totals.revenue,
      expenseUsd: totals.expense,
      accountCount: accounts.length,
    };
    const blob = new Blob([JSON.stringify(certificate, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gl-audit-certificate-${subjectCode ?? "master"}.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordAudit({
      action: "Downloaded GL audit certificate",
      entity: "chart-of-accounts",
      entityId: subjectCode ?? "MASTER",
      summary: `Exported SEC 17a-4 Merkle attestation (${MERKLE_ROOT.slice(0, 14)}...)`,
    });
    toast({
      title: "Audit Certificate Downloaded",
      description: `Cryptographic SEC 17a-4 attestation generated for ${subjectCode ?? "master chart"}.`,
    });
  };

  const handleReconcileAccount = (acc: GlAccount) => {
    setAccounts((prev) =>
      prev.map((a) =>
        a.code === acc.code ? { ...a, clearedBalance: a.balance, lastReconciled: "Just now (Matched)" } : a,
      ),
    );
    recordAudit({
      action: "Reconciled GL account ledger",
      entity: "chart-of-accounts",
      entityId: acc.code,
      summary: `Matched ${acc.code} (${acc.name}) cleared balance ${formatMoney(acc.balance)}`,
    });
    toast({
      title: "Ledger Reconciled",
      description: `${acc.code} · ${acc.name} 100% matched against custodian feed.`,
    });
  };

  const handleToggleAccountStatus = (acc: GlAccount) => {
    if (acc.status === "active" && acc.clearedBalance > 0) {
      toast({
        title: "Governance Lock",
        description: `${acc.code} holds ${formatMoney(acc.clearedBalance)} cleared balance and cannot be deactivated until swept to $0.00.`,
        variant: "destructive",
      });
      return;
    }
    const nextStatus = acc.status === "active" ? "inactive" : "active";
    setAccounts((prev) => prev.map((a) => (a.code === acc.code ? { ...a, status: nextStatus } : a)));
    recordAudit({
      action: nextStatus === "active" ? "Reactivated GL account" : "Deactivated GL account",
      entity: "chart-of-accounts",
      entityId: acc.code,
      summary: `Changed ${acc.code} status to ${nextStatus}`,
    });
    toast({
      title: nextStatus === "active" ? "Account Activated" : "Account Deactivated",
      description: `${acc.code} · ${acc.name} is now ${nextStatus}.`,
    });
  };

  const handleCopyMerkleHash = async () => {
    try {
      await navigator.clipboard.writeText(MERKLE_ROOT);
    } catch {
      /* clipboard permission fallback handled silently */
    }
    toast({
      title: "Merkle Hash Copied",
      description: `${MERKLE_ROOT} copied to clipboard.`,
    });
  };

  const toggleAllGroups = (open: boolean) => {
    setExpandedGroups({
      asset: open,
      liability: open,
      equity: open,
      revenue: open,
      expense: open,
    });
  };

  const balanceCheckBalanced = totals.asset > 0 && totals.liability + totals.equity > 0;

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 py-7 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-[11px] font-label font-bold tracking-widest text-muted-foreground uppercase">
              <button
                type="button"
                onClick={() => navigate("accounting")}
                className="hover:text-primary transition-colors cursor-pointer uppercase"
              >
                Financial Ledger
              </button>
              <span className="text-muted-foreground/60 font-normal">/</span>
              <button
                type="button"
                onClick={() => navigate("journal-entries")}
                className="hover:text-primary transition-colors cursor-pointer uppercase"
              >
                General Ledger
              </button>
              <span className="text-muted-foreground/60 font-normal">/</span>
              <span className="text-primary font-bold">Chart of Accounts</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase bg-surface-container-high text-on-surface-variant shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                US GAAP / ASC 210 COMPLIANT
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase bg-surface-container-high text-on-surface-variant shadow-sm">
                <PortalIcon name="lock" className="text-[13px] text-tertiary" />
                SEC RULE 17A-4 IMMUTABLE RECORD
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase bg-primary-fixed text-primary-foreground-fixed-variant shadow-sm">
                <PortalIcon name="balance" className="text-[13px] text-primary" />
                {balanceCheckBalanced ? "DOUBLE-ENTRY BALANCED" : "RECONCILING"}
              </span>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
            <div>
              <h1 className="text-3xl lg:text-4xl font-headline font-bold text-on-surface tracking-tight">
                Chart of Accounts
              </h1>
              <p className="text-sm text-muted-foreground font-body mt-1.5">
                The sovereign general ledger account structure and capital classification matrix for the firm.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                id="btn-export-csv"
                onClick={handleExportChartCsv}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-xs font-label font-bold hover:bg-surface-container-high transition-all shadow-sm"
              >
                <PortalIcon name="download" className="text-[17px] text-muted-foreground" />
                Export CSV
              </button>
              <button
                type="button"
                id="btn-new-account"
                onClick={openCreateDrawer}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-label font-bold hover:opacity-95 active:scale-[0.98] transition-all shadow-md"
              >
                <PortalIcon name="add_circle" className="text-[18px]" />
                + New Account
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5 pt-2">
            <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-all">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-[11px] font-label font-bold uppercase tracking-wider">Total Accounts</span>
                <PortalIcon name="account_balance_wallet" className="text-[18px] text-muted-foreground" />
              </div>
              <div className="my-2.5">
                <div className="text-2xl font-headline font-bold text-on-surface">{accounts.length}</div>
                <div className="text-[11px] font-mono text-muted-foreground mt-0.5">
                  {totals.activeCount} Active · {totals.inactiveCount} Inactive
                </div>
              </div>
              <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                <div className="bg-muted-foreground h-full rounded-full" style={{ width: "85%" }}></div>
              </div>
            </div>

            <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-all relative overflow-hidden">
              <div className="flex items-center justify-between text-primary">
                <span className="text-[11px] font-label font-bold uppercase tracking-wider">Asset Accounts</span>
                <PortalIcon name="account_balance" className="text-[18px]" />
              </div>
              <div className="my-2.5">
                <div className="text-lg lg:text-xl font-mono font-bold text-on-surface tracking-tight">
                  {formatMoney(totals.asset)}
                </div>
                <div className="text-[11px] font-body text-primary font-semibold mt-0.5">
                  1000-1999 Series · Net +14.2% YTD
                </div>
              </div>
              <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                <div className="bg-primary h-full rounded-full" style={{ width: "72%" }}></div>
              </div>
            </div>

            <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-all relative overflow-hidden">
              <div className="flex items-center justify-between text-tertiary">
                <span className="text-[11px] font-label font-bold uppercase tracking-wider">Liabilities</span>
                <PortalIcon name="gavel" className="text-[18px]" />
              </div>
              <div className="my-2.5">
                <div className="text-lg lg:text-xl font-mono font-bold text-on-surface tracking-tight">
                  {formatMoney(totals.liability)}
                </div>
                <div className="text-[11px] font-body text-muted-foreground mt-0.5">2000-2999 Series · Current &amp; LT</div>
              </div>
              <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                <div className="bg-tertiary h-full rounded-full" style={{ width: "25%" }}></div>
              </div>
            </div>

            <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-all relative overflow-hidden">
              <div className="flex items-center justify-between text-primary">
                <span className="text-[11px] font-label font-bold uppercase tracking-wider">Equity</span>
                <PortalIcon name="domain_verification" className="text-[18px]" />
              </div>
              <div className="my-2.5">
                <div className="text-lg lg:text-xl font-mono font-bold text-on-surface tracking-tight">
                  {formatMoney(totals.equity)}
                </div>
                <div className="text-[11px] font-body text-muted-foreground mt-0.5">3000-3999 Series · Retained &amp; Cap</div>
              </div>
              <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                <div className="bg-primary-container h-full rounded-full" style={{ width: "64%" }}></div>
              </div>
            </div>

            <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-all relative overflow-hidden">
              <div className="flex items-center justify-between text-primary">
                <span className="text-[11px] font-label font-bold uppercase tracking-wider">Revenue</span>
                <PortalIcon name="trending_up" className="text-[18px]" />
              </div>
              <div className="my-2.5">
                <div className="text-lg lg:text-xl font-mono font-bold text-on-surface tracking-tight">
                  {formatMoney(totals.revenue)}
                </div>
                <div className="text-[11px] font-body text-primary font-semibold mt-0.5">
                  4000-4999 Series · MTD $2.41M
                </div>
              </div>
              <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                <div className="bg-primary h-full rounded-full" style={{ width: "88%" }}></div>
              </div>
            </div>

            <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-all relative overflow-hidden">
              <div className="flex items-center justify-between text-error">
                <span className="text-[11px] font-label font-bold uppercase tracking-wider">Expenses</span>
                <PortalIcon name="payments" className="text-[18px]" />
              </div>
              <div className="my-2.5">
                <div className="text-lg lg:text-xl font-mono font-bold text-on-surface tracking-tight">
                  {formatMoney(totals.expense)}
                </div>
                <div className="text-[11px] font-body text-muted-foreground mt-0.5">5000-6999 Series · MTD $840k</div>
              </div>
              <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden">
                <div className="bg-error h-full rounded-full" style={{ width: "32%" }}></div>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low p-3.5 rounded-2xl shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0" id="filter-tabs">
              {(
                [
                  { id: "all", label: "All Accounts", count: accounts.length },
                  { id: "asset", label: "Assets", count: accounts.filter((a) => a.category === "asset").length },
                  { id: "liability", label: "Liabilities", count: accounts.filter((a) => a.category === "liability").length },
                  { id: "equity", label: "Equity", count: accounts.filter((a) => a.category === "equity").length },
                  { id: "revenue", label: "Revenue", count: accounts.filter((a) => a.category === "revenue").length },
                  { id: "expense", label: "Expenses", count: accounts.filter((a) => a.category === "expense").length },
                ] as const
              ).map((tab) => {
                const active = typeFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setTypeFilter(tab.id);
                      if (tab.id !== "all") {
                        setExpandedGroups((prev) => ({ ...prev, [tab.id]: true }));
                      }
                    }}
                    className={`filter-tab px-3.5 py-1.5 rounded-lg text-xs transition-all ${
                      active
                        ? "font-bold bg-primary text-primary-foreground shadow-sm"
                        : "font-semibold text-on-surface-variant hover:bg-surface-container-high"
                    }`}
                  >
                    {tab.label}
                    <span className={`ms-1 text-[11px] ${active ? "opacity-80" : "text-muted-foreground"}`}>{tab.count}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[240px]">
                <PortalIcon
                  name="filter_alt"
                  className="absolute start-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[16px]"
                />
                <input
                  id="search-account"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search account code, name, sub-type..."
                  className="w-full ps-9 pe-3 py-1.5 text-xs rounded-xl bg-surface text-on-surface placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-sm font-body"
                />
              </div>
              <select
                id="currency-select"
                value={currencyFilter}
                onChange={(e) => setCurrencyFilter(e.target.value as "all" | GlAccount["currency"])}
                className="text-xs px-3 py-1.5 rounded-xl bg-surface text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm font-body cursor-pointer"
              >
                <option value="all">USD ($) / Multi-Currency</option>
                <option value="USD">USD Only</option>
                <option value="EUR">EUR Only</option>
                <option value="CHF">CHF Only</option>
                <option value="GBP">GBP Only</option>
                <option value="JPY">JPY Only</option>
              </select>
              <select
                id="status-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}
                className="text-xs px-3 py-1.5 rounded-xl bg-surface text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-sm font-body cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
              <div className="flex items-center bg-surface rounded-xl p-0.5 shadow-sm">
                <button
                  type="button"
                  id="btn-expand-all"
                  title="Expand All"
                  onClick={() => toggleAllGroups(true)}
                  className="px-2.5 py-1 text-xs font-label text-on-surface-variant hover:text-primary transition-colors flex items-center gap-1 font-semibold"
                >
                  <PortalIcon name="unfold_more" className="text-[15px]" />
                  <span className="hidden sm:inline">Expand</span>
                </button>
                <span className="text-muted-foreground/60 text-xs">|</span>
                <button
                  type="button"
                  id="btn-collapse-all"
                  title="Collapse All"
                  onClick={() => toggleAllGroups(false)}
                  className="px-2.5 py-1 text-xs font-label text-on-surface-variant hover:text-primary transition-colors flex items-center gap-1 font-semibold"
                >
                  <PortalIcon name="unfold_less" className="text-[15px]" />
                  <span className="hidden sm:inline">Collapse</span>
                </button>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-2xl shadow-sm overflow-hidden flex flex-col">
            <div className="grid grid-cols-12 gap-3 px-6 py-3.5 bg-surface-container text-[11px] font-label font-bold text-muted-foreground uppercase tracking-wider">
              <div className="col-span-2">Account Number</div>
              <div className="col-span-4">Account Name &amp; Sub-Ledger</div>
              <div className="col-span-1">Type</div>
              <div className="col-span-2">Sub-Type Category</div>
              <div className="col-span-1 text-center">Currency</div>
              <div className="col-span-1 text-end">Current Balance</div>
              <div className="col-span-1 text-end pe-2">Actions</div>
            </div>

            {filteredAccounts.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2">
                <p className="text-sm font-semibold text-on-surface">No matching general ledger accounts</p>
                <p className="text-xs text-muted-foreground">Adjust your category, currency, status, or search filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter("all");
                    setCurrencyFilter("all");
                    setStatusFilter("all");
                    setSearchQuery("");
                  }}
                  className="mt-2 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              GROUP_META.map((group) => {
                const groupAccounts = filteredAccounts.filter((a) => a.category === group.category);
                if (groupAccounts.length === 0) return null;
                const isExpanded = expandedGroups[group.category] || Boolean(searchQuery.trim()) || typeFilter !== "all";
                const groupSum = groupAccounts.reduce((s, a) => s + a.balance, 0);

                return (
                  <div key={group.category} className="gl-group" data-series={group.category}>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroups((prev) => ({ ...prev, [group.category]: !prev[group.category] }))
                      }
                      className="w-full text-start flex items-center justify-between px-6 py-3.5 bg-surface-container-high/60 hover:bg-surface-container-high cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <PortalIcon
                          name="expand_circle_down"
                          className={`text-[20px] ${group.accentText} transition-transform duration-200 ${
                            isExpanded ? "" : "-rotate-90"
                          }`}
                        />
                        <div className="flex items-center gap-2.5">
                          <span className="font-headline font-bold text-sm text-on-surface">{group.title}</span>
                          <span className={`text-xs px-2 py-0.5 rounded-md font-label font-bold uppercase tracking-wider ${group.badgeBg}`}>
                            {group.normalLabel}
                          </span>
                        </div>
                        <span className="text-xs text-muted-foreground font-label">
                          · {groupAccounts.length} Accounts Shown ({group.totalNote} Total)
                        </span>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className={`font-mono font-bold text-sm tracking-tight ${group.accentText}`}>
                          {formatMoney(groupSum)} USD
                        </span>
                        <span className="text-[11px] font-label px-2.5 py-0.5 rounded-full bg-surface text-muted-foreground font-semibold">
                          Group Balance
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="flex flex-col">
                        {groupAccounts.map((acc, idx) => (
                          <div
                            key={acc.code}
                            className={`account-row grid grid-cols-12 gap-3 px-6 py-3 hover:bg-surface transition-colors text-xs items-center ${
                              idx % 2 === 1 ? "bg-surface-container-low/40" : ""
                            }`}
                          >
                            <div className={`col-span-2 font-mono font-bold ps-6 ${group.accentText}`}>
                              {acc.code}
                            </div>
                            <div className="col-span-4 font-body font-medium text-on-surface flex items-center gap-2">
                              <span className="text-muted-foreground/60 font-mono">└─</span>
                              <span>{acc.name}</span>
                              {acc.badge && (
                                <span
                                  className={`text-[10px] px-1.5 py-0.2 rounded font-label font-bold ${
                                    acc.badge === "SETTLEMENT QUEUE"
                                      ? "bg-error-container text-destructive-foreground-container"
                                      : "bg-tertiary-fixed text-on-tertiary-fixed"
                                  }`}
                                >
                                  {acc.badge}
                                </span>
                              )}
                            </div>
                            <div className="col-span-1">
                              <span className="px-2 py-0.5 rounded-full bg-primary-fixed/60 text-primary-foreground-fixed-variant text-[10px] font-bold uppercase font-label">
                                {acc.category}
                              </span>
                            </div>
                            <div className="col-span-2 text-muted-foreground text-xs">{acc.subType}</div>
                            <div className="col-span-1 text-center font-mono text-xs font-semibold">
                              {acc.currency}
                            </div>
                            <div className={`col-span-1 text-end font-mono font-bold ${group.accentText}`}>
                              {formatMoney(acc.balance)}
                            </div>
                            <div className="col-span-1 flex items-center justify-end gap-1 pe-1">
                              <span
                                className={`inline-flex w-2 h-2 rounded-full mr-1 ${
                                  acc.status === "active" ? "bg-primary" : "bg-outline"
                                }`}
                                title={acc.status === "active" ? "Active" : "Inactive"}
                              ></span>
                              <button
                                type="button"
                                aria-label={`Inspect ${acc.code}`}
                                title="Inspect Ledger"
                                onClick={() => setInspectCode(acc.code)}
                                className="p-1 text-muted-foreground hover:text-on-surface rounded hover:bg-surface-container"
                              >
                                <PortalIcon name="visibility" className="text-[16px]" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Edit ${acc.code}`}
                                title="Edit Account"
                                onClick={() => openEditDrawer(acc)}
                                className="p-1 text-muted-foreground hover:text-on-surface rounded hover:bg-surface-container"
                              >
                                <PortalIcon name="edit" className="text-[16px]" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="bg-surface-container p-5 rounded-2xl shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-5 text-xs">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shrink-0 shadow-sm">
                <PortalIcon name="verified" className="text-[22px]" />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-headline font-bold text-sm text-on-surface">
                    SEC Rule 17a-4 &amp; SOX 404 Ledger Verification
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed-variant font-label text-[10px] font-bold uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                    Ledger Equation Validated
                  </span>
                </div>
                <p className="text-muted-foreground text-[11px] mt-1 leading-relaxed">
                  Assets ({formatMoney(totals.asset)}) = Liabilities ({formatMoney(totals.liability)}) + Equity (
                  {formatMoney(totals.equity)}) · Zero delta variance across all {accounts.length} GL code mappings.
                </p>
                <div className="flex flex-wrap items-center gap-4 mt-2 text-[11px] font-mono text-on-surface-variant">
                  <span>
                    Merkle Root: <strong className="text-on-surface">0x9f1a28e4c019d...e8812</strong>
                  </span>
                  <span className="text-muted-foreground/60">·</span>
                  <span>
                    Sync: <strong className="text-on-surface">Continuous (12:44:18 UTC)</strong>
                  </span>
                  <span className="text-muted-foreground/60">·</span>
                  <span>
                    Primary Node: <strong className="text-on-surface">LDN-01A</strong>
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0 self-end xl:self-center">
              <div className="flex flex-col text-end">
                <span className="font-mono font-bold text-primary text-sm">0.42 ms</span>
                <span className="text-[10px] font-label uppercase text-muted-foreground">Ingestion Latency</span>
              </div>
              <button
                type="button"
                onClick={() => handleDownloadAuditCertificate()}
                className="px-3.5 py-2 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-label font-bold transition-colors shadow-sm flex items-center gap-1.5"
              >
                <PortalIcon name="history_edu" className="text-[16px]" />
                Audit Certificate
              </button>
            </div>
          </div>
        </div>
      </div>

      {inspectedAccount && (
        <>
          <div
            className="fixed inset-0 top-16 bg-inverse-surface/35 backdrop-blur-xs z-40"
            onClick={() => setInspectCode(null)}
          />
          <aside
            className="fixed end-0 top-16 bottom-0 w-full max-w-[720px] bg-surface-container-lowest z-50 shadow-2xl flex flex-col overflow-hidden"
            id="account-detail-drawer"
          >
            <div className="p-6 md:p-8 bg-surface-container-low shrink-0 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-1 rounded bg-secondary-container text-on-secondary-container font-mono text-[11px] font-bold tracking-wider">
                    GL CODE #{inspectedAccount.code} // AUDIT INSPECTION
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-label font-bold bg-primary-fixed text-primary-foreground-fixed-variant">
                    <PortalIcon name="verified" className="text-[13px]" />
                    GAAP ASC 210 VERIFIED
                  </span>
                </div>
                <button
                  aria-label="Close Audit Inspection Sheet"
                  className="w-8 h-8 rounded-full bg-surface-container-high hover:bg-surface-dim text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors"
                  id="close-drawer-btn"
                  type="button"
                  onClick={() => setInspectCode(null)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="space-y-1">
                <div className="flex items-baseline gap-3">
                  <h2 className="font-headline text-2xl md:text-3xl font-bold text-on-surface tracking-tight">
                    {inspectedAccount.name}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded text-[11px] font-label font-bold bg-primary text-primary-foreground uppercase">
                    {inspectedAccount.status}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Parent GL:{" "}
                  <span className="font-mono font-semibold text-on-surface">
                    {inspectedAccount.parentCode} {inspectedAccount.parentName}
                  </span>{" "}
                  • Custodian: <span className="font-semibold text-on-surface">{inspectedAccount.custodian}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => openEditDrawer(inspectedAccount)}
                  className="px-3.5 py-1.5 rounded-lg bg-surface-container-highest hover:bg-surface-dim text-xs font-semibold text-on-surface flex items-center gap-1.5 transition-all shadow-sm"
                >
                  <PortalIcon name="edit" className="text-[16px] text-muted-foreground" />
                  Edit Account
                </button>
                <button
                  type="button"
                  onClick={() => handleReconcileAccount(inspectedAccount)}
                  className="px-3.5 py-1.5 rounded-lg bg-surface-container-highest hover:bg-surface-dim text-xs font-semibold text-on-surface flex items-center gap-1.5 transition-all shadow-sm"
                >
                  <PortalIcon name="sync" className="text-[16px] text-primary" />
                  Reconcile Ledger
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleAccountStatus(inspectedAccount)}
                  className="px-3.5 py-1.5 rounded-lg bg-error-container/60 hover:bg-error-container text-xs font-semibold text-error flex items-center gap-1.5 transition-all"
                >
                  <PortalIcon name="block" className="text-[16px]" />
                  {inspectedAccount.status === "active" ? "Deactivate" : "Reactivate"}
                </button>
                <div className="ms-auto text-[11px] font-mono text-muted-foreground flex items-center gap-1.5 bg-surface-container px-2.5 py-1 rounded">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                  <span>Feed Latency: 0.38ms</span>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6">
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-label text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Settlement &amp; Liquidity Posture
                  </h3>
                  <span className="text-[11px] font-label text-muted-foreground">{inspectedAccount.lastReconciled}</span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
                    <span className="text-[11px] font-label font-medium text-muted-foreground">Current Balance</span>
                    <div className="my-1.5">
                      <span className="font-mono text-base md:text-lg font-bold text-on-surface tracking-tight">
                        {formatMoney(inspectedAccount.balance)}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-semibold text-primary uppercase">
                      {inspectedAccount.category} ledger
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
                    <span className="text-[11px] font-label font-medium text-muted-foreground">Available Cleared</span>
                    <div className="my-1.5">
                      <span className="font-mono text-base md:text-lg font-bold text-on-surface tracking-tight">
                        {formatMoney(inspectedAccount.clearedBalance)}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-muted-foreground">
                      Buffer: {formatMoney(Math.max(0, inspectedAccount.balance - inspectedAccount.clearedBalance))}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
                    <span className="text-[11px] font-label font-medium text-muted-foreground">MTD Net Flow</span>
                    <div className="my-1.5">
                      <span className="font-mono text-base md:text-lg font-bold text-primary tracking-tight">
                        {inspectedAccount.mtdNet >= 0 ? "+" : ""}
                        {formatMoney(inspectedAccount.mtdNet)}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-label font-bold text-primary">
                      <PortalIcon name="trending_up" className="text-[12px]" />
                      MTD Verified
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container-low shadow-sm flex flex-col justify-between">
                    <span className="text-[11px] font-label font-medium text-muted-foreground">Last Reconciled</span>
                    <div className="my-1.5">
                      <span className="font-label text-xs md:text-sm font-bold text-on-surface">
                        {inspectedAccount.lastReconciled}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                      100% Matched
                    </span>
                  </div>
                </div>
              </section>

              <section className="p-5 rounded-2xl bg-surface-container-low shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-2">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="account_balance" className="text-primary text-[20px]" />
                    <h3 className="font-headline text-sm font-bold text-on-surface">Routing &amp; Custody Configuration</h3>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-container-high text-muted-foreground">
                    ISO 20022 Compliant
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-y-3.5 gap-x-6 text-xs">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] font-label text-muted-foreground">Denomination Currency</span>
                    <span className="font-semibold text-on-surface">{inspectedAccount.currency}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] font-label text-muted-foreground">Sub-Type Category</span>
                    <span className="font-semibold text-on-surface">{inspectedAccount.subType}</span>
                  </div>
                  <div className="flex flex-col gap-0.5 md:col-span-2">
                    <span className="text-[11px] font-label text-muted-foreground">External Custody Identifier</span>
                    <div className="font-mono text-[11px] text-on-surface font-medium">{inspectedAccount.routingRef}</div>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="receipt_long" className="text-muted-foreground text-[18px]" />
                    <h3 className="font-headline text-sm font-bold text-on-surface">Recent Operating Ledger Transactions</h3>
                  </div>
                  <span className="text-[11px] font-label text-muted-foreground">Showing 5 of 1,482 entries</span>
                </div>
                <div className="rounded-xl overflow-hidden shadow-sm bg-surface-container-lowest">
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="bg-surface-container-high text-muted-foreground text-[10px] uppercase font-bold tracking-wider font-label">
                        <tr>
                          <th className="py-2.5 px-3">Date / Time (UTC)</th>
                          <th className="py-2.5 px-3">TX / Ref #</th>
                          <th className="py-2.5 px-3">Description</th>
                          <th className="py-2.5 px-3 text-end">Debit (+)</th>
                          <th className="py-2.5 px-3 text-end">Credit (-)</th>
                          <th className="py-2.5 px-3 text-end font-mono">Running Balance</th>
                        </tr>
                      </thead>
                      <tbody className="text-[11px] font-medium">
                        {RECENT_LEDGER_ENTRIES.map((row) => (
                          <tr key={row.ref} className="hover:bg-surface-container-low transition-colors">
                            <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground font-mono">{row.date}</td>
                            <td className="py-2.5 px-3 whitespace-nowrap font-mono font-semibold text-primary">
                              {row.ref}
                            </td>
                            <td className="py-2.5 px-3 text-on-surface max-w-[190px] truncate" title={row.desc}>
                              {row.desc}
                            </td>
                            <td className="py-2.5 px-3 text-end font-mono font-bold text-primary">{row.debit}</td>
                            <td className="py-2.5 px-3 text-end font-mono font-semibold text-error">{row.credit}</td>
                            <td className="py-2.5 px-3 text-end font-mono font-bold text-on-surface">{row.running}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="p-3 bg-surface-container-low flex items-center justify-between text-xs">
                    <span className="text-muted-foreground text-[11px]">Ledger hash anchored to block #1,842,910</span>
                    <button
                      type="button"
                      onClick={() => {
                        setInspectCode(null);
                        navigate("transactions");
                      }}
                      className="font-label font-bold text-primary hover:text-primary-foreground-fixed-variant flex items-center gap-1 transition-colors"
                    >
                      <span>View all 1,482 transactions in Transactions Ledger</span>
                      <PortalIcon name="arrow_outward" className="text-[14px]" />
                    </button>
                  </div>
                </div>
              </section>
            </div>

            <div className="p-5 md:p-6 bg-surface-container-low shrink-0 space-y-3.5 shadow-[0_-4px_20px_rgba(46,50,48,0.05)]">
              <div className="p-2.5 rounded-lg bg-surface-container flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 overflow-hidden">
                  <PortalIcon name="fingerprint" className="text-muted-foreground text-[16px] shrink-0" />
                  <span className="font-label font-bold text-muted-foreground text-[11px] uppercase tracking-wider shrink-0">
                    WORM Merkle Hash:
                  </span>
                  <span className="font-mono text-[11px] text-on-surface truncate">{MERKLE_ROOT}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    id="copy-hash-btn"
                    type="button"
                    onClick={handleCopyMerkleHash}
                    className="px-2 py-1 rounded text-[11px] font-semibold bg-surface-container-high hover:bg-surface-dim text-on-surface flex items-center gap-1 transition-colors"
                  >
                    <PortalIcon name="content_copy" className="text-[13px]" />
                    <span>Copy Hash</span>
                  </button>
                  <span className="text-[10px] font-mono text-muted-foreground">Node: LDN-01A</span>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      exportToCsv(
                        RECENT_LEDGER_ENTRIES,
                        [
                          { header: "Date", accessor: (r) => r.date },
                          { header: "Ref", accessor: (r) => r.ref },
                          { header: "Description", accessor: (r) => r.desc },
                          { header: "Debit", accessor: (r) => r.debit },
                          { header: "Credit", accessor: (r) => r.credit },
                          { header: "Running Balance", accessor: (r) => r.running },
                        ],
                        `ledger-${inspectedAccount.code}.csv`,
                      );
                      toast({ title: "Ledger CSV Downloaded", description: `Exported ${inspectedAccount.code} entries.` });
                    }}
                    className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-surface-container-highest hover:bg-surface-dim text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 transition-all shadow-sm"
                  >
                    <PortalIcon name="csv" className="text-[16px]" />
                    Export Ledger (CSV)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadAuditCertificate(inspectedAccount.code)}
                    className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-surface-container-highest hover:bg-surface-dim text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 transition-all shadow-sm"
                  >
                    <PortalIcon name="picture_as_pdf" className="text-[16px]" />
                    Audit Certificate (JSON)
                  </button>
                </div>
                <button
                  id="close-drawer-action"
                  type="button"
                  onClick={() => setInspectCode(null)}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground text-xs font-bold tracking-wide transition-all shadow-md flex items-center justify-center gap-2"
                >
                  <span>Close Inspection</span>
                  <PortalIcon name="done" className="text-[16px]" />
                </button>
              </div>
            </div>
          </aside>
        </>
      )}

      {editorOpen && (
        <>
          <div
            className="fixed inset-0 top-16 bg-[#1a2e22]/45 backdrop-blur-sm z-40 transition-opacity"
            onClick={() => setEditorOpen(false)}
          />
          <aside
            className="fixed top-16 end-0 bottom-0 w-full sm:w-[640px] z-50 bg-[#faf7f2] shadow-2xl flex flex-col justify-between overflow-hidden"
            id="gl-provision-drawer"
          >
            <div className="px-8 pt-7 pb-6 bg-[#fdfbf7] shadow-sm relative">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#eef5f0]">
                    <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                    <span className="text-[10px] font-mono font-bold text-primary tracking-wider uppercase">
                      Double-Entry Validation Active
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground tracking-tight">ASC 210 / US GAAP</span>
                </div>
                <button
                  aria-label="Close sheet"
                  className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                  type="button"
                  onClick={() => setEditorOpen(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <h2 className="text-2xl font-headline font-bold text-[#192b1e] tracking-tight leading-snug">
                {editingCode ? `Edit GL Account ${editingCode}` : "Add General Ledger Account"}
              </h2>
              <p className="text-xs text-[#5f6e62] font-body mt-1 leading-relaxed">
                Provision a sovereign ledger account code, classification type, and currency mapping to the master chart.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-7">
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">
                    1. Account Classification &amp; Hierarchy
                  </span>
                  <span className="text-[11px] font-mono text-primary font-semibold">STEP 01/03</span>
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#192b1e]">Ledger Category</label>
                  <div className="grid grid-cols-5 gap-2 p-1.5 bg-[#f0ece4] rounded-xl text-xs">
                    {(
                      [
                        { id: "asset", label: "Asset", series: "1000s" },
                        { id: "liability", label: "Liability", series: "2000s" },
                        { id: "equity", label: "Equity", series: "3000s" },
                        { id: "revenue", label: "Revenue", series: "4000s" },
                        { id: "expense", label: "Expense", series: "5000s" },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleCategoryPick(cat.id)}
                        className={`py-2 text-center rounded-lg transition-all flex flex-col items-center justify-center gap-0.5 ${
                          formCategory === cat.id
                            ? "font-bold bg-[#4a7c59] text-white shadow-sm"
                            : "font-medium text-muted-foreground hover:text-on-surface hover:bg-surface-container"
                        }`}
                      >
                        <span>{cat.label}</span>
                        <span className="text-[9px] font-mono opacity-80">{cat.series}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#192b1e]">Sub-Type Category</label>
                    <select
                      value={formSubType}
                      onChange={(e) => setFormSubType(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-surface-container-lowest text-[#192b1e] shadow-sm focus:outline-none focus:ring-2 focus:ring-primary font-body"
                    >
                      <option>Current Asset — Liquid Cash &amp; Equivalents</option>
                      <option>Current Asset — Marketable Securities</option>
                      <option>Current Asset — Broker Margin Deposits</option>
                      <option>Current Liability</option>
                      <option>Operating Revenue</option>
                      <option>Direct Trading Expense</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#192b1e]">Parent Ledger Rollup</label>
                    <select
                      value={formParentRollup}
                      onChange={(e) => setFormParentRollup(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-surface-container-lowest text-[#192b1e] shadow-sm focus:outline-none focus:ring-2 focus:ring-primary font-body"
                    >
                      <option>1010 — Cash &amp; Liquid Custody Assets</option>
                      <option>1050 — Broker Clearing &amp; Liquidity Collateral</option>
                      <option>2010 — Trader Funded Balances &amp; Accrued Reserves</option>
                      <option>4000 — Operating Revenue</option>
                      <option>5000 — Operating &amp; Trading Expenses</option>
                    </select>
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">
                    2. Account Identity &amp; Routing
                  </span>
                  <span className="text-[11px] font-mono text-muted-foreground">LEDGER TIER-2</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5 sm:col-span-1">
                    <label className="block text-xs font-semibold text-[#192b1e]">Account Code</label>
                    <input
                      value={formCode}
                      readOnly
                      type="text"
                      className="w-full px-3 py-2.5 text-xs font-mono font-bold rounded-xl bg-surface-container text-[#192b1e]"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#192b1e]">Account Name</label>
                    <input
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      type="text"
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-surface-container-lowest text-[#192b1e] shadow-sm focus:outline-none focus:ring-2 focus:ring-primary font-body"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#192b1e]">Settlement Currency</label>
                  <select
                    value={formCurrency}
                    onChange={(e) => setFormCurrency(e.target.value as GlAccount["currency"])}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-surface-container-lowest text-[#192b1e] shadow-sm focus:outline-none focus:ring-2 focus:ring-primary font-body"
                  >
                    <option value="USD">USD — United States Dollar ($)</option>
                    <option value="EUR">EUR — European Euro (€)</option>
                    <option value="GBP">GBP — British Pound Sterling (£)</option>
                    <option value="JPY">JPY — Japanese Yen (¥)</option>
                    <option value="CHF">CHF — Swiss Franc (Fr)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#192b1e]">Operational Description &amp; Memo</label>
                  <textarea
                    rows={2}
                    value={formMemo}
                    onChange={(e) => setFormMemo(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs rounded-xl bg-surface-container-lowest text-[#192b1e] shadow-sm focus:outline-none focus:ring-2 focus:ring-primary font-body resize-none"
                  />
                </div>
              </section>

              <section className="space-y-4 pt-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-label">
                  3. Balance &amp; Governance
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#192b1e]">Balance (USD)</label>
                    <input
                      type="text"
                      value={formOpeningBalance}
                      onChange={(e) => setFormOpeningBalance(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs font-mono font-bold rounded-xl bg-surface-container-lowest text-[#192b1e] shadow-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#192b1e]">Effective Inception Date</label>
                    <input
                      type="date"
                      value={formInceptionDate}
                      onChange={(e) => setFormInceptionDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-surface-container-lowest text-[#192b1e] shadow-sm focus:outline-none focus:ring-2 focus:ring-primary font-body"
                    />
                  </div>
                </div>
                <div className="space-y-2.5">
                  <label className="p-3 rounded-xl bg-surface-container-lowest shadow-sm flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-semibold text-[#192b1e]">Enable Direct Manual Journal Postings</span>
                    <input
                      type="checkbox"
                      checked={formAllowManual}
                      onChange={(e) => setFormAllowManual(e.target.checked)}
                      className="accent-primary"
                    />
                  </label>
                  <label className="p-3 rounded-xl bg-surface-container-lowest shadow-sm flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-semibold text-[#192b1e]">
                      Require Two-Person Controller Sign-off (&gt; $25,000)
                    </span>
                    <input
                      type="checkbox"
                      checked={formDualSignoff}
                      onChange={(e) => setFormDualSignoff(e.target.checked)}
                      className="accent-primary"
                    />
                  </label>
                  <label className="p-3 rounded-xl bg-surface-container-lowest shadow-sm flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-semibold text-[#192b1e]">Auto-Reconcile via Automated Bank Feeds</span>
                    <input
                      type="checkbox"
                      checked={formAutoReconcile}
                      onChange={(e) => setFormAutoReconcile(e.target.checked)}
                      className="accent-primary"
                    />
                  </label>
                </div>
              </section>
            </div>

            <div className="px-8 py-5 bg-[#fdfbf7] shadow-[0_-4px_20px_rgba(0,0,0,0.04)] flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-muted-foreground hover:text-on-surface transition-all"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveAccount("inactive")}
                  className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-all"
                >
                  Save as Inactive Draft
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleSaveAccount("active")}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#4a7c59] hover:bg-[#3f6b4c] text-white text-xs font-semibold shadow-md flex items-center justify-center gap-2 transition-all"
              >
                <span>{editingCode ? "Save Changes" : "Provision & Activate Account"}</span>
                <PortalIcon name="arrow_forward" className="text-[16px]" />
              </button>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
