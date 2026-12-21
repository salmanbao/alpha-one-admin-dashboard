"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

interface ReviewerOfficer {
  id: string;
  code: string;
  initials: string;
  name: string;
  title: string;
  desk: string;
  reviews30d: number;
  avgTime: string;
  approvalRate: number;
  rejectionRate: number;
  escalations: number;
  lastActive: string;
  biasLabel: string;
  biasTone: "primary" | "tertiary" | "error";
  driftScore: string;
  qaStatus: "Approved" | "Pending" | "Flagged";
}

interface ReviewEvent {
  id: string;
  officerId: string;
  timeUtc: string;
  ageLabel: string;
  windowBucket: "today" | "7d" | "30d";
  traderName: string;
  accountCode: string;
  document: string;
  duration: string;
  riskScore: string;
  riskTone: "primary" | "tertiary" | "error";
  dispositionKey: "approved" | "rejected" | "info" | "escalated";
  dispositionLabel: string;
  ruleMatch: string;
  note: string;
}

const INITIAL_OFFICERS: ReviewerOfficer[] = [
  {
    id: "marcus",
    code: "#REV-01",
    initials: "MV",
    name: "Marcus Vance",
    title: "CRO / Lead MLRO",
    desk: "Desk LND-KYC-01",
    reviews30d: 348,
    avgTime: "3m 45s",
    approvalRate: 89.2,
    rejectionRate: 8.4,
    escalations: 14,
    lastActive: "4m ago",
    biasLabel: "Balanced",
    biasTone: "primary",
    driftScore: "+0.2σ",
    qaStatus: "Approved",
  },
  {
    id: "sarah",
    code: "#REV-04",
    initials: "SJ",
    name: "Sarah Jenkins",
    title: "Senior AML Investigator",
    desk: "Desk LND-KYC-02",
    reviews30d: 312,
    avgTime: "4m 20s",
    approvalRate: 86.5,
    rejectionRate: 10.2,
    escalations: 18,
    lastActive: "12m ago",
    biasLabel: "Balanced",
    biasTone: "primary",
    driftScore: "-0.3σ",
    qaStatus: "Pending",
  },
  {
    id: "david",
    code: "#REV-02",
    initials: "DK",
    name: "David Kim",
    title: "Sanctions & OFAC Specialist",
    desk: "Desk LND-KYC-04",
    reviews30d: 284,
    avgTime: "5m 10s",
    approvalRate: 91.0,
    rejectionRate: 6.5,
    escalations: 22,
    lastActive: "Just now",
    biasLabel: "Approve-leaning (+1.4σ)",
    biasTone: "tertiary",
    driftScore: "+1.4σ",
    qaStatus: "Pending",
  },
  {
    id: "amina",
    code: "#REV-07",
    initials: "AL",
    name: "Amina Larsson",
    title: "Junior Compliance Analyst",
    desk: "Desk ARN-KYC-01",
    reviews30d: 218,
    avgTime: "4m 05s",
    approvalRate: 87.8,
    rejectionRate: 9.1,
    escalations: 7,
    lastActive: "25m ago",
    biasLabel: "Balanced",
    biasTone: "primary",
    driftScore: "+0.1σ",
    qaStatus: "Pending",
  },
  {
    id: "elena",
    code: "#REV-09",
    initials: "ER",
    name: "Elena Rostova",
    title: "Compliance Officer #09",
    desk: "Desk ZRH-KYC-03",
    reviews30d: 164,
    avgTime: "6m 15s",
    approvalRate: 94.2,
    rejectionRate: 4.2,
    escalations: 5,
    lastActive: "1h ago",
    biasLabel: "Approve-leaning (+2.1σ)",
    biasTone: "tertiary",
    driftScore: "+2.1σ",
    qaStatus: "Pending",
  },
  {
    id: "julian",
    code: "#REV-11",
    initials: "JV",
    name: "Julian Vance",
    title: "Triage Officer",
    desk: "Desk LND-KYC-06",
    reviews30d: 96,
    avgTime: "3m 50s",
    approvalRate: 84.1,
    rejectionRate: 12.5,
    escalations: 8,
    lastActive: "2h ago",
    biasLabel: "Reject-leaning (+1.8σ)",
    biasTone: "error",
    driftScore: "-1.8σ",
    qaStatus: "Pending",
  },
];

