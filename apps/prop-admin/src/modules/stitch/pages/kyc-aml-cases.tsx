"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { useToast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type AmlStatus = "In Review" | "Pending SAR" | "Escalated to MLRO" | "Open / Triage" | "Cleared";
type AmlPriority = "Critical" | "High" | "Standard";

interface AmlCaseItem {
  id: string;
  ruleRef: string;
  traderName: string;
  initials: string;
  email: string;
  accountId: string;
  riskScore: number;
  riskTag: string;
  grounds: string[];
  priority: AmlPriority;
  assignee: string;
  assigneeInitials: string;
  openedAgo: string;
  openedTime: string;
  windowGroup: "7d" | "30d" | "qtd";
  status: AmlStatus;
  sarTrackingId?: string;
}

const INITIAL_AML_CASES: AmlCaseItem[] = [
  {
    id: "#AML-2025-0841",
    ruleRef: "OFAC Rule 17a",
    traderName: "Viktor Abramov",
    initials: "VA",
    email: "v.abramov@cy-invest.net",
    accountId: "#TR-55102",
    riskScore: 94,
    riskTag: "Critical SDN Nexus",
    grounds: ["PEP / OFAC Hit", "High-Risk Jurisdiction"],
    priority: "Critical",
    assignee: "Marcus Vance",
    assigneeInitials: "MV",
    openedAgo: "2h ago",
    openedTime: "12:44 UTC",
    windowGroup: "7d",
    status: "In Review",
  },
  {
    id: "#AML-2025-0839",
    ruleRef: "BSA Direct 111",
    traderName: "Mansour Kanaan",
    initials: "MK",
    email: "m.kanaan@levant-trade.com",
    accountId: "#TR-89410",
    riskScore: 91,
    riskTag: "Layered Smurfing",
    grounds: ["Structured Deposits", "Rapid Turnover"],
    priority: "Critical",
    assignee: "Sarah Jenkins",
    assigneeInitials: "SJ",
    openedAgo: "5h ago",
    openedTime: "09:30 UTC",
    windowGroup: "7d",
    status: "Pending SAR",
    sarTrackingId: "BSA-2025-091-8842X",
  },
  {
    id: "#AML-2025-0834",
    ruleRef: "FATF Rec 20",
    traderName: "Dmitry Rostov",
    initials: "DR",
    email: "d.rostov@nord-cap.ch",
    accountId: "#TR-61298",
    riskScore: 88,
    riskTag: "Adverse Media",
    grounds: ["Synthetic Tamper", "Pass-through Hub"],
    priority: "High",
    assignee: "Marcus Vance",
    assigneeInitials: "MV",
    openedAgo: "1d ago",
    openedTime: "Yesterday",
    windowGroup: "7d",
    status: "Escalated to MLRO",
  },
  {
    id: "#AML-2025-0828",
    ruleRef: "FINMA Circ 2018",
    traderName: "Elena Althaus",
    initials: "EA",
    email: "e.althaus@zurich-quant.ch",
    accountId: "#TR-94182",
    riskScore: 78,
    riskTag: "Elevated Velocity",
    grounds: ["High-Risk Jurisdiction", "Crypto Bridging"],
    priority: "Standard",
    assignee: "David Kim",
    assigneeInitials: "DK",
    openedAgo: "2d ago",
    openedTime: "May 18",
    windowGroup: "7d",
    status: "In Review",
  },
  {
    id: "#AML-2025-0822",
    ruleRef: "5AMLD Art 18",
    traderName: "Adeyemi Okafor",
    initials: "AO",
    email: "ade.okafor@afri-corp.ng",
    accountId: "#TR-74119",
    riskScore: 64,
    riskTag: "Medium Volatility",
    grounds: ["Structured Deposits"],
    priority: "Standard",
    assignee: "Unassigned",
    assigneeInitials: "--",
    openedAgo: "2d ago",
    openedTime: "May 18",
    windowGroup: "30d",
    status: "Open / Triage",
  },
  {
    id: "#AML-2025-0819",
    ruleRef: "Disposed WORM",
    traderName: "Rafael Mendez",
    initials: "RM",
    email: "r.mendez@bogota-fx.co",
    accountId: "#TR-96223",
    riskScore: 42,
    riskTag: "Cleared · False Pos",
    grounds: ["Resolved via SAR Exempt"],
    priority: "Standard",
    assignee: "Sarah Jenkins",
    assigneeInitials: "SJ",
    openedAgo: "3d ago",
    openedTime: "May 17",
    windowGroup: "30d",
    status: "Cleared",
  },
  {
    id: "#AML-2025-0814",
    ruleRef: "OFAC Rule 17a",
    traderName: "Tariq Al-Mansoor",
    initials: "TM",
    email: "t.mansoor@gulf-desk.ae",
    accountId: "#TR-44019",
    riskScore: 92,
    riskTag: "Sanctions Hop",
    grounds: ["Chainalysis Hop", "Mixer Interaction"],
    priority: "Critical",
    assignee: "David Kim",
    assigneeInitials: "DK",
    openedAgo: "9d ago",
    openedTime: "May 11",
    windowGroup: "30d",
    status: "Pending SAR",
  },
  {
    id: "#AML-2025-0807",
    ruleRef: "BSA Direct 111",
    traderName: "Lukas Novak",
    initials: "LN",
    email: "l.novak@prague-prop.cz",
    accountId: "#TR-31920",
    riskScore: 71,
    riskTag: "VPN Geo Hop",
    grounds: ["Multi-Account IP", "Device Shared"],
    priority: "High",
    assignee: "Marcus Vance",
    assigneeInitials: "MV",
    openedAgo: "19d ago",
    openedTime: "May 01",
    windowGroup: "qtd",
    status: "In Review",
  },
];

const ANALYSTS = [
  { name: "Marcus Vance", initials: "MV", title: "Lead MLRO & CRO", active: 5 },
  { name: "Sarah Jenkins", initials: "SJ", title: "Senior AML Investigator", active: 8 },
  { name: "David Kim", initials: "DK", title: "Sanctions & OFAC Specialist", active: 4 },
  { name: "Amina Larsson", initials: "AL", title: "Junior Compliance Analyst", active: 2 },
];

type OverlayType = "new-case" | "sar" | "clear" | "assign" | "detail" | null;