const DECISION_FEED: ReviewEvent[] = [
  {
    id: "KYC-94108",
    officerId: "marcus",
    timeUtc: "14:02 UTC",
    ageLabel: "(42m ago)",
    windowBucket: "today",
    traderName: "Elena Althaus",
    accountCode: "#TR-94182 (CHE)",
    document: "Swiss Passport (Biometric)",
    duration: "3m 12s",
    riskScore: "38/100 (Low-Med)",
    riskTone: "primary",
    dispositionKey: "approved",
    dispositionLabel: "Approved (Tier 2 Verification)",
    ruleMatch: "OCR-BIOMETRIC-PASS · Chip Auth 99.4%",
    note: "Biometric chip verification matched Swiss e-passport registry with zero adverse media matches.",
  },
  {
    id: "KYC-94102",
    officerId: "david",
    timeUtc: "13:18 UTC",
    ageLabel: "(1h 26m ago)",
    windowBucket: "today",
    traderName: "Viktor Abramov",
    accountCode: "#TR-55102 (CYP)",
    document: "Cyprus Passport",
    duration: "6m 40s",
    riskScore: "91/100 (OFAC Hit Level 2)",
    riskTone: "tertiary",
    dispositionKey: "escalated",
    dispositionLabel: "Escalated to MLRO",
    ruleMatch: "OFAC-SDN-2024-C7 · Fuzzy Lexical 84%",
    note: "Applicant submitted Cyprus passport with valid NFC chip, but World-Check SDN screening flagged phonetic alias match with Limassol shipping entity; escalated to Tier-2 financial crime unit.",
  },
  {
    id: "KYC-94095",
    officerId: "marcus",
    timeUtc: "12:45 UTC",
    ageLabel: "(2h ago)",
    windowBucket: "today",
    traderName: "Julian Moreau",
    accountCode: "#TR-74199 (FRA)",
    document: "Proof of Address (EDF Bill)",
    duration: "2m 50s",
    riskScore: "52/100 (Address Outdated)",
    riskTone: "error",
    dispositionKey: "rejected",
    dispositionLabel: "Rejected (PoA Expired >90d)",
    ruleMatch: "POA-RECENCY-90D · Document Age 114 Days",
    note: "Submitted utility statement dated 114 days prior to application; automated re-upload link issued to trader.",
  },
  {
    id: "KYC-94081",
    officerId: "sarah",
    timeUtc: "11:30 UTC",
    ageLabel: "(3h 15m ago)",
    windowBucket: "today",
    traderName: "Marco Bellini",
    accountCode: "#TR-49120 (ITA)",
    document: "Bank Statement (UniCredit)",
    duration: "4m 15s",
    riskScore: "29/100 (Missing Page 2)",
    riskTone: "tertiary",
    dispositionKey: "info",
    dispositionLabel: "Requested Info",
    ruleMatch: "DOC-COMPLETENESS-02 · Truncated PDF",
    note: "Page 2 IBAN header missing in scanned PDF; requested unedited bank statement export.",
  },
  {
    id: "KYC-94074",
    officerId: "amina",
    timeUtc: "10:15 UTC",
    ageLabel: "(4h 30m ago)",
    windowBucket: "7d",
    traderName: "Sophia Lindqvist",
    accountCode: "#TR-62104 (SWE)",
    document: "Driver's License (Swedish Transport Agency)",
    duration: "2m 40s",
    riskScore: "04/100 (Optimal)",
    riskTone: "primary",
    dispositionKey: "approved",
    dispositionLabel: "Approved (Tier 2 Full Access)",
    ruleMatch: "NORDIC-EID-PASS · Verified",
    note: "Clean KYC verification matched Swedish Transport Agency optical hologram database.",
  },
  {
    id: "KYC-94066",
    officerId: "elena",
    timeUtc: "09:40 UTC",
    ageLabel: "(5h 05m ago)",
    windowBucket: "30d",
    traderName: "Liam O'Connor",
    accountCode: "#TR-33918 (IRL)",
    document: "Irish Passport",
    duration: "3m 55s",
    riskScore: "06/100 (Clean Record)",
    riskTone: "primary",
    dispositionKey: "approved",
    dispositionLabel: "Approved (Tier 1 Custody)",
    ruleMatch: "EU-PASSPORT-NFC · Verified",
    note: "Instant liveness & NFC cryptographic check completed inside SLA target.",
  },
  {
    id: "KYC-94050",
    officerId: "julian",
    timeUtc: "Yesterday",
    ageLabel: "(1d ago)",
    windowBucket: "7d",
    traderName: "Tariq Al-Sayed",
    accountCode: "#TR-20488 (ARE)",
    document: "UAE Emirates ID",
    duration: "4m 10s",
    riskScore: "68/100 (VPN Geo Mismatch)",
    riskTone: "error",
    dispositionKey: "rejected",
    dispositionLabel: "Rejected (IP Tunneling)",
    ruleMatch: "GEO-ANOMALY-04 · ASN Proxy Detected",
    note: "Verification session initiated via commercial datacenter VPN exit node; flagged for device attestation.",
  },
];

const WINDOWS = [
  "Last 30 Days (Statutory Window)",
  "Last 7 Days (Active Cohort)",
  "Today (UTC Intraday)",
];