export function KycAmlCasesStitchPage() {
  const { navigate } = usePlatform();
  const { toast } = useToast();

  const [cases, setCases] = React.useState<AmlCaseItem[]>(INITIAL_AML_CASES);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [priorityFilter, setPriorityFilter] = React.useState("ALL");
  const [riskFilter, setRiskFilter] = React.useState("ALL");
  const [assigneeFilter, setAssigneeFilter] = React.useState("ALL");
  const [windowFilter, setWindowFilter] = React.useState("30d");
  const [sortDir, setSortDir] = React.useState<"desc" | "asc">("desc");
  const [currentPage, setCurrentPage] = React.useState(1);
  const pageSize = 6;

  // Active overlay and target case
  const [overlay, setOverlay] = React.useState<OverlayType>(null);
  const [selectedCaseId, setSelectedCaseId] = React.useState<string>("#AML-2025-0841");

  // New Case drawer state
  const [newTrader, setNewTrader] = React.useState("");
  const [newTrigger, setNewTrigger] = React.useState("Structured Transactions (<$10k threshold)");
  const [newPriority, setNewPriority] = React.useState<AmlPriority>("Critical");
  const [newNarrative, setNewNarrative] = React.useState("");
  const [newAttachment, setNewAttachment] = React.useState<string | null>(null);

  // Assign Officer drawer state
  const [assignOfficer, setAssignOfficer] = React.useState("Marcus Vance");

  // Clear Case modal state
  const [clearReason, setClearReason] = React.useState("sar_exempt");
  const [clearMemo, setClearMemo] = React.useState(
    "Comprehensive source of funds verification obtained from clearing counterparty certifying legitimate FX hedging activity. PEP nexus trace returned negative across World-Check and OFAC SDN."
  );
  const [clearReleaseQuarantine, setClearReleaseQuarantine] = React.useState(true);
  const [clearDemoteRisk, setClearDemoteRisk] = React.useState(true);
  const [clearNotifyTrader, setClearNotifyTrader] = React.useState(true);
  const [clearWormSeal, setClearWormSeal] = React.useState(true);

  // FinCEN SAR drawer state
  const [sarClass, setSarClass] = React.useState("Terrorist Financing / OFAC SDN Co-mingling (FinCEN 31.A)");
  const [sarTriggers, setSarTriggers] = React.useState<string[]>([
    "Structuring under statutory limit",
    "OFAC Sanctions Direct Nexus",
    "Unregistered MSB Operator",
  ]);
  const [sarValueUsd, setSarValueUsd] = React.useState("482,900.00");
  const [sarDateRange, setSarDateRange] = React.useState("2025-04-12 to 2025-05-18");
  const [sarNarrative, setSarNarrative] = React.useState(
    "Automated ClickHouse surveillance detected rapid inbound liquidity injections totaling $482,900 USD exhibiting synchronized wash-trading patterns across sub-accounts. Blockchain heuristics flagged an intermediate hop to an OFAC SDN-designated cluster."
  );
  const [sarChannel, setSarChannel] = React.useState<"direct" | "manual">("direct");
  const [sarFreezeAccount, setSarFreezeAccount] = React.useState(true);
  const [sarHsmSeal, setSarHsmSeal] = React.useState(true);

  useEscapeKey(Boolean(overlay), () => setOverlay(null));

  const selectedCase = React.useMemo(
    () => cases.find((c) => c.id === selectedCaseId) ?? cases[0],
    [cases, selectedCaseId]
  );

  const openOverlayFor = (type: Exclude<OverlayType, null>, item?: AmlCaseItem) => {
    if (item) {
      setSelectedCaseId(item.id);
      if (type === "assign") {
        setAssignOfficer(item.assignee !== "Unassigned" ? item.assignee : "Marcus Vance");
      }
    }
    setOverlay(type);
  };

  const filteredCases = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = cases.filter((c) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (priorityFilter !== "ALL" && c.priority !== priorityFilter) return false;
      if (assigneeFilter !== "ALL" && c.assignee !== assigneeFilter) return false;
      if (riskFilter === "CRITICAL_TIER" && c.riskScore < 90) return false;
      if (riskFilter === "HIGH_TIER" && (c.riskScore < 75 || c.riskScore >= 90)) return false;
      if (riskFilter === "MED_TIER" && c.riskScore >= 75) return false;
      if (windowFilter === "7d" && c.windowGroup !== "7d") return false;
      if (windowFilter === "30d" && c.windowGroup === "qtd") return false;
      if (q) {
        const hay = `${c.id} ${c.traderName} ${c.accountId} ${c.email} ${c.grounds.join(" ")} ${
          c.sarTrackingId ?? ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => (sortDir === "desc" ? b.riskScore - a.riskScore : a.riskScore - b.riskScore));
  }, [cases, searchQuery, statusFilter, priorityFilter, assigneeFilter, riskFilter, windowFilter, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredCases.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedCases = filteredCases.slice((safePage - 1) * pageSize, safePage * pageSize);

  const activeCount = cases.filter((c) => c.status !== "Cleared").length;
  const criticalCount = cases.filter((c) => c.priority === "Critical" && c.status !== "Cleared").length;
  const clearedCount = cases.filter((c) => c.status === "Cleared").length;
  const pendingSarCount = cases.filter((c) => c.status === "Pending SAR").length;

  const handleExportCsv = () => {
    exportToCsv(
      filteredCases.map((c) => ({
        caseId: c.id,
        rule: c.ruleRef,
        trader: c.traderName,
        accountId: c.accountId,
        riskScore: c.riskScore,
        priority: c.priority,
        assignee: c.assignee,
        status: c.status,
      })),
      [
        { key: "caseId", label: "Case ID" },
        { key: "rule", label: "Regulatory Ref" },
        { key: "trader", label: "Trader" },
        { key: "accountId", label: "Account ID" },
        { key: "riskScore", label: "Risk Score" },
        { key: "priority", label: "Priority" },
        { key: "assignee", label: "Assigned Officer" },
        { key: "status", label: "Status" },
      ],
      "aml_case_registry.csv"
    );
    recordAudit({
      action: "aml.case_log.exported",
      entity: "AmlCase",
      summary: `Exported ${filteredCases.length} AML case records to CSV under SEC 17a-4 audit.`,
      severity: "info",
    });
    toast({
      title: "Case Log Exported",
      description: `Downloaded ${filteredCases.length} filtered AML case records.`,
    });
  };

  const handleCreateNewCase = () => {
    if (!newTrader.trim()) {
      toast({
        title: "Target Trader Required",
        description: "Enter a trader name, account ID, or wallet hash to open a compliance dossier.",
        variant: "destructive",
      });
      return;
    }
    const nextNum = 842 + cases.length;
    const traderLabel = newTrader.trim();
    const parts = traderLabel.split(/\s+/);
    const initials = (parts[0]?.[0] ?? "T") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "R");
    const created: AmlCaseItem = {
      id: `#AML-2025-0${nextNum}`,
      ruleRef: "FINCEN BSA 111",
      traderName: traderLabel,
      initials: initials.toUpperCase(),
      email: `${traderLabel.toLowerCase().replace(/[^a-z0-9]/g, ".")}@client-vault.io`,
      accountId: `#TR-${Math.floor(50000 + Math.random() * 40000)}`,
      riskScore: newPriority === "Critical" ? 93 : newPriority === "High" ? 82 : 66,
      riskTag: newPriority === "Critical" ? "MLRO Urgent Freeze" : "Surveillance Trigger",
      grounds: [newTrigger.split("(")[0].trim()],
      priority: newPriority,
      assignee: "Marcus Vance",
      assigneeInitials: "MV",
      openedAgo: "Just now",
      openedTime: "Live UTC",
      windowGroup: "7d",
      status: "In Review",
    };
    setCases((prev) => [created, ...prev]);
    setNewTrader("");
    setNewNarrative("");
    setNewAttachment(null);
    setOverlay(null);
    recordAudit({
      action: "aml.case.created",
      entity: "AmlCase",
      entityId: created.id,
      summary: `Initiated AML Case ${created.id} for ${created.traderName} (${created.priority} SLA).`,
      severity: newPriority === "Critical" ? "critical" : "warning",
    });
    toast({
      title: "AML Case Registered",
      description: `${created.id} opened and withdrawal queue automatically locked for MLRO review.`,
    });
  };

  const handleAssignSubmit = () => {
    const analyst = ANALYSTS.find((a) => a.name === assignOfficer) ?? ANALYSTS[0];
    setCases((prev) =>
      prev.map((c) =>
        c.id === selectedCase.id
          ? { ...c, assignee: analyst.name, assigneeInitials: analyst.initials }
          : c
      )
    );
    setOverlay(null);
    recordAudit({
      action: "aml.case.assigned",
      entity: "AmlCase",
      entityId: selectedCase.id,
      summary: `Assigned ${selectedCase.id} (${selectedCase.traderName}) to ${analyst.name}.`,
      severity: "info",
    });
    toast({
      title: "Case Reviewer Assigned",
      description: `${selectedCase.id} routed to ${analyst.name} (${analyst.title}).`,
    });
  };

  const handleClearCaseSubmit = () => {
    if (!clearMemo.trim()) {
      toast({
        title: "Disposition Memo Required",
        description: "WORM compliance rules require investigator justification notes before closing.",
        variant: "destructive",
      });
      return;
    }
    setCases((prev) =>
      prev.map((c) =>
        c.id === selectedCase.id
          ? {
              ...c,
              status: "Cleared",
              riskScore: clearDemoteRisk ? 22 : c.riskScore,
              riskTag: "Cleared · WORM Sealed",
            }
          : c
      )
    );
    setOverlay(null);
    recordAudit({
      action: "aml.case.cleared",
      entity: "AmlCase",
      entityId: selectedCase.id,
      summary: `Cleared ${selectedCase.id} (${clearReason})${
        clearReleaseQuarantine ? " + quarantine released" : ""
      }${clearWormSeal ? " + WORM sealed" : ""}.`,
      severity: "info",
    });
    toast({
      title: "Case Cleared & Sealed",
      description: `${selectedCase.id} closed under SEC Rule 17a-4${
        clearNotifyTrader ? " and resolution notice dispatched" : ""
      }.`,
    });
  };

  const handleSarSubmit = (isDraft: boolean) => {
    const trackingId = `BSA-2025-${Math.floor(100 + Math.random() * 899)}-88X`;
    setCases((prev) =>
      prev.map((c) =>
        c.id === selectedCase.id
          ? {
              ...c,
              status: isDraft ? "Pending SAR" : "Escalated to MLRO",
              sarTrackingId: trackingId,
              riskTag: isDraft ? "SAR Draft Saved" : "FinCEN 111 Filed",
            }
          : c
      )
    );
    setOverlay(null);
    recordAudit({
      action: isDraft ? "aml.sar.draft_saved" : "aml.sar.submitted",
      entity: "AmlCase",
      entityId: selectedCase.id,
      summary: isDraft
        ? `Saved FinCEN Form 111 SAR draft (${sarValueUsd} USD) for ${selectedCase.id}.`
        : `Submitted FinCEN Form 111 SAR (${trackingId}) via ${sarChannel} channel for ${selectedCase.id}${
            sarFreezeAccount ? " with global account freeze" : ""
          }.`,
      severity: isDraft ? "warning" : "critical",
    });
    toast({
      title: isDraft ? "SAR Draft Preserved" : "FinCEN Form 111 Submitted",
      description: isDraft
        ? `Encrypted draft linked to ${selectedCase.id}.`
        : `Reference ${trackingId} transmitted via ${
            sarChannel === "direct" ? "Direct BSA SFTP" : "Manual XSD Package"
          }.`,
    });
  };

  const resetFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setPriorityFilter("ALL");
    setRiskFilter("ALL");
    setAssigneeFilter("ALL");
    setWindowFilter("30d");
    setCurrentPage(1);
  };

  const sarWordCount = sarNarrative.trim() ? sarNarrative.trim().split(/\s+/).length : 0;

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 py-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-1">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-muted-foreground">
              <button
                type="button"
                onClick={() => navigate("overview")}
                className="hover:text-primary transition-colors cursor-pointer"
              >
                Operations
              </button>
              <span className="text-muted-foreground/60">/</span>
              <button
                type="button"
                onClick={() => navigate("kyc")}
                className="hover:text-primary transition-colors cursor-pointer"
              >
                Compliance &amp; KYC
              </button>
              <span className="text-muted-foreground/60">/</span>
              <span className="text-primary font-bold">AML Cases &amp; Escalations</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-surface-container text-xs shadow-sm">
                <span className="w-2 h-2 rounded-full bg-primary animate-ping" />
                <span className="font-mono text-[11px] font-semibold text-on-surface">AML SURVEILLANCE ENGINE</span>
                <span className="text-muted-foreground text-[11px]">| FinCEN BSA Direct Bridge Active</span>
                <span className="px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed font-mono text-[10px] font-bold">
                  SAR Auto-Ingest: 18ms
                </span>
              </div>
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container-low text-xs shadow-sm">
                <PortalIcon name="fingerprint" className="text-[15px] text-tertiary" />
                <span className="text-[11px] font-mono text-muted-foreground">WORM: 0x9F41..E80B</span>
                <div className="h-3 w-[1px] bg-border" />
                <span className="text-[11px] font-medium text-on-surface">Marcus Vance (MLRO)</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-6 lg:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 shadow-[0_4px_20px_rgba(46,50,48,0.03)]">
            <div className="space-y-2 max-w-3xl">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-sm">
                  <PortalIcon name="shield_person" className="text-[28px]" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="font-headline font-bold text-2xl lg:text-3xl tracking-tight text-on-surface">
                      AML Cases
                    </h1>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-tertiary-fixed text-on-tertiary-fixed">
                      FINCEN BSA / 5AMLD COMPLIANCE
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">SEC Rule 17a-4 / FINMA AMLO-FINMA Case Registry</p>
                </div>
              </div>
              <p className="text-sm text-on-surface-variant font-normal leading-relaxed pt-1">
                Dedicated workspace for AML analysts to triage escalated accounts, conduct suspicious activity forensic
                analyses, file encrypted FinCEN Form 111 SARs, and disposition high-risk trader accounts.
              </p>
            </div>
            <div className="flex items-center gap-3 w-full lg:w-auto shrink-0">
              <button
                type="button"
                onClick={handleExportCsv}
                className="flex-1 lg:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-primary bg-surface-container hover:bg-surface-container-high transition-colors shadow-sm"
              >
                <PortalIcon name="sim_card_download" className="text-[18px]" />
                <span>Export Case Log</span>
              </button>
              <button
                type="button"
                onClick={() => openOverlayFor("new-case")}
                className="flex-1 lg:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-primary-foreground bg-primary hover:bg-primary/90 shadow-md transition-all"
              >
                <PortalIcon name="add" className="text-[18px]" />
                <span>New Case</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Active Case Load</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="inventory_2" className="text-[18px]" />
                </span>
              </div>
              <div className="my-3">
                <div className="font-headline font-bold text-3xl text-on-surface">
                  {activeCount} <span className="text-sm font-body font-normal text-muted-foreground">Cases</span>
                </div>
                <div className="text-xs font-medium text-tertiary mt-1 flex items-center gap-1">
                  <PortalIcon name="pending" className="text-[14px]" />
                  <span>
                    {activeCount - pendingSarCount} In Review · {pendingSarCount} Pending SAR
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-2">
                <span className="text-muted-foreground font-medium">Real-time queue telemetry</span>
                <span className="font-mono text-tertiary font-bold">Live</span>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-error">Critical FinCEN Priority</span>
                <span className="w-8 h-8 rounded-lg bg-error-container text-destructive-foreground-container flex items-center justify-center">
                  <PortalIcon name="warning" className="text-[18px]" />
                </span>
              </div>
              <div className="my-3">
                <div className="font-headline font-bold text-3xl text-error">
                  {criticalCount} <span className="text-sm font-body font-normal text-on-surface-variant">Immediate</span>
                </div>
                <div className="text-xs font-medium text-error mt-1 flex items-center gap-1">
                  <PortalIcon name="timer" className="text-[14px]" />
                  <span>OFAC / High-Risk Jurisdictions</span>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-2">
                <span className="text-muted-foreground">Statutory SLA Window</span>
                <span className="font-mono text-error font-bold">&lt; 4 Hours</span>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Resolution Velocity</span>
                <span className="w-8 h-8 rounded-lg bg-primary-fixed text-primary-foreground-fixed flex items-center justify-center">
                  <PortalIcon name="schedule" className="text-[18px]" />
                </span>
              </div>
              <div className="my-3">
                <div className="font-headline font-bold text-3xl text-on-surface">
                  3.2 <span className="text-sm font-body font-normal text-muted-foreground">Days</span>
                </div>
                <div className="text-xs font-medium text-primary mt-1 flex items-center gap-1">
                  <PortalIcon name="trending_down" className="text-[14px]" />
                  <span>Target: &lt; 5.0 Days SLA Target</span>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-2">
                <span className="text-muted-foreground">Improvement vs 30d Cohort</span>
                <span className="font-mono text-primary font-bold">-0.8d faster</span>
              </div>
            </div>

            <div className="bg-surface-container-low rounded-xl p-5 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Monthly Dispositions</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="verified" className="text-[18px]" />
                </span>
              </div>
              <div className="my-3">
                <div className="font-headline font-bold text-3xl text-primary">
                  {47 + clearedCount} <span className="text-sm font-body font-normal text-muted-foreground">Cleared</span>
                </div>
                <div className="text-xs font-medium text-muted-foreground mt-1 flex items-center gap-1">
                  <PortalIcon name="pie_chart" className="text-[14px]" />
                  <span>86.4% No SAR · 13.6% Esc. to FIU</span>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] pt-2">
                <span className="text-muted-foreground">False-Positive Ratio</span>
                <span className="font-mono text-on-surface font-bold">11.2%</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-xl p-4 shadow-sm space-y-3">
            <div className="relative w-full">
              <PortalIcon name="search" className="absolute start-3.5 top-3 text-[18px] text-outline" />
              <input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full bg-surface-container-lowest text-xs rounded-xl ps-10 pe-4 py-2.5 text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary shadow-inner transition-all"
                placeholder="Search by Case ID (#AML-2025-XXXX), Trader Name, Account ID (#TR-XXXXX), or FinCEN SAR ID..."
                type="text"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="flex items-center gap-1.5 bg-surface-container-lowest px-3 py-1.5 rounded-lg text-xs">
                <span className="text-muted-foreground font-medium">Status:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent text-on-surface font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="In Review">In Review</option>
                  <option value="Pending SAR">Pending SAR</option>
                  <option value="Escalated to MLRO">Escalated to MLRO</option>
                  <option value="Open / Triage">Open / Triage</option>
                  <option value="Cleared">Cleared</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 bg-surface-container-lowest px-3 py-1.5 rounded-lg text-xs">
                <span className="text-muted-foreground font-medium">Priority:</span>
                <select
                  value={priorityFilter}
                  onChange={(e) => {
                    setPriorityFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent text-on-surface font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Standard">Standard</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 bg-surface-container-lowest px-3 py-1.5 rounded-lg text-xs">
                <span className="text-muted-foreground font-medium">Risk Tier:</span>
                <select
                  value={riskFilter}
                  onChange={(e) => {
                    setRiskFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent text-on-surface font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Tiers (0 - 100)</option>
                  <option value="CRITICAL_TIER">Critical (90+)</option>
                  <option value="HIGH_TIER">High (75 - 89)</option>
                  <option value="MED_TIER">Medium (&lt;75)</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 bg-surface-container-lowest px-3 py-1.5 rounded-lg text-xs">
                <span className="text-muted-foreground font-medium">Assignee:</span>
                <select
                  value={assigneeFilter}
                  onChange={(e) => {
                    setAssigneeFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent text-on-surface font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Analysts</option>
                  <option value="Marcus Vance">Marcus Vance (MLRO)</option>
                  <option value="Sarah Jenkins">Sarah Jenkins</option>
                  <option value="David Kim">David Kim</option>
                  <option value="Amina Larsson">Amina Larsson</option>
                  <option value="Unassigned">Unassigned</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 bg-surface-container-lowest px-3 py-1.5 rounded-lg text-xs">
                <PortalIcon name="calendar_today" className="text-[16px] text-muted-foreground" />
                <select
                  value={windowFilter}
                  onChange={(e) => {
                    setWindowFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent text-on-surface font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="30d">Last 30 Days (Statutory Window)</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="qtd">Quarter-to-Date (All Cases)</option>
                </select>
              </div>

              <button
                type="button"
                onClick={resetFilters}
                className="ms-auto text-xs font-semibold text-muted-foreground hover:text-primary transition-colors flex items-center gap-1 py-1 px-2.5 rounded-lg hover:bg-surface-container"
              >
                <PortalIcon name="restart_alt" className="text-[16px]" />
                <span>Reset Filters</span>
              </button>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_rgba(46,50,48,0.04)] overflow-hidden">
            <div className="p-5 bg-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <h3 className="font-headline font-bold text-base text-on-surface">AML Cases Workspace</h3>
                <div className="flex items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary text-primary-foreground">
                    {filteredCases.length} Matched
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-error-container text-destructive-foreground-container">
                    {criticalCount} Critical SLA
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
                className="flex items-center gap-2 text-xs hover:text-primary transition-colors"
              >
                <span className="text-muted-foreground font-medium">Sorted by:</span>
                <span className="font-bold text-on-surface flex items-center gap-1">
                  <span>Risk Score ({sortDir === "desc" ? "Desc" : "Asc"})</span>
                  <PortalIcon name={sortDir === "desc" ? "arrow_downward" : "arrow_upward"} className="text-[16px]" />
                </span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs border-collapse">
                <thead>
                  <tr className="bg-surface-container text-muted-foreground text-[11px] font-bold uppercase tracking-wider">
                    <th className="py-3.5 px-4">Case ID</th>
                    <th className="py-3.5 px-4">Trader &amp; Account</th>
                    <th className="py-3.5 px-4">Risk Score</th>
                    <th className="py-3.5 px-4">Escalation Grounds</th>
                    <th className="py-3.5 px-4">Priority</th>
                    <th className="py-3.5 px-4">Assigned Analyst</th>
                    <th className="py-3.5 px-4">Opened (UTC)</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="text-on-surface divide-y divide-surface-container">
                  {paginatedCases.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-muted-foreground">
                        No AML cases match your active filter criteria.
                      </td>
                    </tr>
                  ) : (
                    paginatedCases.map((c) => {
                      const highRisk = c.riskScore >= 90;
                      const medRisk = c.riskScore >= 75 && c.riskScore < 90;
                      return (
                        <tr key={c.id} className="hover:bg-surface-container-low/70 transition-colors">
                          <td className="py-4 px-4 font-mono font-bold text-primary">
                            {c.id}
                            <div className="text-[10px] font-sans font-normal text-muted-foreground">{c.ruleRef}</div>
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-surface-container-high text-on-surface font-bold flex items-center justify-center shrink-0">
                                {c.initials}
                              </div>
                              <div>
                                <div className="font-bold text-on-surface">{c.traderName}</div>
                                <div className="text-[11px] text-muted-foreground font-mono">
                                  {c.email} · {c.accountId}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-2">
                              <div className="w-12 bg-surface-container rounded-full h-2 overflow-hidden">
                                <div
                                  className={`h-2 rounded-full ${
                                    highRisk ? "bg-error" : medRisk ? "bg-tertiary" : "bg-primary"
                                  }`}
                                  style={{ width: `${c.riskScore}%` }}
                                />
                              </div>
                              <span
                                className={`font-mono font-bold ${
                                  highRisk ? "text-error" : medRisk ? "text-tertiary" : "text-primary"
                                }`}
                              >
                                {c.riskScore}/100
                              </span>
                            </div>
                            <span
                              className={`text-[10px] font-medium ${
                                highRisk ? "text-error" : medRisk ? "text-tertiary" : "text-primary"
                              }`}
                            >
                              {c.riskTag}
                            </span>
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex flex-wrap gap-1 max-w-xs">
                              {c.grounds.map((g) => (
                                <span
                                  key={g}
                                  className="px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant text-[10px] font-medium"
                                >
                                  {g}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase flex items-center gap-1 w-fit ${
                                c.priority === "Critical"
                                  ? "bg-error-container text-destructive-foreground-container"
                                  : c.priority === "High"
                                  ? "bg-tertiary-fixed text-on-tertiary-fixed"
                                  : "bg-secondary-fixed text-on-secondary-fixed-variant"
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  c.priority === "Critical"
                                    ? "bg-error"
                                    : c.priority === "High"
                                    ? "bg-tertiary"
                                    : "bg-muted-foreground"
                                }`}
                              />
                              {c.priority}
                            </span>
                          </td>
                          <td className="py-4 px-4">
                            {c.assignee === "Unassigned" ? (
                              <span className="px-2 py-0.5 rounded-md bg-surface-container-high text-muted-foreground text-[11px] font-semibold italic">
                                Unassigned
                              </span>
                            ) : (
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-[10px] font-bold">
                                  {c.assigneeInitials}
                                </div>
                                <span className="font-semibold text-on-surface">{c.assignee}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-4 px-4 font-mono text-[11px] text-muted-foreground">
                            {c.openedAgo}
                            <div className="text-[10px]">{c.openedTime}</div>
                          </td>
                          <td className="py-4 px-4">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide flex items-center gap-1 w-fit ${
                                c.status === "Cleared"
                                  ? "bg-primary-fixed text-primary-foreground-fixed"
                                  : c.status === "Escalated to MLRO"
                                  ? "bg-error-container text-destructive-foreground-container"
                                  : c.status === "Pending SAR"
                                  ? "bg-tertiary text-on-tertiary"
                                  : "bg-tertiary-fixed text-on-tertiary-fixed"
                              }`}
                            >
                              <PortalIcon
                                name={
                                  c.status === "Cleared"
                                    ? "verified"
                                    : c.status === "Pending SAR"
                                    ? "upload_file"
                                    : "search_check"
                                }
                                className="text-[12px]"
                              />
                              <span>{c.status}</span>
                            </span>
                          </td>
                          <td className="py-4 px-4 text-end">
                            <div className="flex items-center justify-end gap-1.5">
                              {c.status !== "Cleared" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openOverlayFor("assign", c)}
                                    title="Assign Officer"
                                    className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-muted-foreground hover:text-on-surface transition-colors"
                                  >
                                    <PortalIcon name="person_add" className="text-[16px]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openOverlayFor("sar", c)}
                                    title="Attach SAR Document"
                                    className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-tertiary transition-colors"
                                  >
                                    <PortalIcon name="feed" className="text-[16px]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openOverlayFor("clear", c)}
                                    title="Mark Cleared"
                                    className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary transition-colors"
                                  >
                                    <PortalIcon name="check_circle" className="text-[16px]" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => openOverlayFor("detail", c)}
                                className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground font-bold text-[11px] hover:bg-primary/90 transition-all"
                              >
                                {c.status === "Cleared" ? "Review" : "Open"}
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

            <div className="p-4 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
              <div>
                Showing{" "}
                <span className="font-bold text-on-surface">
                  {filteredCases.length === 0 ? 0 : (safePage - 1) * pageSize + 1} -{" "}
                  {Math.min(safePage * pageSize, filteredCases.length)}
                </span>{" "}
                of <span className="font-bold text-on-surface">{filteredCases.length}</span> escalated accounts
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-medium disabled:opacity-50"
                >
                  Previous
                </button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((page) => (
                    <button
                      key={page}
                      type="button"
                      onClick={() => setCurrentPage(page)}
                      className={`w-7 h-7 rounded-lg font-bold ${
                        page === safePage
                          ? "bg-primary text-primary-foreground"
                          : "bg-surface-container hover:bg-surface-container-high text-on-surface font-medium"
                      }`}
                    >
                      {page}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-medium disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl p-5 bg-surface-container flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 text-xs text-muted-foreground">
            <div className="flex items-start gap-3">
              <PortalIcon name="verified_user" className="text-[24px] text-primary shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-on-surface">
                  FinCEN Bank Secrecy Act (BSA) &amp; FATF Recommendation 20 Compliant Case Management
                </div>
                <div className="text-[11px] text-on-surface-variant leading-relaxed">
                  All investigator disposition actions, SAR XML attachments, and case note modifications generate a
                  cryptographic SHA-256 hash appended to the ClickHouse Immutable WORM ledger under SEC Rule 17a-4.
                </div>
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-surface-container-lowest text-on-surface shadow-sm font-mono text-[11px] shrink-0">
              Active Vault Key: <span className="text-primary font-bold">ED2559-VAULT-2025-Q2</span>
            </div>
          </div>
        </div>
      </div>

      {/* Initiate AML Case File Drawer */}
      {overlay === "new-case" && (
        <div
          onClick={() => setOverlay(null)}
          className="fixed inset-0 bg-on-background/40 backdrop-blur-sm z-50 flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-surface-container-lowest h-full shadow-2xl flex flex-col justify-between overflow-hidden"
          >
            <div className="p-6 bg-surface-container-low flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                  <PortalIcon name="flip_camera_ios" className="text-[24px]" />
                </div>
                <div>
                  <h2 className="font-headline font-bold text-lg text-on-surface">Initiate AML Case File</h2>
                  <p className="text-xs text-muted-foreground font-medium">FINCEN-BSA / OFAC Rule 17a-4 Ingestion Protocol</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOverlay(null)}
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Target Trader Account
                </label>
                <input
                  value={newTrader}
                  onChange={(e) => setNewTrader(e.target.value)}
                  className="w-full bg-surface-container-low text-xs rounded-xl px-4 py-2.5 text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="Enter Trader Name, #TR-XXXXX, or Wallet Hash..."
                  type="text"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Primary Escalation Trigger
                  </label>
                  <select
                    value={newTrigger}
                    onChange={(e) => setNewTrigger(e.target.value)}
                    className="w-full bg-surface-container-low text-xs rounded-xl px-3 py-2.5 text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option>Structured Transactions (&lt;$10k threshold)</option>
                    <option>Sanctioned Jurisdiction / OFAC SDN Hit</option>
                    <option>PEP Association &amp; Rapid Volume Spike</option>
                    <option>Synthetic Identity / Tampered Document</option>
                    <option>Adverse Media / FIU Request</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Initial Priority SLA
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as AmlPriority)}
                    className="w-full bg-surface-container-low text-xs rounded-xl px-3 py-2.5 text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="Critical">Critical (FinCEN &lt;4h Urgent Freeze)</option>
                    <option value="High">High (12h Enhanced Due Diligence)</option>
                    <option value="Standard">Standard (48h Surveillance Queue)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Surveillance Narrative &amp; Forensic Context
                </label>
                <textarea
                  value={newNarrative}
                  onChange={(e) => setNewNarrative(e.target.value)}
                  className="w-full bg-surface-container-low text-xs rounded-xl p-3 text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="Detail anomalous telemetry, behavioral anomalies, counterparty address risk scores..."
                  rows={4}
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                  Attach Initial Evidence Package (ZIP / XML / PDF)
                </label>
                <button
                  type="button"
                  onClick={() => setNewAttachment("Chainalysis_Flow_Export_2025.zip")}
                  className="w-full rounded-xl p-6 bg-surface-container-low flex flex-col items-center justify-center text-center cursor-pointer hover:bg-surface-container transition-colors"
                >
                  <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-2">
                    <PortalIcon name="upload_file" className="text-[20px]" />
                  </div>
                  <span className="text-xs font-semibold text-on-surface">
                    {newAttachment ? `Attached: ${newAttachment}` : "Click to attach Chainalysis / FinCEN evidence archive"}
                  </span>
                </button>
              </div>
            </div>

            <div className="p-6 bg-surface-container-low flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setOverlay(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateNewCase}
                className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm flex items-center gap-2"
              >
                <PortalIcon name="add_task" className="text-[16px]" />
                <span>Register Case File</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Officer Drawer */}
      {overlay === "assign" && selectedCase && (
        <div
          onClick={() => setOverlay(null)}
          className="fixed inset-0 bg-black/45 backdrop-blur-sm z-50 flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface-container-lowest h-full shadow-2xl flex flex-col justify-between overflow-hidden"
          >
            <div className="p-6 bg-surface-container-low flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="person_add" className="text-[22px]" />
                </div>
                <div>
                  <h2 className="font-headline font-bold text-base text-on-surface">Assign Case Reviewer</h2>
                  <p className="text-xs text-muted-foreground font-mono">
                    {selectedCase.id} · {selectedCase.traderName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOverlay(null)}
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="p-6 space-y-3 flex-1 overflow-y-auto">
              <p className="text-xs text-muted-foreground mb-2">
                Select accredited compliance officer with available queue bandwidth:
              </p>
              {ANALYSTS.map((analyst) => {
                const selected = assignOfficer === analyst.name;
                return (
                  <label
                    key={analyst.name}
                    className={`p-3.5 rounded-xl flex items-center justify-between cursor-pointer transition-all ${
                      selected
                        ? "bg-primary-fixed/30 ring-1 ring-primary"
                        : "bg-surface-container-low hover:bg-surface-container"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="analyst_sel"
                        checked={selected}
                        onChange={() => setAssignOfficer(analyst.name)}
                        className="accent-primary"
                      />
                      <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">
                        {analyst.initials}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-on-surface">{analyst.name}</div>
                        <div className="text-[11px] text-muted-foreground">{analyst.title}</div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono px-2 py-0.5 bg-surface-container rounded-md text-on-surface-variant">
                      {analyst.active} Active
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="p-6 bg-surface-container-low flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setOverlay(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAssignSubmit}
                className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
              >
                Assign Officer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* File FinCEN Form 111 SAR Drawer */}
      {overlay === "sar" && selectedCase && (
        <div
          onClick={() => setOverlay(null)}
          className="fixed inset-0 bg-black/45 backdrop-blur-sm z-50 flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-[660px] max-w-full h-full bg-surface-container-lowest flex flex-col shadow-2xl"
          >
            <div className="p-6 bg-surface-container-low flex flex-col gap-3 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-error text-destructive-foreground flex items-center justify-center shadow-sm">
                    <PortalIcon name="verified" className="text-[24px]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-headline font-bold text-xl text-on-surface">File FinCEN Form 111 SAR</h2>
                      <span className="px-2 py-0.5 bg-error-container text-destructive-foreground-container text-[11px] font-bold rounded uppercase tracking-wider">
                        Level 5 Filing
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Suspicious Activity Report for <strong className="text-on-surface">{selectedCase.id}</strong> (
                      {selectedCase.traderName})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOverlay(null)}
                  className="w-8 h-8 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant flex items-center justify-center"
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="flex items-center flex-wrap gap-2 pt-1 font-mono text-[11px]">
                <span className="px-2.5 py-1 bg-surface-container rounded-md text-on-surface font-medium">
                  Account: <strong className="text-primary">{selectedCase.accountId}</strong>
                </span>
                <span className="px-2.5 py-1 bg-error-container text-error rounded-md font-bold">
                  Risk: {selectedCase.riskScore}/100 ({selectedCase.riskTag})
                </span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-on-surface">
              <div className="p-4 rounded-xl bg-error-container/60 flex items-start gap-3">
                <PortalIcon name="gavel" className="text-error text-[18px] mt-0.5" />
                <p className="text-xs text-destructive-foreground-container leading-relaxed">
                  Under <strong>31 U.S.C. 5318(g)(2)</strong>, unauthorized disclosure of a SAR filing carries severe
                  penalties. Anti-tipping-off safeguards remain locked across client portals.
                </p>
              </div>

              <div className="bg-surface-container-low p-4 rounded-xl space-y-3">
                <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Primary FinCEN Activity Classification
                </label>
                <select
                  value={sarClass}
                  onChange={(e) => setSarClass(e.target.value)}
                  className="w-full bg-surface-container-lowest text-on-surface text-xs font-semibold px-3 py-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option>Terrorist Financing / OFAC SDN Co-mingling (FinCEN 31.A)</option>
                  <option>Layering via High-Frequency FIX Bridge (FinCEN 35.C)</option>
                  <option>Wash Trading / Synthetic Liquidity Manipulation (FinCEN 29.B)</option>
                  <option>Structuring Deposits under $10,000 CTR Limit (FinCEN 18.A)</option>
                </select>

                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  {[
                    "Structuring under statutory limit",
                    "OFAC Sanctions Direct Nexus",
                    "Synthetic / Stolen Identity",
                    "Unregistered MSB Operator",
                  ].map((item) => {
                    const checked = sarTriggers.includes(item);
                    return (
                      <label
                        key={item}
                        className="flex items-center gap-2 p-2 bg-surface-container-lowest rounded-lg cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSarTriggers((prev) =>
                              checked ? prev.filter((x) => x !== item) : [...prev, item]
                            )
                          }
                          className="accent-primary w-4 h-4"
                        />
                        <span className="font-medium leading-tight">{item}</span>
                      </label>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground uppercase block mb-1">
                      Total Value Involved (USD)
                    </label>
                    <input
                      value={sarValueUsd}
                      onChange={(e) => setSarValueUsd(e.target.value)}
                      className="w-full bg-surface-container-lowest px-3 py-2 text-xs font-mono font-bold rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                      type="text"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground uppercase block mb-1">Activity Date Range</label>
                    <input
                      value={sarDateRange}
                      onChange={(e) => setSarDateRange(e.target.value)}
                      className="w-full bg-surface-container-lowest px-3 py-2 text-xs font-mono font-medium rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
                      type="text"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider">Regulatory Narrative Summary</span>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {sarWordCount} words · {sarNarrative.length} chars
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSarNarrative((v) => `${v}\n[Ledger Ref: ClickHouse Block #98204]`)}
                    className="px-2.5 py-1 bg-surface-container-lowest hover:bg-surface-container rounded text-[11px] font-semibold text-primary flex items-center gap-1"
                  >
                    <PortalIcon name="link" className="text-[13px]" />
                    <span>Cite Ledger Block #98204</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSarNarrative((v) => `${v}\n[WORM Proof: ED25519-0x9F41E80B]`)}
                    className="px-2.5 py-1 bg-surface-container-lowest hover:bg-surface-container rounded text-[11px] font-semibold text-tertiary flex items-center gap-1"
                  >
                    <PortalIcon name="fingerprint" className="text-[13px]" />
                    <span>Insert WORM Proof</span>
                  </button>
                </div>
                <textarea
                  value={sarNarrative}
                  onChange={(e) => setSarNarrative(e.target.value)}
                  rows={5}
                  className="w-full bg-surface-container-lowest p-3 rounded-lg text-xs leading-relaxed resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="bg-surface-container-low p-4 rounded-xl space-y-2.5">
                <span className="text-xs font-bold uppercase tracking-wider block">Submission Channel</span>
                <label className="flex items-start gap-3 p-3 bg-surface-container-lowest rounded-lg cursor-pointer">
                  <input
                    type="radio"
                    name="filing_channel"
                    checked={sarChannel === "direct"}
                    onChange={() => setSarChannel("direct")}
                    className="mt-0.5 accent-primary"
                  />
                  <div>
                    <span className="text-xs font-bold block">Direct BSA E-Filing Batch (SFTP TLS 1.3)</span>
                    <span className="text-[11px] text-muted-foreground">Automated XML transmission to FinCEN gateway node.</span>
                  </div>
                </label>
                <label className="flex items-start gap-3 p-3 bg-surface-container-lowest rounded-lg cursor-pointer">
                  <input
                    type="radio"
                    name="filing_channel"
                    checked={sarChannel === "manual"}
                    onChange={() => setSarChannel("manual")}
                    className="mt-0.5 accent-primary"
                  />
                  <div>
                    <span className="text-xs font-bold block">Manual Submission (Export Validated XSD Package)</span>
                    <span className="text-[11px] text-muted-foreground">Generate signed BSA Form 111 archive for portal upload.</span>
                  </div>
                </label>
              </div>

              <div className="p-4 rounded-xl bg-surface-container space-y-2">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sarFreezeAccount}
                    onChange={(e) => setSarFreezeAccount(e.target.checked)}
                    className="accent-error w-4 h-4"
                  />
                  <span className="text-xs font-semibold">
                    Place Trader {selectedCase.accountId} and Associated Wallets on Immediate Global Freeze
                  </span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sarHsmSeal}
                    onChange={(e) => setSarHsmSeal(e.target.checked)}
                    className="accent-primary w-4 h-4"
                  />
                  <span className="text-xs font-semibold">
                    Cryptographically Seal Dossier with HSM Ed25519 Private Key
                  </span>
                </label>
              </div>
            </div>

            <div className="p-5 bg-surface-container-low flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setOverlay(null)}
                className="px-4 py-2.5 rounded-lg bg-surface-container-high text-xs font-bold"
              >
                Cancel &amp; Return
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSarSubmit(true)}
                  className="px-4 py-2.5 rounded-lg bg-surface-container text-xs font-bold"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={() => handleSarSubmit(false)}
                  className="px-5 py-2.5 rounded-lg bg-error hover:bg-error/90 text-destructive-foreground text-xs font-bold flex items-center gap-2"
                >
                  <PortalIcon name="verified_user" className="text-[18px]" />
                  <span>Submit SAR &amp; Freeze Account</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mark AML Case Cleared Modal */}
      {overlay === "clear" && selectedCase && (
        <div
          onClick={() => setOverlay(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/50 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[560px] bg-surface-container-lowest rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="h-1.5 w-full bg-primary" />
            <div className="px-6 pt-5 pb-4 flex items-start justify-between">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-full bg-primary-fixed flex items-center justify-center text-primary shrink-0">
                  <PortalIcon name="verified" className="text-[24px]" />
                </div>
                <div>
                  <h2 className="font-headline text-lg font-bold text-on-surface">
                    Mark AML Case Cleared &amp; Close File
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Formal case disposition for <strong className="font-mono">{selectedCase.id}</strong> (
                    {selectedCase.traderName})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOverlay(null)}
                className="w-8 h-8 rounded-full bg-surface-container-low hover:bg-surface-container flex items-center justify-center"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="px-6 py-4 space-y-4 max-h-[68vh] overflow-y-auto">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-on-surface uppercase tracking-wide">
                  Compliance Disposition Reason <span className="text-error">*</span>
                </label>
                <select
                  value={clearReason}
                  onChange={(e) => setClearReason(e.target.value)}
                  className="w-full bg-surface-container-low text-on-surface text-xs font-semibold py-2.5 px-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="sar_exempt">SAR Exempt — False Positive / Cleared Commercial Counterparty</option>
                  <option value="no_suspicion">No Suspicious Activity Detected</option>
                  <option value="below_threshold">Below Statutory Threshold with Mitigating Documentation</option>
                  <option value="external_referral">Referred to External Supervisory Authority</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-on-surface uppercase tracking-wide">
                    Investigator Disposition Memo
                  </label>
                  <span className="text-[11px] font-mono text-muted-foreground">{clearMemo.length} / 1,000 characters</span>
                </div>
                <textarea
                  value={clearMemo}
                  onChange={(e) => setClearMemo(e.target.value.slice(0, 1000))}
                  rows={4}
                  className="w-full bg-surface-container-low text-on-surface text-xs leading-relaxed p-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                />
              </div>

              <div className="bg-surface-container-low/70 rounded-xl p-3 space-y-2">
                {[
                  {
                    label: `Release Risk Quarantine on Account ${selectedCase.accountId}`,
                    checked: clearReleaseQuarantine,
                    onChange: setClearReleaseQuarantine,
                  },
                  {
                    label: "Demote Trader Risk Tier to Nominal (Score: 22/100)",
                    checked: clearDemoteRisk,
                    onChange: setClearDemoteRisk,
                  },
                  {
                    label: "Notify Trader of Underwriting Completion via Email",
                    checked: clearNotifyTrader,
                    onChange: setClearNotifyTrader,
                  },
                  {
                    label: "Append Immutable Disposition Hash to ClickHouse WORM Ledger",
                    checked: clearWormSeal,
                    onChange: setClearWormSeal,
                  },
                ].map((opt) => (
                  <label key={opt.label} className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={(e) => opt.onChange(e.target.checked)}
                      className="accent-primary w-4 h-4"
                    />
                    <span className="text-xs font-medium text-on-surface">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="px-6 py-4 bg-surface-container flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setOverlay(null)}
                className="px-4 py-2.5 rounded-xl bg-surface-container-high text-on-surface text-xs font-semibold"
              >
                Cancel &amp; Keep Case Open
              </button>
              <button
                type="button"
                onClick={handleClearCaseSubmit}
                className="bg-primary hover:bg-[#3d6849] text-primary-foreground font-semibold text-xs py-2.5 px-5 rounded-xl shadow-md flex items-center gap-2"
              >
                <PortalIcon name="task_alt" className="text-[17px]" />
                <span>Confirm Clearance &amp; Close Case</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Case Forensic Dossier Drawer */}
      {overlay === "detail" && selectedCase && (
        <div
          onClick={() => setOverlay(null)}
          className="fixed inset-0 bg-black/45 backdrop-blur-sm z-50 flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-surface-container-lowest h-full shadow-2xl flex flex-col justify-between overflow-hidden"
          >
            <div className="p-6 bg-surface-container-low flex items-center justify-between">
              <div>
                <span className="font-mono text-xs font-bold text-primary">{selectedCase.id}</span>
                <h2 className="font-headline font-bold text-lg text-on-surface">{selectedCase.traderName}</h2>
                <p className="text-xs text-muted-foreground">
                  {selectedCase.accountId} · {selectedCase.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverlay(null)}
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="p-6 space-y-5 flex-1 overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-surface-container-low">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Risk Evaluation</span>
                  <span className="text-base font-mono font-bold text-error">{selectedCase.riskScore}/100</span>
                  <span className="block text-[11px] text-muted-foreground">{selectedCase.riskTag}</span>
                </div>
                <div className="p-3 rounded-xl bg-surface-container-low">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Current Status</span>
                  <span className="text-sm font-bold text-on-surface">{selectedCase.status}</span>
                  <span className="block text-[11px] text-muted-foreground">Assignee: {selectedCase.assignee}</span>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-surface-container-low space-y-2">
                <span className="text-[11px] font-bold uppercase text-muted-foreground block">Escalation Grounds</span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCase.grounds.map((g) => (
                    <span key={g} className="px-2.5 py-1 rounded-lg bg-surface-container-lowest font-semibold">
                      {g}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOverlay(null);
                    navigate("trader-detail");
                  }}
                  className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high font-semibold text-on-surface flex items-center gap-1.5"
                >
                  <PortalIcon name="person" className="text-[16px]" />
                  <span>Inspect Trader Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOverlay(null);
                    navigate("risk");
                  }}
                  className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high font-semibold text-on-surface flex items-center gap-1.5"
                >
                  <PortalIcon name="shield" className="text-[16px]" />
                  <span>Open Risk Surveillance</span>
                </button>
              </div>
            </div>
            <div className="p-5 bg-surface-container-low flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverlay("sar")}
                className="px-4 py-2 rounded-xl bg-tertiary text-on-tertiary text-xs font-bold"
              >
                File SAR
              </button>
              <button
                type="button"
                onClick={() => setOverlay("clear")}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
              >
                Mark Cleared
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