export function KycReviewerTrailStitchPage() {
  const { navigate } = usePlatform();
  const [officers, setOfficers] = React.useState<ReviewerOfficer[]>(INITIAL_OFFICERS);
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);

  const [officerFilter, setOfficerFilter] = React.useState("all");
  const [dispositionFilter, setDispositionFilter] = React.useState("all");
  const [windowIdx, setWindowIdx] = React.useState(0);
  const [selectedOfficerId, setSelectedOfficerId] = React.useState("marcus");
  const [feedWindow, setFeedWindow] = React.useState<"today" | "7d" | "30d">("today");
  const [page, setPage] = React.useState(1);
  const pageSize = 4;

  // Inspection drawer state (so1)
  const [inspectedOfficerId, setInspectedOfficerId] = React.useState("david");
  const [inspectedCaseId, setInspectedCaseId] = React.useState("KYC-94102");
  const [supervisorNotes, setSupervisorNotes] = React.useState(
    "Reviewer demonstrated exemplary diligence regarding the Abramov escalation. Slight approval drift in EU passports is justified given automated OCR pre-clearance. No systematic exclusion or uncalibrated bias detected.",
  );
  const [certifyFinma, setCertifyFinma] = React.useState(true);

  // Cryptographic Proofs modal state (so0)
  const [proofPeriod, setProofPeriod] = React.useState("Last 30 Days (Statutory Window) — Active");
  const [proofScope, setProofScope] = React.useState<"all" | "specific" | "flagged">("all");
  const [proofFormat, setProofFormat] = React.useState<"pdf_sig" | "csv_json">("pdf_sig");
  const [inclusions, setInclusions] = React.useState<Record<string, boolean>>({
    ledger: true,
    hsm: true,
    merkle: true,
    bias: true,
    jsonld: true,
  });

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const filteredOfficers = React.useMemo(() => {
    if (officerFilter === "all") return officers;
    return officers.filter((o) => o.id === officerFilter);
  }, [officers, officerFilter]);

  const activeFeedOfficer = officers.find((o) => o.id === selectedOfficerId) ?? officers[0];
  const inspectedOfficer = officers.find((o) => o.id === inspectedOfficerId) ?? officers[2];
  const inspectedCase = DECISION_FEED.find((c) => c.id === inspectedCaseId) ?? DECISION_FEED[1];

  const filteredFeed = React.useMemo(() => {
    return DECISION_FEED.filter((ev) => {
      const officerOk = officerFilter === "all" || ev.officerId === officerFilter;
      const dispOk = dispositionFilter === "all" || ev.dispositionKey === dispositionFilter;
      const winOk =
        feedWindow === "30d" ||
        (feedWindow === "7d" && (ev.windowBucket === "today" || ev.windowBucket === "7d")) ||
        ev.windowBucket === "today";
      return officerOk && dispOk && winOk;
    });
  }, [officerFilter, dispositionFilter, feedWindow]);

  const totalPages = Math.max(1, Math.ceil(filteredFeed.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedFeed = filteredFeed.slice((safePage - 1) * pageSize, safePage * pageSize);

  const openInspector = (officerId: string, caseId?: string) => {
    setInspectedOfficerId(officerId);
    const matchedCase =
      (caseId ? DECISION_FEED.find((c) => c.id === caseId) : undefined) ??
      DECISION_FEED.find((c) => c.officerId === officerId) ??
      DECISION_FEED[1];
    setInspectedCaseId(matchedCase.id);
    setSo1(true);
  };

  const handleExportAuditCsv = () => {
    exportToCsv(
      filteredFeed,
      [
        { key: "id", header: "Case ID", value: (r) => r.id },
        { key: "timeUtc", header: "Timestamp UTC", value: (r) => r.timeUtc },
        { key: "trader", header: "Trader", value: (r) => r.traderName },
        { key: "account", header: "Account", value: (r) => r.accountCode },
        { key: "disposition", header: "Disposition", value: (r) => r.dispositionLabel },
        { key: "duration", header: "Duration", value: (r) => r.duration },
        { key: "riskScore", header: "Risk Score", value: (r) => r.riskScore },
      ],
      "kyc-reviewer-audit-trail.csv",
    );
    recordAudit({
      action: "Exported KYC reviewer audit trail",
      entity: "kyc",
      summary: `Exported ${filteredFeed.length} reviewer decision records to CSV`,
    });
  };

  const handleGenerateProofPackage = () => {
    const includedKeys = Object.entries(inclusions)
      .filter(([, v]) => v)
      .map(([k]) => k);
    if (includedKeys.length === 0) {
      toast({
        title: "Select evidence artifacts",
        description: "Include at least one cryptographic artifact in the statutory bundle.",
        variant: "destructive",
      });
      return;
    }
    const payload = {
      generatedAt: new Date().toISOString(),
      period: proofPeriod,
      officerScope: proofScope,
      format: proofFormat,
      includedArtifacts: includedKeys,
      merkleRoot: "0x7e2b83491ca902fd1104419adfe824",
      officers:
        proofScope === "flagged"
          ? officers.filter((o) => o.biasTone !== "primary")
          : proofScope === "specific"
            ? officers.filter((o) => o.id === "david" || o.id === "sarah")
            : officers,
      decisions: DECISION_FEED,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `worm-cryptographic-proofs-${proofScope}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSo0(false);
    recordAudit({
      action: "Generated WORM cryptographic proof package",
      entity: "kyc",
      summary: `Exported ${proofFormat} statutory bundle (${proofPeriod}, scope=${proofScope}, artifacts=${includedKeys.join(",")})`,
    });
    toast({
      title: "Certified package downloaded",
      description: `Merkle proof bundle (${includedKeys.length} artifacts) saved.`,
    });
  };

  const handleExportDossier = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      officer: inspectedOfficer,
      inspectedCase,
      supervisorNotes,
      certifiedForFinma: certifyFinma,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `officer-dossier-${inspectedOfficer.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAudit({
      action: "Exported KYC officer QA dossier",
      entity: "kyc",
      entityId: inspectedOfficer.code,
      summary: `Exported audit dossier for ${inspectedOfficer.name}`,
    });
    toast({ title: "Officer dossier exported", description: `Downloaded officer-dossier-${inspectedOfficer.id}.json.` });
  };

  const handleOfficerQaDecision = (nextStatus: ReviewerOfficer["qaStatus"], actionLabel: string) => {
    if (nextStatus === "Approved" && !certifyFinma) {
      toast({
        title: "Certification required",
        description: "Check the FINMA statutory examination attestation before approving.",
        variant: "destructive",
      });
      return;
    }
    setOfficers((prev) => prev.map((o) => (o.id === inspectedOfficer.id ? { ...o, qaStatus: nextStatus } : o)));
    setSo1(false);
    recordAudit({
      action: actionLabel,
      entity: "kyc",
      entityId: inspectedOfficer.code,
      severity: nextStatus === "Flagged" ? "warning" : "info",
      summary: `${inspectedOfficer.name} (${inspectedOfficer.code}) marked ${nextStatus}: ${supervisorNotes.slice(0, 80)}`,
    });
    toast({
      title: actionLabel,
      description: `${inspectedOfficer.name} audit status updated to ${nextStatus}.`,
      variant: nextStatus === "Flagged" ? "destructive" : undefined,
    });
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <section className="px-8 py-3.5 bg-surface-container-low flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 font-label text-[11px] font-semibold tracking-wider text-outline uppercase">
            <button type="button" onClick={() => navigate("overview")} className="hover:text-primary transition-colors cursor-pointer uppercase">
              Operations
            </button>
            <span className="text-muted-foreground/60 font-normal">/</span>
            <button type="button" onClick={() => navigate("kyc")} className="hover:text-primary transition-colors cursor-pointer uppercase">
              Compliance &amp; KYC
            </button>
            <span className="text-muted-foreground/60 font-normal">/</span>
            <span className="text-primary font-bold">Reviewer Audit Trail</span>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-on-surface-variant">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
              <span className="font-bold tracking-tight">ADJUDICATION ENGINE: Active Auditing</span>
            </span>
            <span className="hidden md:inline text-muted-foreground/60">·</span>
            <span className="hidden md:inline">Reviewer Bias &amp; Throughput v2.4</span>
            <span className="hidden lg:inline text-muted-foreground/60">·</span>
            <span className="hidden lg:inline text-outline">
              WORM Ledger: <span className="text-on-surface font-semibold">0x7e2b...4419</span>
            </span>
            <span className="hidden xl:inline text-muted-foreground/60">·</span>
            <span className="hidden xl:inline text-primary font-semibold">Node: LND-PROD-01 (14ms)</span>
          </div>
        </section>

        <div className="p-8 space-y-8 max-w-[1720px] mx-auto w-full">
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-secondary-container flex items-center justify-center text-primary shadow-sm flex-shrink-0">
                <PortalIcon name="history_toggle_off" className="text-[30px]" fill />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <h1 className="font-headline text-3xl font-bold text-on-surface tracking-tight">Reviewer Audit Trail</h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-bold tracking-wide font-label uppercase">
                    SEC 17a-4 / FINMA
                  </span>
                </div>
                <p className="font-body text-sm text-on-surface-variant max-w-3xl leading-relaxed">
                  Reviewer-by-reviewer audit trail and throughput analytics for compliance leads to adjudicate officer
                  performance, disposition velocity, and statistical approval bias under FINMA &amp; SEC Rule 17a-4
                  human-oversight mandates.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 self-start lg:self-center flex-shrink-0">
              <button
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-bold transition-all shadow-sm"
                type="button"
                onClick={() => setSo0(true)}
              >
                <PortalIcon name="verified" className="text-[18px]" />
                <span>Cryptographic Proofs</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground hover:opacity-90 text-xs font-bold transition-all shadow-sm"
                type="button"
                onClick={handleExportAuditCsv}
              >
                <PortalIcon name="download" className="text-[18px]" />
                <span>Export Audit Log (CSV)</span>
              </button>
            </div>
          </header>

          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-label uppercase font-bold text-outline tracking-wider">Reviewers Active</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="badge" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="font-headline text-3xl font-bold text-on-surface tracking-tight">
                  {filteredOfficers.length} Officers
                </div>
                <p className="mt-1 text-xs text-on-surface-variant font-body">
                  {officers.filter((o) => o.qaStatus === "Approved").length} QA certified · {officers.filter((o) => o.qaStatus === "Flagged").length} flagged
                </p>
              </div>
              <div className="mt-4 pt-3 flex items-center gap-1.5 text-[11px] text-primary font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span>100% Rostering Coverage (Tier 1 &amp; 2)</span>
              </div>
            </div>
            <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-label uppercase font-bold text-outline tracking-wider">Reviews Completed Today</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="fact_check" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="font-headline text-3xl font-bold text-on-surface tracking-tight">142 Completed</div>
                <p className="mt-1 text-xs text-on-surface-variant font-body">+18% vs 7d running avg (120/day)</p>
              </div>
              <div className="mt-4 pt-3 flex items-center gap-1.5 text-[11px] text-primary font-semibold">
                <PortalIcon name="trending_up" className="text-[15px]" />
                <span>Backlog down 24% over 48 hours</span>
              </div>
            </div>
            <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-label uppercase font-bold text-outline tracking-wider">Avg Time / Review</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
                  <PortalIcon name="timer" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="font-headline text-3xl font-bold text-on-surface tracking-tight">4m 12s</div>
                <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-bold">
                  <PortalIcon name="check_circle" className="text-[13px]" />
                  <span>-38s vs SLA target (5m 00s)</span>
                </div>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between text-[11px] text-outline">
                <span>Fastest: Julian V. (2m 40s)</span>
                <span>Target SLA: &lt; 5m</span>
              </div>
            </div>
            <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-label uppercase font-bold text-outline tracking-wider">Approval Rate (Consensus)</span>
                <span className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-tertiary">
                  <PortalIcon name="pie_chart" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="font-headline text-3xl font-bold text-on-surface tracking-tight">88.4%</div>
                <p className="mt-1 text-xs text-on-surface-variant font-body">11.6% Rejected or Info Req</p>
              </div>
              <div className="mt-4 pt-3 flex items-center gap-1.5 text-[11px] text-on-surface-variant font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span>Within normal regulatory tolerance band (±3.2σ)</span>
              </div>
            </div>
          </section>

          <section className="p-5 rounded-2xl bg-surface-container-low shadow-sm">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-label font-bold uppercase tracking-wider text-outline">
                    Compliance Officer
                  </label>
                  <div className="relative">
                    <select
                      value={officerFilter}
                      onChange={(e) => {
                        setOfficerFilter(e.target.value);
                        if (e.target.value !== "all") setSelectedOfficerId(e.target.value);
                        setPage(1);
                      }}
                      className="w-full ps-3 pe-8 py-2 rounded-xl bg-surface-container text-xs text-on-surface font-semibold appearance-none focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                    >
                      <option value="all">All Reviewers (6 Monitored)</option>
                      {officers.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.title})
                        </option>
                      ))}
                    </select>
                    <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-outline text-[16px] pointer-events-none" />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-label font-bold uppercase tracking-wider text-outline">
                    Decision Disposition
                  </label>
                  <div className="relative">
                    <select
                      value={dispositionFilter}
                      onChange={(e) => {
                        setDispositionFilter(e.target.value);
                        setPage(1);
                      }}
                      className="w-full ps-3 pe-8 py-2 rounded-xl bg-surface-container text-xs text-on-surface font-semibold appearance-none focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                    >
                      <option value="all">All Decisions (Approved, Rejected, Escalated)</option>
                      <option value="approved">Approved Only (Tier 1 &amp; 2)</option>
                      <option value="rejected">Rejected (Fraud / Outdated Docs)</option>
                      <option value="info">Information Requested</option>
                      <option value="escalated">Escalated to MLRO / Legal</option>
                    </select>
                    <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-outline text-[16px] pointer-events-none" />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-label font-bold uppercase tracking-wider text-outline">
                    Statutory Window
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = (windowIdx + 1) % WINDOWS.length;
                      setWindowIdx(next);
                      setFeedWindow(next === 0 ? "30d" : next === 1 ? "7d" : "today");
                    }}
                    className="w-full ps-9 pe-3 py-2 rounded-xl bg-surface-container text-xs text-on-surface font-semibold text-start relative cursor-pointer hover:bg-surface-container-high"
                  >
                    <PortalIcon name="calendar_today" className="absolute start-3 top-1/2 -translate-y-1/2 text-outline text-[16px]" />
                    <span>{WINDOWS[windowIdx]}</span>
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end lg:self-end pt-2 lg:pt-0">
                <button
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-outline hover:text-on-surface hover:bg-surface-container transition-colors"
                  type="button"
                  onClick={() => {
                    setOfficerFilter("all");
                    setDispositionFilter("all");
                    setWindowIdx(0);
                    setFeedWindow("today");
                    setPage(1);
                    toast({ title: "Filters reset", description: "Showing all 6 compliance officers and recent events." });
                  }}
                >
                  Reset Filters
                </button>
                <button
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground hover:opacity-90 text-xs font-bold transition-all shadow-sm"
                  type="button"
                  onClick={() =>
                    toast({
                      title: "Audit query updated",
                      description: `${filteredOfficers.length} officer(s) · ${filteredFeed.length} matching disposition records.`,
                    })
                  }
                >
                  Apply Filters
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-surface-container-low shadow-sm overflow-hidden">
            <div className="p-6 pb-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="font-headline text-xl font-bold text-on-surface">Officer Adjudication Leaderboard</h2>
                  <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-bold font-mono">
                    {filteredOfficers.length} Officers Active
                  </span>
                </div>
                <p className="font-body text-xs text-on-surface-variant mt-1">
                  Comparative throughput, disposition velocity, escalation counts, and algorithmic bias scoring across assigned
                  KYC officers.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container text-xs text-on-surface-variant font-label">
                  <span className="w-2 h-2 rounded-full bg-primary"></span>
                  <span>Live WORM Auditing Enabled</span>
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs border-collapse">
                <thead>
                  <tr className="bg-surface-container text-outline font-label text-[10px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-6">Reviewer &amp; Accreditation</th>
                    <th className="py-3 px-4 text-end">Reviews (30d)</th>
                    <th className="py-3 px-4 text-center">Avg Time</th>
                    <th className="py-3 px-4">Approval Rate</th>
                    <th className="py-3 px-4">Rejection Rate</th>
                    <th className="py-3 px-4 text-center">Escalations</th>
                    <th className="py-3 px-4">Last Active</th>
                    <th className="py-3 px-4">Statistical Bias</th>
                    <th className="py-3 px-6 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {filteredOfficers.map((officer) => {
                    const isSelected = officer.id === selectedOfficerId;
                    return (
                      <tr
                        key={officer.id}
                        onClick={() => setSelectedOfficerId(officer.id)}
                        className={`transition-colors cursor-pointer ${
                          isSelected ? "bg-secondary-container/60 hover:bg-secondary-container" : "hover:bg-surface-container/60"
                        }`}
                      >
                        <td className="py-3.5 px-6">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs flex-shrink-0 ${
                                isSelected
                                  ? "bg-primary text-primary-foreground shadow-sm"
                                  : "bg-surface-container-highest text-on-surface"
                              }`}
                            >
                              {officer.initials}
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-headline font-bold text-on-surface text-sm">{officer.name}</span>
                                {isSelected && (
                                  <span className="w-2 h-2 rounded-full bg-primary" title="Currently Selected"></span>
                                )}
                                {officer.qaStatus === "Flagged" && (
                                  <span className="px-1.5 py-0.5 rounded bg-error-container text-destructive-foreground-container text-[10px] font-bold">
                                    Flagged
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-outline font-label">
                                {officer.title} · ID: {officer.code}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-end font-mono font-bold text-on-surface">{officer.reviews30d}</td>
                        <td className="py-3.5 px-4 text-center font-mono text-primary font-semibold">{officer.avgTime}</td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-2 rounded-full bg-surface-container-highest overflow-hidden">
                              <div className="h-full bg-primary rounded-full" style={{ width: `${officer.approvalRate}%` }}></div>
                            </div>
                            <span className="font-mono text-xs font-bold text-primary">{officer.approvalRate.toFixed(1)}%</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <div className="w-12 h-2 rounded-full bg-surface-container-highest overflow-hidden">
                              <div className="h-full bg-error rounded-full" style={{ width: `${officer.rejectionRate}%` }}></div>
                            </div>
                            <span className="font-mono text-xs text-on-surface-variant font-semibold">
                              {officer.rejectionRate.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-surface-container font-mono text-[11px] font-bold text-tertiary">
                            {officer.escalations}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-label text-outline text-[11px]">{officer.lastActive}</td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              officer.biasTone === "primary"
                                ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                                : officer.biasTone === "tertiary"
                                  ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                                  : "bg-error-container text-destructive-foreground-container"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                officer.biasTone === "primary"
                                  ? "bg-primary"
                                  : officer.biasTone === "tertiary"
                                    ? "bg-tertiary"
                                    : "bg-error"
                              }`}
                            ></span>
                            {officer.biasLabel}
                          </span>
                        </td>
                        <td className="py-3.5 px-6 text-end">
                          <button
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                              isSelected
                                ? "bg-primary text-primary-foreground shadow-sm"
                                : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                            }`}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openInspector(officer.id);
                            }}
                          >
                            {isSelected ? "Active · Inspect" : "Inspect"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl bg-surface-container-low shadow-sm p-6 sm:p-8 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-surface-container">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center text-primary-foreground font-bold shadow-sm">
                  {activeFeedOfficer.initials}
                </div>
                <div>
                  <div className="flex items-center gap-3">
                    <h3 className="font-headline text-lg sm:text-xl font-bold text-on-surface">
                      {activeFeedOfficer.name} — Chronological Decision Feed
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-secondary-container text-on-secondary-container text-[10px] font-mono font-bold">
                      ACTIVE SELECTION
                    </span>
                  </div>
                  <p className="font-body text-xs text-on-surface-variant mt-0.5">
                    {activeFeedOfficer.reviews30d} adjudications logged (30d) · Median latency: {activeFeedOfficer.avgTime} · WORM key:
                    0x9f1a...88dc
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-start lg:self-center">
                <span className="text-xs font-label text-outline font-semibold">Feed Filter:</span>
                <div className="inline-flex rounded-xl bg-surface-container p-1 text-xs font-bold text-on-surface-variant">
                  <button
                    className={`px-3 py-1 rounded-lg transition-colors ${
                      feedWindow === "today" ? "bg-surface-container-lowest text-primary shadow-xs" : "hover:text-on-surface"
                    }`}
                    type="button"
                    onClick={() => {
                      setFeedWindow("today");
                      setPage(1);
                    }}
                  >
                    Today (4)
                  </button>
                  <button
                    className={`px-3 py-1 rounded-lg transition-colors ${
                      feedWindow === "7d" ? "bg-surface-container-lowest text-primary shadow-xs" : "hover:text-on-surface"
                    }`}
                    type="button"
                    onClick={() => {
                      setFeedWindow("7d");
                      setPage(1);
                    }}
                  >
                    7 Days
                  </button>
                  <button
                    className={`px-3 py-1 rounded-lg transition-colors ${
                      feedWindow === "30d" ? "bg-surface-container-lowest text-primary shadow-xs" : "hover:text-on-surface"
                    }`}
                    type="button"
                    onClick={() => {
                      setFeedWindow("30d");
                      setPage(1);
                    }}
                  >
                    All ({DECISION_FEED.length})
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-3.5">
              {pagedFeed.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 rounded-xl bg-surface-container/70 hover:bg-surface-container transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`mt-1 w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                        ev.riskTone === "primary"
                          ? "bg-primary"
                          : ev.riskTone === "tertiary"
                            ? "bg-tertiary"
                            : "bg-error"
                      }`}
                    ></div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-on-surface">{ev.timeUtc}</span>
                        <span className="text-xs text-outline font-label">{ev.ageLabel}</span>
                        <span className="text-muted-foreground/60 font-bold">·</span>
                        <span className="font-headline font-bold text-on-surface text-sm">{ev.traderName}</span>
                        <span className="text-xs text-outline font-mono">{ev.accountCode}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-on-surface-variant">
                        <span className="flex items-center gap-1 text-outline">
                          <PortalIcon name="badge" className="text-[15px]" />
                          Document: {ev.document}
                        </span>
                        <span>·</span>
                        <span>
                          Decision Duration: <strong className="font-mono text-on-surface">{ev.duration}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          Risk Score:{" "}
                          <strong
                            className={`font-mono font-semibold ${
                              ev.riskTone === "primary"
                                ? "text-primary"
                                : ev.riskTone === "tertiary"
                                  ? "text-tertiary"
                                  : "text-error"
                            }`}
                          >
                            {ev.riskScore}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 self-end md:self-center">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold font-label ${
                        ev.dispositionKey === "approved"
                          ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                          : ev.dispositionKey === "escalated"
                            ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                            : ev.dispositionKey === "rejected"
                              ? "bg-error-container text-destructive-foreground-container"
                              : "bg-secondary-container text-on-secondary-container"
                      }`}
                    >
                      {ev.dispositionLabel}
                    </span>
                    <button
                      aria-label={`Inspect case ${ev.id}`}
                      className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-outline hover:text-on-surface"
                      type="button"
                      onClick={() => openInspector(ev.officerId, ev.id)}
                    >
                      <PortalIcon name="chevron_right" className="text-[16px]" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-outline border-t border-surface-container">
              <div className="flex items-center gap-2">
                <PortalIcon name="lock" className="text-[16px] text-primary" />
                <span>
                  Showing {pagedFeed.length} of {filteredFeed.length} recorded decisions · Cryptographically stamped into WORM storage
                </span>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-center">
                <button
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-surface-container text-on-surface-variant hover:text-on-surface font-semibold disabled:opacity-40"
                  type="button"
                >
                  Previous
                </button>
                <span className="font-mono font-bold text-on-surface px-2">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg bg-surface-container text-on-surface-variant hover:text-on-surface font-semibold disabled:opacity-40"
                  type="button"
                >
                  Next
                </button>
              </div>
            </div>
          </section>

          <footer className="p-6 rounded-2xl bg-surface-container-high/80 text-on-surface-variant space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary-fixed text-primary flex items-center justify-center">
                  <PortalIcon name="security" className="text-[20px]" />
                </div>
                <h4 className="font-headline font-bold text-sm text-on-surface">
                  Regulatory Compliance &amp; Non-Repudiation Guarantee
                </h4>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono text-outline">
                <span>SEC Rule 17a-4(f)</span>
                <span>·</span>
                <span>FINMA Circ. 08/21</span>
                <span>·</span>
                <span>GDPR Art. 22</span>
              </div>
            </div>
            <p className="font-body text-xs text-outline leading-relaxed">
              All reviewer adjudications, inspection timelines, biometric validations, and disposition rationales are
              cryptographically signed with FIDO2 officer hardware tokens and mirrored synchronously into write-once-read-many
              (WORM) storage. Review records are immutable for 7 statutory years. Merkle Root:{" "}
              <code className="font-mono text-on-surface font-semibold">0x7e2b83491ca902fd1104419adfe824</code>.
            </p>
          </footer>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-inverse-surface/50 backdrop-blur-sm overflow-y-auto"
          id="compliance-modal-overlay"
        >
          <div className="relative w-full max-w-2xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 sm:p-8 flex flex-col space-y-6 my-auto max-h-[942px] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-secondary-container flex items-center justify-center text-primary shrink-0 shadow-sm">
                  <PortalIcon name="key_vertical" className="text-[26px]" />
                </div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-headline font-bold text-on-surface tracking-tight leading-snug">
                    Generate Statutory Audit Log &amp; Cryptographic Proofs
                  </h2>
                  <p className="text-xs sm:text-sm font-body text-on-surface-variant mt-1 leading-relaxed">
                    Cryptographically certified export of officer review telemetry, disposition decisions, and bias metrics for
                    regulatory compliance.
                  </p>
                </div>
              </div>
              <button
                aria-label="Close export modal"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
                type="button"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-xl" />
              </button>
            </div>

            <div className="space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-label font-bold uppercase tracking-wider text-outline">
                  Statutory Period Scope
                </label>
                <select
                  value={proofPeriod}
                  onChange={(e) => setProofPeriod(e.target.value)}
                  className="w-full bg-surface-container-low hover:bg-surface-container px-4 py-3 rounded-xl text-sm font-body text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer font-semibold"
                >
                  <option>Last 30 Days (Statutory Window) — Active</option>
                  <option>Current Calendar Quarter (Q2 2025)</option>
                  <option>Year-to-Date (2025)</option>
                  <option>Custom WORM Block Range (Height #18,480,000 → #18,491,202)</option>
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-label font-bold uppercase tracking-wider text-outline">
                    Officer Scope Target
                  </label>
                  <span className="text-[11px] font-mono text-outline">{officers.length} Total Officers</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: "all" as const, label: "All Active Officers (6)" },
                    { id: "specific" as const, label: "Specific (Kim, Jenkins)" },
                    { id: "flagged" as const, label: "High-Variance Only" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setProofScope(opt.id)}
                      className={`p-3 rounded-xl text-xs font-bold text-left transition-all ${
                        proofScope === opt.id
                          ? "bg-secondary-container text-on-secondary-container ring-1 ring-primary"
                          : "bg-surface-container-low hover:bg-surface-container text-on-surface"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-label font-bold uppercase tracking-wider text-outline block">
                  Artifacts &amp; Cryptographic Evidence Inclusions
                </label>
                <div className="space-y-2 bg-surface-container-low/60 p-4 rounded-2xl">
                  {[
                    { key: "ledger", title: "Chronological Decision Ledger", sub: "Entries with timestamps, latency, and adjudicator UUIDs" },
                    { key: "hsm", title: "Ed2559 HSM Hardware Signatures", sub: "Dual-signed cryptographic nonces per officer verdict" },
                    { key: "merkle", title: "Merkle Tree Leaf Proofs (ClickHouse WORM)", sub: "Mathematical verification back to genesis ledger anchor" },
                    { key: "bias", title: "Statistical Bias & Drift Report", sub: "Z-score distribution and velocity anomaly indices" },
                    { key: "jsonld", title: "Raw JSON-LD Evidentiary Payload", sub: "Machine-readable schema for state audit pipelines" },
                  ].map((item) => (
                    <label key={item.key} className="flex items-start gap-3 cursor-pointer">
                      <input
                        checked={Boolean(inclusions[item.key])}
                        onChange={(e) => setInclusions((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                        className="mt-0.5 w-4 h-4 rounded text-primary accent-primary"
                        type="checkbox"
                      />
                      <div className="text-xs">
                        <span className="font-bold text-on-surface block">{item.title}</span>
                        <span className="text-on-surface-variant font-body">{item.sub}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { id: "pdf_sig" as const, badge: "Official Bundle", title: "Certified Audit Bundle + Merkle Chain", desc: "Archive with detached .sig & SHA-256 certificate" },
                  { id: "csv_json" as const, badge: "Developer · CLI", title: "Structured Regulatory Ledger", desc: "Normalized JSON-LD data stream for ingestion" },
                ].map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setProofFormat(fmt.id)}
                    className={`p-4 rounded-xl text-left flex flex-col justify-between space-y-2 transition-colors ${
                      proofFormat === fmt.id
                        ? "bg-secondary-container text-on-secondary-container ring-1 ring-primary"
                        : "bg-surface-container-low hover:bg-surface-container text-on-surface"
                    }`}
                  >
                    <div className="flex items-start justify-between w-full">
                      <PortalIcon name={fmt.id === "pdf_sig" ? "verified_user" : "terminal"} className="text-lg text-primary" />
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary text-primary-foreground uppercase">
                        {fmt.badge}
                      </span>
                    </div>
                    <div>
                      <span className="font-bold text-sm block">{fmt.title}</span>
                      <span className="text-xs text-on-surface-variant block mt-0.5">{fmt.desc}</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 pt-2">
                <button
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high text-sm font-semibold transition-colors"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  Cancel &amp; Return
                </button>
                <button
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-primary text-primary-foreground hover:bg-[#3d6749] text-sm font-semibold shadow-sm flex items-center justify-center gap-2.5 transition-all"
                  type="button"
                  onClick={handleGenerateProofPackage}
                >
                  <PortalIcon name="lock" className="text-[19px]" />
                  <span>Generate &amp; Download Certified Package</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <>
          <div className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-[2px] z-40" onClick={() => setSo1(false)}></div>
          <aside
            className="fixed top-0 end-0 h-full w-full max-w-2xl bg-surface-container-lowest shadow-2xl z-50 flex flex-col justify-between overflow-hidden"
            id="inspector-drawer"
          >
            <div className="p-6 bg-surface-container-low shrink-0">
              <div className="flex items-start justify-between gap-4 mb-2">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-container-high text-[10px] font-label font-bold text-on-surface-variant tracking-wider uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                    Officer Adjudication Deep-Dive · SEC 17a-4 / FINMA Art. 17
                  </div>
                  <h2 className="font-headline text-xl lg:text-2xl font-bold text-on-surface tracking-tight flex items-center gap-2">
                    {inspectedOfficer.name}
                    <span className="text-xs font-label font-bold px-2 py-0.5 rounded-md bg-secondary-container text-on-secondary-container">
                      {inspectedOfficer.code}
                    </span>
                  </h2>
                  <p className="text-xs text-on-surface-variant font-body">
                    {inspectedOfficer.title} · {inspectedOfficer.desk} · QA: {inspectedOfficer.qaStatus}
                  </p>
                </div>
                <button
                  aria-label="Close Inspector Drawer"
                  className="w-9 h-9 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-1 bg-surface-container-low">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container text-xs font-mono text-on-surface font-semibold">
                    <PortalIcon name="security" className="text-primary text-[15px]" fill />
                    FIDO2 YubiKey 5C: Verified
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-primary-fixed text-primary-foreground-fixed font-label text-[11px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                    Active Duty
                  </span>
                </div>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-all"
                  onClick={handleExportDossier}
                >
                  <PortalIcon name="download" className="text-[16px] text-primary" />
                  Export Dossier (.json)
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-surface">
              <section className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-surface-container-low shadow-sm">
                    <span className="text-[11px] font-label font-bold text-outline uppercase tracking-wider">Total Reviewed</span>
                    <div className="font-headline text-2xl font-bold text-on-surface mt-2">{inspectedOfficer.reviews30d}</div>
                    <span className="text-[10px] text-primary font-semibold">100% SLA quota</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container-low shadow-sm">
                    <span className="text-[11px] font-label font-bold text-outline uppercase tracking-wider">Avg Latency</span>
                    <div className="font-headline text-2xl font-bold text-on-surface mt-2">{inspectedOfficer.avgTime}</div>
                    <span className="text-[10px] text-outline">Target &lt; 5m 00s</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container-low shadow-sm">
                    <span className="text-[11px] font-label font-bold text-outline uppercase tracking-wider">Approval Rate</span>
                    <div className="font-headline text-2xl font-bold text-on-surface mt-2">
                      {inspectedOfficer.approvalRate.toFixed(1)}%
                    </div>
                    <span className="text-[10px] text-outline">Cohort Avg: 88.4%</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container-low shadow-sm">
                    <span className="text-[11px] font-label font-bold text-outline uppercase tracking-wider">Drift Z-Score</span>
                    <div className="font-headline text-2xl font-bold text-tertiary mt-2">{inspectedOfficer.driftScore}</div>
                    <span className="text-[10px] text-on-surface-variant">{inspectedOfficer.biasLabel}</span>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline font-bold text-base text-on-surface">Inspected Case Incident</h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-[11px] font-mono font-bold text-primary">
                    #{inspectedCase.id}
                  </span>
                </div>
                <div className="p-4 rounded-xl bg-surface-container-low shadow-sm space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-headline font-bold text-base text-on-surface">{inspectedCase.traderName}</div>
                      <div className="text-xs font-mono text-outline">
                        {inspectedCase.accountCode} · {inspectedCase.document}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-tertiary-container/30 text-on-tertiary-container text-xs font-bold">
                      {inspectedCase.dispositionLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-surface-container">
                      <span className="text-[10px] font-bold uppercase text-outline">Review Latency</span>
                      <div className="font-headline text-base font-bold text-on-surface mt-1">{inspectedCase.duration}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-surface-container">
                      <span className="text-[10px] font-bold uppercase text-outline">Trigger Rule Match</span>
                      <div className="font-mono text-xs font-semibold text-on-surface mt-1 truncate">
                        {inspectedCase.ruleMatch}
                      </div>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-container text-xs text-on-surface leading-relaxed">
                    {inspectedCase.note}
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="font-headline font-bold text-base text-on-surface">Supervisor Review &amp; Calibration</h3>
                <div className="p-4 rounded-xl bg-surface-container-low shadow-sm space-y-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-label font-bold uppercase tracking-wider text-outline" htmlFor="supervisor-notes">
                      Supervisory Attestation &amp; Variance Notes
                    </label>
                    <textarea
                      className="w-full p-3 rounded-xl bg-surface-container text-xs font-body text-on-surface focus:outline-none focus:ring-1 focus:ring-primary shadow-inner resize-none"
                      id="supervisor-notes"
                      rows={3}
                      value={supervisorNotes}
                      onChange={(e) => setSupervisorNotes(e.target.value)}
                    />
                  </div>
                  <label className="flex items-start gap-3 p-3 rounded-lg bg-surface cursor-pointer select-none">
                    <input
                      checked={certifyFinma}
                      onChange={(e) => setCertifyFinma(e.target.checked)}
                      className="mt-0.5 rounded text-primary focus:ring-primary h-4 w-4 bg-surface-container"
                      type="checkbox"
                    />
                    <div className="text-xs text-on-surface font-body">
                      <strong className="font-bold text-on-surface block">
                        Certify Adjudication Records for Statutory FINMA Examination
                      </strong>
                      <span className="text-outline text-[11px] block mt-0.5">
                        Attests that the 30-day cohort meets algorithmic parity and SEC 17a-4 record-keeping standards.
                      </span>
                    </div>
                  </label>
                </div>
              </section>
            </div>

            <div className="p-4 lg:px-6 bg-surface-container-low shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md">
              <button
                type="button"
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-surface-container hover:bg-error-container/40 text-error font-label text-xs font-bold transition-all flex items-center justify-center gap-1.5"
                onClick={() => handleOfficerQaDecision("Flagged", "Flagged officer for re-adjudication")}
              >
                <PortalIcon name="warning" className="text-[16px]" />
                Flag for Re-adjudication
              </button>
              <div className="w-full sm:w-auto flex items-center gap-2">
                <button
                  type="button"
                  className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label text-xs font-bold transition-all"
                  onClick={() => handleOfficerQaDecision("Pending", "Saved draft supervisory note")}
                >
                  Save Draft Note
                </button>
                <button
                  type="button"
                  className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-primary hover:opacity-90 text-primary-foreground font-label text-xs font-bold shadow-md transition-all flex items-center justify-center gap-1.5"
                  onClick={() => handleOfficerQaDecision("Approved", "Approved officer audit period")}
                >
                  <PortalIcon name="task_alt" className="text-[16px]" />
                  Approve Officer Audit Period
                </button>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
