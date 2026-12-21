"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type DocKey = "front" | "back" | "selfie" | "poa" | "sof";

interface DocTabMeta {
  key: DocKey;
  label: string;
  headerTitle: string;
  docCode: string;
  checksum: string;
  note: string;
}

const DOC_TABS: DocTabMeta[] = [
  {
    key: "front",
    label: "ID Front (Passport)",
    headerTitle: "SWISS CONFEDERATION PASSPORT",
    docCode: "PAS-CH-849201 · EXP: 14 NOV 2031",
    checksum: "#CH-OCR-7819",
    note: "Biometric chip & MRZ verified at 99.8% confidence.",
  },
  {
    key: "back",
    label: "ID Back / Inner Page",
    headerTitle: "SWISS PASSPORT INNER ENDORSEMENT",
    docCode: "PAS-CH-849201-P2 · ISSUE: ZÜRICH",
    checksum: "#CH-MRZ-7820",
    note: "Optical hologram & UV fibers validated with zero compression anomalies.",
  },
  {
    key: "selfie",
    label: "Selfie (3D Liveness)",
    headerTitle: "SUMSUB 3D BIOMETRIC LIVENESS CAPTURE",
    docCode: "LIVE-94182 · DISTANCE: 0.08",
    checksum: "#BIO-LIVENESS-998",
    note: "1:1 Euclidean facial match against passport portrait passed (99.8%).",
  },
  {
    key: "poa",
    label: "Proof of Address",
    headerTitle: "ZURICH MUNICIPAL UTILITY STATEMENT",
    docCode: "POA-CHE-2025 · DATED 114D AGO",
    checksum: "#POA-ZRH-4410",
    note: "Address matches civil domicile (Bahnhofstrasse 42, 8001 Zürich); aged > 90 days.",
  },
  {
    key: "sof",
    label: "Source of Funds",
    headerTitle: "SWISSUBS PERSONAL WEALTH ATTESTATION",
    docCode: "SOF-CHE-8812 · TIER-2 REVIEW",
    checksum: "#SOF-CH-1102",
    note: "Salary & equity liquidity statement submitted; awaiting final MLRO sign-off.",
  },
];

const REVIEWERS = [
  { name: "Marcus Vance", role: "CRO / Ops Principal", initials: "MV" },
  { name: "Sarah Jenkins", role: "Senior KYC Analyst", initials: "SJ" },
  { name: "Dr. K. Amann", role: "Zurich MLRO Desk", initials: "KA" },
];

const DEFICIENCY_ITEMS = [
  {
    id: "poa",
    title: "Proof of Residential Address",
    badge: "Flagged",
    badgeClass: "bg-error-container text-destructive-foreground-container",
    desc: "Utility bill > 90 days old or incomplete header address / missing issuer seal",
    defaultChecked: true,
  },
  {
    id: "rescan",
    title: "Identity Document Re-Scan",
    desc: "Front / Back re-scan due to glare, blur, or clipped border corners",
    defaultChecked: false,
  },
  {
    id: "sof",
    title: "Source of Wealth / Source of Funds (SoW / SoF)",
    badge: "Tier-2 Trigger",
    badgeClass: "bg-tertiary-fixed text-on-tertiary-fixed",
    desc: "Last 3 months certified personal bank statement or official Swiss tax assessment",
    defaultChecked: true,
  },
  {
    id: "liveness",
    title: "Enhanced 3D Biometric Liveness Re-verification",
    desc: "Real-time passive selfie video refresh to rule out synthetic spoofing",
    defaultChecked: false,
  },
  {
    id: "ubo",
    title: "Corporate Resolution / Beneficial Ownership (UBO)",
    desc: "Entity authorization documents for proprietary corporate trader accounts",
    defaultChecked: false,
  },
];

export function KycRecordDetailStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false); // Escalate to AML
  const [so1, setSo1] = React.useState(false); // Request Info

  const [reviewStatus, setReviewStatus] = React.useState<"In Review (Tier 2 Verification)" | "Approved · Tier 2 Verified" | "Rejected" | "Info Requested" | "Escalated to AML (#AML-2025-0418)">("In Review (Tier 2 Verification)");
  const [reviewerIdx, setReviewerIdx] = React.useState(0);
  const [activeDoc, setActiveDoc] = React.useState<DocKey>("front");
  const [zoomPct, setZoomPct] = React.useState(100);
  const [flaggedDocs, setFlaggedDocs] = React.useState<Record<string, boolean>>({});

  const [timeline, setTimeline] = React.useState([
    { title: "Assigned to Marcus Vance", meta: "14:02 UTC Today · Tier-2 Institutional Verification Desk", tone: "bg-primary" },
    { title: "Sanctions & PEP Scan Complete", meta: "13:50 UTC Today · SECO, OFAC & EU consolidated databases 0 hits", tone: "bg-primary/80" },
    { title: "Automated OCR Ingest Complete", meta: "13:47 UTC Today · SumSub Engine score 99.8%", tone: "bg-primary/60" },
    { title: "Documents Submitted", meta: "13:46 UTC Today · Client initiated via SumSub Web SDK", tone: "bg-muted-foreground/60" },
  ]);

  const [reviewerNote, setReviewerNote] = React.useState(
    "Passport verified against Swiss civil registry mock; proof of address matches Zurich utility bill dated 24 days ago. Verified for tier-2 institutional trading limits.",
  );
  const [noteStatus, setNoteStatus] = React.useState("Drafted 5m ago by M. Vance");

  // so0 AML Escalation form state
  const [amlVector, setAmlVector] = React.useState("Complex Corporate Vehicle / Offshore Linkage Suspicion");
  const [amlPriority, setAmlPriority] = React.useState<"standard" | "urgent" | "critical">("urgent");
  const [amlAssignee, setAmlAssignee] = React.useState("MLRO Tier-2 Escalation Desk — Marcus Vance / Lead Investigator Rostova");
  const [amlSummary, setAmlSummary] = React.useState(
    "Applicant submitted biometric Swiss passport with clean MRZ, but automated behavioral risk checks flagged co-located IP linkage with known high-risk corporate entity in Dubai (Interpol reference check #UAE-90412). In accordance with internal AML policy Art. 12, escalating dossier for full beneficial ownership and PEP nexus trace before funding release.",
  );
  const [amlSafeguards, setAmlSafeguards] = React.useState({
    quarantine: true,
    wormProof: true,
    notifyCro: true,
    notifyTrader: true,
  });

  // so1 Request Additional Information state
  const [deficiencies, setDeficiencies] = React.useState<Record<string, boolean>>({
    poa: true,
    rescan: false,
    sof: true,
    liveness: false,
    ubo: false,
  });
  const [deadline, setDeadline] = React.useState("48 Hours");
  const [channels, setChannels] = React.useState({ email: true, sms: true, portal: true });
  const [traderMsg, setTraderMsg] = React.useState(
    "Dear Elena, During our standard Tier-2 regulatory review of your account (#KYC-94182), we observed that the Zurich Municipal Electric utility bill submitted has an illegible meter address and was issued 114 days ago (exceeding our 90-day validity window). Additionally, please supply your recent 3-month personal bank statement verifying the source of funds for challenge allocation. Please upload high-resolution PDF or scan copies via your Trader Portal.",
  );
  const [attachmentAttached, setAttachmentAttached] = React.useState(true);
  const [privateNote, setPrivateNote] = React.useState(
    "Flagged for utility bill age during manual spot check. Trader has passed sanctions and facial matching.",
  );

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));

  const currentDoc = DOC_TABS.find((d) => d.key === activeDoc) ?? DOC_TABS[0];
  const currentReviewer = REVIEWERS[reviewerIdx];
  const selectedDefCount = Object.values(deficiencies).filter(Boolean).length;

  const prependTimeline = (title: string, meta: string) => {
    setTimeline((prev) => [{ title, meta, tone: "bg-primary" }, ...prev]);
  };

  const handleDownloadOriginal = () => {
    const payload = JSON.stringify(
      {
        kycId: "KYC-94182",
        applicant: "Elena Althaus",
        document: currentDoc.label,
        docCode: currentDoc.docCode,
        checksum: currentDoc.checksum,
        exportedAt: new Date().toISOString(),
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kyc-94182-${currentDoc.key}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast({ title: "Document dossier downloaded", description: `${currentDoc.label} manifest exported.` });
  };

  const handleEscalateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amlSummary.trim()) {
      toast({ title: "Case summary required", description: "Provide evidence grounding before opening AML case.", variant: "destructive" });
      return;
    }
    setReviewStatus("Escalated to AML (#AML-2025-0418)");
    prependTimeline("Escalated to AML (#AML-2025-0418)", `Just now · ${amlVector} · Assigned ${amlAssignee.split("—")[0].trim()}`);
    recordAudit({
      action: "Escalated KYC dossier to AML",
      entity: "kyc_case",
      entityId: "KYC-94182",
      summary: `Created AML-2025-0418 (${amlPriority.toUpperCase()}) · Vector: ${amlVector}`,
    });
    toast({ title: "AML Case #AML-2025-0418 created", description: amlSafeguards.quarantine ? "Account #MT5-882049 quarantined and MLRO notified." : "Dossier escalated to MLRO." });
    setSo0(false);
  };

  const handleDispatchInfoRequest = () => {
    if (selectedDefCount === 0) {
      toast({ title: "Select deficiency items", description: "Select at least one required document before dispatching.", variant: "destructive" });
      return;
    }
    setReviewStatus("Info Requested");
    prependTimeline("Dispatched Additional Info Request", `Just now · ${selectedDefCount} deficiencies · Deadline ${deadline}`);
    recordAudit({
      action: "Requested additional KYC documents",
      entity: "kyc_case",
      entityId: "KYC-94182",
      summary: `Requested ${selectedDefCount} documents (${deadline} SLA)`,
    });
    toast({ title: "Information request dispatched", description: `Sent to elena.a@scalper.ch with ${deadline} deadline.` });
    setSo1(false);
  };

  return (
    <>
      <div className="flex flex-col w-full space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-surface-container-low p-4 rounded-xl shadow-sm">
          <div className="flex items-center flex-wrap gap-2 text-xs">
            <button type="button" onClick={() => navigate("overview")} className="font-bold text-muted-foreground tracking-wider uppercase text-[10px] hover:text-on-surface">Operations</button>
            <span className="text-muted-foreground/60 text-[11px]">/</span>
            <button type="button" onClick={() => navigate("kyc")} className="font-semibold text-muted-foreground hover:text-on-surface transition-colors">Compliance &amp; KYC</button>
            <span className="text-muted-foreground/60 text-[11px]">/</span>
            <button type="button" onClick={() => navigate("kyc-reviews")} className="text-muted-foreground hover:text-on-surface">Reviews</button>
            <span className="text-muted-foreground/60 text-[11px]">/</span>
            <span className="font-bold text-primary bg-primary-fixed/40 px-2 py-0.5 rounded-md">ELENA ALTHAUS #KYC-94182</span>
          </div>
          <div className="flex items-center gap-2 self-start lg:self-auto bg-surface-container-high px-3 py-1.5 rounded-lg text-[11px] text-on-surface-variant font-label">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
            <span className="font-semibold text-on-surface">KYC ENGINE:</span>
            <span>SumSub Neural OCR v4.2</span>
            <span className="text-muted-foreground/60">·</span>
            <span className="text-primary font-bold">Biometric Liveness 99.8%</span>
            <span className="text-muted-foreground/60 hidden sm:inline">·</span>
            <span className="hidden sm:inline font-mono text-[10px] text-muted-foreground">WORM: 0x8a1f4b...39e2</span>
          </div>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 bg-surface-container rounded-xl p-6 shadow-sm">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 shadow-sm"><PortalIcon name="verified_user" className="text-[32px]" fill /></div>
            <div className="space-y-1.5">
              <div className="flex items-center flex-wrap gap-3">
                <h1 className="font-headline text-2xl lg:text-3xl font-bold text-on-surface tracking-tight leading-none">Elena Althaus</h1>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold shadow-sm ${
                  reviewStatus.startsWith("Approved")
                    ? "bg-primary-fixed text-primary-foreground-fixed"
                    : reviewStatus === "Rejected" || reviewStatus.startsWith("Escalated")
                      ? "bg-error-container text-destructive-foreground-container"
                      : "bg-tertiary-fixed text-on-tertiary-fixed"
                }`}>
                  <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
                  {reviewStatus}
                </span>
                <span className="text-xs font-medium text-muted-foreground bg-surface-container-high px-2.5 py-1 rounded-md">KYC-94182</span>
              </div>
              <p className="text-xs lg:text-sm text-muted-foreground flex items-center flex-wrap gap-2">
                <span>Swiss Passport (Biometric)</span>
                <span className="text-muted-foreground/60">·</span>
                <span className="font-semibold text-on-surface">Switzerland (CHE)</span>
                <span className="text-muted-foreground/60">·</span>
                <span>Submitted 44m ago (Today 13:46 UTC)</span>
                <span className="text-muted-foreground/60">·</span>
                <span className="inline-flex items-center gap-1 text-primary font-medium">
                  <PortalIcon name="account_circle" className="text-[16px]" />
                  Assigned: {currentReviewer.name} ({currentReviewer.role})
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center flex-wrap gap-2.5">
            <button
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary text-primary-foreground text-xs font-bold rounded-lg shadow-sm hover:opacity-95 transition-all"
              type="button"
              onClick={() => {
                setReviewStatus("Approved · Tier 2 Verified");
                prependTimeline("KYC Approved by Marcus Vance", "Just now · FIX API capital release triggered for #MT5-882049");
                recordAudit({ action: "Approved KYC dossier", entity: "kyc_case", entityId: "KYC-94182", summary: "Elena Althaus cleared Tier 2 verification" });
                toast({ title: "KYC Approved", description: "Tier 2 capital release triggered for #MT5-882049." });
              }}
            >
              <PortalIcon name="check_circle" className="text-[18px]" />
              Approve
            </button>
            <button
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-error-container text-destructive-foreground-container text-xs font-semibold rounded-lg hover:bg-error/20 transition-all"
              type="button"
              onClick={() => {
                setReviewStatus("Rejected");
                prependTimeline("KYC Rejected", "Just now · Applicant notified of verification rejection");
                recordAudit({ action: "Rejected KYC dossier", entity: "kyc_case", entityId: "KYC-94182", summary: "Elena Althaus verification rejected" });
                toast({ title: "KYC Rejected", description: "Verification dossier marked Rejected and logged." });
              }}
            >
              <PortalIcon name="cancel" className="text-[18px]" />
              Reject
            </button>
            <button className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-surface-container-high text-on-surface text-xs font-semibold rounded-lg hover:bg-surface-variant transition-all" type="button" onClick={() => setSo1(true)}>
              <PortalIcon name="contact_support" className="text-[18px]" />
              Request Info
            </button>
            <button
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-surface-container-high text-on-surface text-xs font-semibold rounded-lg hover:bg-surface-variant transition-all"
              type="button"
              onClick={() => {
                const nextIdx = (reviewerIdx + 1) % REVIEWERS.length;
                setReviewerIdx(nextIdx);
                const nextRev = REVIEWERS[nextIdx];
                prependTimeline(`Reassigned to ${nextRev.name}`, `Just now · ${nextRev.role}`);
                recordAudit({ action: "Reassigned KYC dossier", entity: "kyc_case", entityId: "KYC-94182", summary: `Assigned to ${nextRev.name}` });
                toast({ title: "Reviewer reassigned", description: `Dossier assigned to ${nextRev.name}.` });
              }}
            >
              <PortalIcon name="person_add" className="text-[18px]" />
              Reassign ({currentReviewer.initials})
            </button>
            <button className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-tertiary/15 text-tertiary text-xs font-bold rounded-lg hover:bg-tertiary/25 transition-all" type="button" onClick={() => setSo0(true)}>
              <PortalIcon name="warning" className="text-[18px]" />
              Escalate to AML
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-surface-container p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Risk Score</span>
              <PortalIcon name="security" className="text-primary text-[20px]" />
            </div>
            <div className="my-2 flex items-baseline gap-2">
              <span className="font-headline text-3xl font-bold text-on-surface">38</span>
              <span className="text-sm font-semibold text-muted-foreground">/ 100</span>
              <span className="ms-auto px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant">Low-Medium Risk</span>
            </div>
            <p className="text-[11px] text-on-surface-variant">Passing sanctions &amp; PEP check · 0 adverse hits</p>
            <div className="w-full bg-surface-variant h-1 rounded-full mt-3 overflow-hidden"><div className="bg-primary h-full rounded-full" style={{ width: "38%" }}></div></div>
          </div>
          <div className="bg-surface-container p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Submitted</span>
              <PortalIcon name="schedule" className="text-muted-foreground text-[20px]" />
            </div>
            <div className="my-2"><span className="font-headline text-3xl font-bold text-on-surface">44m ago</span></div>
            <p className="text-[11px] text-muted-foreground">Today, 13:46:12 UTC via Mobile Web SDK</p>
            <div className="text-[10px] text-on-surface-variant font-mono mt-3">Device: iOS 17.5.1 / Safari 17</div>
          </div>
          <div className="bg-surface-container p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Assigned Reviewer</span>
              <PortalIcon name="badge" className="text-muted-foreground text-[20px]" />
            </div>
            <div className="my-2 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold">{currentReviewer.initials}</div>
              <span className="font-headline text-xl font-bold text-on-surface">{currentReviewer.name}</span>
            </div>
            <p className="text-[11px] text-muted-foreground">{currentReviewer.role} · Queue Load: 8 active</p>
            <div className="text-[10px] text-primary font-semibold mt-3">Institutional Escalation Pool</div>
          </div>
          <div className="bg-surface-container p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Time in Queue</span>
              <PortalIcon name="hourglass_top" className="text-primary text-[20px]" />
            </div>
            <div className="my-2"><span className="font-headline text-3xl font-bold text-primary">44m 18s</span></div>
            <p className="text-[11px] text-muted-foreground">SLA Target: &lt; 2h 00m · <span className="font-semibold text-on-surface">1h 15m remaining</span></p>
            <div className="w-full bg-surface-variant h-1 rounded-full mt-3 overflow-hidden"><div className="bg-primary h-full rounded-full" style={{ width: "37%" }}></div></div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 flex flex-col space-y-6">
            <div className="bg-surface-container p-6 rounded-xl shadow-sm space-y-5">
              <div className="flex items-center justify-between pb-1 overflow-x-auto">
                <div className="flex items-center gap-1.5 p-1 bg-surface-container-high rounded-xl text-xs font-semibold">
                  {DOC_TABS.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveDoc(tab.key)}
                      className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                        activeDoc === tab.key
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-on-surface-variant hover:text-on-surface hover:bg-surface-variant"
                      }`}
                    >
                      {tab.label}
                      {flaggedDocs[tab.key] ? " (!)" : ""}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-container-low px-4 py-2.5 rounded-lg text-xs">
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${flaggedDocs[currentDoc.key] ? "bg-error" : "bg-primary"}`}></span>
                  <span className="font-bold text-on-surface tracking-wider text-[11px]">{currentDoc.headerTitle}</span>
                  <span className="text-muted-foreground text-[11px]">· {currentDoc.docCode}</span>
                </div>
                <div className="flex items-center gap-1 text-on-surface-variant">
                  <button className="p-1 hover:bg-surface-container-high rounded text-muted-foreground" title="Zoom Out" type="button" onClick={() => setZoomPct((z) => Math.max(70, z - 10))}><PortalIcon name="zoom_out" className="text-[18px]" /></button>
                  <span className="font-mono text-[11px] font-bold px-1.5 text-on-surface">{zoomPct}%</span>
                  <button className="p-1 hover:bg-surface-container-high rounded text-muted-foreground" title="Zoom In" type="button" onClick={() => setZoomPct((z) => Math.min(140, z + 10))}><PortalIcon name="zoom_in" className="text-[18px]" /></button>
                  <button className="p-1 hover:bg-surface-container-high rounded text-muted-foreground ms-1" title="Reset" type="button" onClick={() => setZoomPct(100)}><PortalIcon name="restart_alt" className="text-[18px]" /></button>
                  <div className="h-4 w-px bg-surface-variant mx-1"></div>
                  <button className="inline-flex items-center gap-1 px-2.5 py-1 bg-surface-container-high hover:bg-surface-variant rounded text-on-surface text-[11px] font-medium transition-colors" type="button" onClick={handleDownloadOriginal}>
                    <PortalIcon name="download" className="text-[16px]" />
                    Original (12.4 MB)
                  </button>
                  <button
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      flaggedDocs[currentDoc.key] ? "bg-error-container text-destructive-foreground-container" : "text-tertiary hover:bg-tertiary-fixed/20"
                    }`}
                    type="button"
                    onClick={() => {
                      const next = !flaggedDocs[currentDoc.key];
                      setFlaggedDocs((prev) => ({ ...prev, [currentDoc.key]: next }));
                      toast({
                        title: next ? "Flagged for re-upload" : "Re-upload flag cleared",
                        description: `${currentDoc.label} ${next ? "queued for applicant re-submission." : "flag cleared."}`,
                      });
                    }}
                  >
                    <PortalIcon name="flag" className="text-[16px]" />
                    {flaggedDocs[currentDoc.key] ? "Flagged" : "Flag Re-upload"}
                  </button>
                </div>
              </div>

              <div className="relative bg-surface-container-lowest p-6 rounded-xl overflow-hidden shadow-inner min-h-[380px] flex items-center justify-center">
                <div className="w-full max-w-2xl bg-[#f7f2ea] rounded-xl p-6 relative overflow-hidden shadow-md transition-transform origin-center" style={{ transform: `scale(${zoomPct / 100})` }}>
                  {activeDoc === "front" ? (
                    <>
                      <div className="flex items-center justify-between pb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded bg-[#d8232a] text-white flex items-center justify-center font-bold text-lg shadow-sm">+</div>
                          <div>
                            <div className="text-[10px] tracking-widest font-black uppercase text-muted-foreground">SCHWEIZERISCHE EIDGENOSSENSCHAFT · CONFÉDÉRATION SUISSE</div>
                            <div className="font-headline font-bold text-sm text-on-surface">PASSEPORT · PASSAPORTO · PASSPORT</div>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed-variant text-[10px] font-bold">
                          <PortalIcon name="verified" className="text-[13px]" />
                          AUTHENTICATED CH-CHIP
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-5 mt-3 pt-3">
                        <div className="col-span-4 flex flex-col items-center">
                          <div className="relative w-full aspect-[3/4] rounded-lg overflow-hidden bg-surface-container shadow-inner flex items-center justify-center">
                            <span className="font-headline font-bold text-3xl text-primary">EA</span>
                            <div className="absolute bottom-1 end-1 w-6 h-6 rounded-full bg-primary flex items-center justify-center text-[10px] font-bold text-white shadow-sm">CH</div>
                          </div>
                          <div className="mt-2 text-center">
                            <div className="italic text-xs text-muted-foreground opacity-75 font-serif select-none">Elena Althaus</div>
                            <div className="text-[9px] text-outline uppercase font-mono tracking-tighter">Laser Engraved Signature</div>
                          </div>
                        </div>
                        <div className="col-span-8 grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
                          <div><span className="text-[9px] uppercase font-bold text-muted-foreground">Type / Code</span><div className="font-mono font-bold text-on-surface">P / CHE</div></div>
                          <div><span className="text-[9px] uppercase font-bold text-muted-foreground">Passport No.</span><div className="font-mono font-bold text-primary tracking-wider text-sm">X8492014</div></div>
                          <div><span className="text-[9px] uppercase font-bold text-muted-foreground">Surname</span><div className="font-headline font-bold text-on-surface text-sm">ALTHAUS</div></div>
                          <div><span className="text-[9px] uppercase font-bold text-muted-foreground">Given Names</span><div className="font-headline font-bold text-on-surface text-sm">ELENA</div></div>
                          <div><span className="text-[9px] uppercase font-bold text-muted-foreground">Nationality</span><div className="font-semibold text-on-surface">SWISS (SUISSE)</div></div>
                          <div><span className="text-[9px] uppercase font-bold text-muted-foreground">Date of Birth</span><div className="font-mono font-semibold text-on-surface">12 APR 1992</div></div>
                          <div><span className="text-[9px] uppercase font-bold text-muted-foreground">Place of Origin</span><div className="font-semibold text-on-surface">ZÜRICH ZH</div></div>
                          <div><span className="text-[9px] uppercase font-bold text-muted-foreground">Date of Expiry</span><div className="font-mono font-bold text-primary">14 NOV 2031</div></div>
                        </div>
                      </div>
                      <div className="mt-4 pt-3 bg-surface-container/60 p-3 rounded-lg font-mono text-[11px] leading-relaxed tracking-widest text-on-surface select-all overflow-x-auto">
                        <div className="text-primary font-bold">P&lt;CHESURNAME&lt;&lt;ELENA&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;</div>
                        <div>8492014&lt;8CHE9204128F3111142&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;04</div>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-4 py-4">
                      <div className="flex items-center justify-between">
                        <span className="font-headline font-bold text-base text-on-surface">{currentDoc.headerTitle}</span>
                        <span className="px-2.5 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed text-[10px] font-bold">OCR VERIFIED</span>
                      </div>
                      <p className="text-xs text-on-surface leading-relaxed">{currentDoc.note}</p>
                      <div className="p-3 rounded-lg bg-surface-container/70 font-mono text-xs text-on-surface space-y-1">
                        <div>Document Code: {currentDoc.docCode}</div>
                        <div>Verification Checksum: {currentDoc.checksum}</div>
                        <div>Applicant: Elena Althaus (#KYC-94182) · CHE</div>
                      </div>
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px]">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed-variant font-bold"><PortalIcon name="done_all" className="text-[12px]" />MRZ Validated 100%</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed-variant font-bold"><PortalIcon name="face" className="text-[12px]" />Face Match: 99.8%</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed-variant font-bold"><PortalIcon name="shield" className="text-[12px]" />Tamper Check: Passed</span>
                    <span className="text-muted-foreground ms-auto font-mono text-[9px]">Neural Checksum {currentDoc.checksum}</span>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-low p-5 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-headline font-bold text-sm text-on-surface">Automated Engine Audits</span>
                  <span className="text-xs font-semibold text-primary">All Core Systems Operational</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-surface-container">
                    <PortalIcon name="check_circle" className="text-primary text-[20px] shrink-0" />
                    <div><span className="font-bold text-on-surface">Passive 3D Liveness Check</span><p className="text-[11px] text-muted-foreground mt-0.5">PASSED (99.8% confidence score · Micro-movement analysis positive)</p></div>
                  </div>
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-surface-container">
                    <PortalIcon name="face_retouching_natural" className="text-primary text-[20px] shrink-0" />
                    <div><span className="font-bold text-on-surface">Face Match vs Passport Photo</span><p className="text-[11px] text-muted-foreground mt-0.5">PASSED (1:1 Euclidean metric distance 0.08 · Threshold &lt; 0.40)</p></div>
                  </div>
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-surface-container">
                    <PortalIcon name="gavel" className="text-primary text-[20px] shrink-0" />
                    <div><span className="font-bold text-on-surface">Sanctions &amp; PEP List Filtering</span><p className="text-[11px] text-muted-foreground mt-0.5">PASSED (0 hits across OFAC, SECO, EU consolidated &amp; UN watchlists)</p></div>
                  </div>
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-surface-container">
                    <PortalIcon name="search_check" className="text-primary text-[20px] shrink-0" />
                    <div><span className="font-bold text-on-surface">Forgery &amp; Font Anomaly Audit</span><p className="text-[11px] text-muted-foreground mt-0.5">PASSED (Zero pixel compression artifacts · Hologram refraction verified)</p></div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col space-y-6">
            <div className="bg-surface-container p-5 rounded-xl shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Applicant Information</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-primary font-semibold"><span className="w-1.5 h-1.5 rounded-full bg-primary"></span>Verified Identity</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-primary-fixed text-primary-foreground-fixed flex items-center justify-center font-bold text-lg">EA</div>
                <div>
                  <div className="font-headline font-bold text-base text-on-surface">Elena Althaus</div>
                  <div className="text-xs text-muted-foreground">Natural Person · Retail Institutional Candidate</div>
                </div>
              </div>
              <div className="space-y-2.5 pt-2 text-xs">
                <div className="flex items-center justify-between"><span className="text-muted-foreground flex items-center gap-1.5"><PortalIcon name="mail" className="text-[16px]" />Email</span><span className="font-medium text-on-surface">elena.a@scalper.ch</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground flex items-center gap-1.5"><PortalIcon name="phone" className="text-[16px]" />Phone</span><span className="font-medium text-on-surface">+41 44 289 9120</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground flex items-center gap-1.5"><PortalIcon name="location_on" className="text-[16px]" />Domicile</span><span className="font-semibold text-on-surface">Zurich, Switzerland (CHE)</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground flex items-center gap-1.5"><PortalIcon name="cake" className="text-[16px]" />Date of Birth</span><span className="font-mono text-on-surface">12.04.1992 (33y)</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground flex items-center gap-1.5"><PortalIcon name="fingerprint" className="text-[16px]" />Swiss Tax ID</span><span className="font-mono font-semibold text-primary">CHE-109.842.110</span></div>
              </div>
            </div>

            <div className="bg-surface-container p-5 rounded-xl shadow-sm space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Linked Trading Account</span>
                <button type="button" onClick={() => navigate("trading-accounts")} className="text-xs font-bold font-mono text-primary hover:underline">MT5-882049 ↗</button>
              </div>
              <div className="p-3 bg-surface-container-low rounded-lg space-y-2">
                <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Trader ID</span><span className="font-bold text-on-surface font-mono">TR-94182</span></div>
                <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Challenge Program</span><span className="font-semibold text-on-surface">Scalper Surge 100k</span></div>
                <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Capital Allocation</span><span className="font-bold text-primary font-mono">$100,000 FIX API</span></div>
                <div className="flex items-center justify-between text-xs pt-1"><span className="text-muted-foreground">Stage Status</span><span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed-variant text-[11px] font-bold">Phase 2 Passed</span></div>
              </div>
              <p className="text-[11px] text-on-surface-variant italic">KYC approval automatically triggers capital release and FIX API credentials generation.</p>
            </div>

            <div className="bg-surface-container p-5 rounded-xl shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Audit Timeline</span>
                <span className="text-[11px] text-muted-foreground">Real-time Stream</span>
              </div>
              <div className="relative ps-6 space-y-4 before:absolute before:start-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-surface-variant">
                {timeline.map((evt, idx) => (
                  <div key={`${evt.title}-${idx}`} className="relative">
                    <div className={`absolute -start-6 top-1 w-2.5 h-2.5 rounded-full ${evt.tone} ring-4 ring-surface-container`}></div>
                    <div className="text-xs font-bold text-on-surface">{evt.title}</div>
                    <p className="text-[11px] text-muted-foreground">{evt.meta}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-surface-container p-5 rounded-xl shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Reviewer Notes</span>
                <span className="text-[11px] text-muted-foreground font-mono">ID: NT-8419</span>
              </div>
              <textarea
                className="w-full text-xs p-3 rounded-lg bg-surface-container-low text-on-surface focus:outline-none focus:ring-1 focus:ring-primary resize-none leading-relaxed"
                placeholder="Enter notes or audit annotations..."
                rows={4}
                value={reviewerNote}
                onChange={(e) => setReviewerNote(e.target.value)}
              />
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1"><PortalIcon name="history" className="text-[14px]" />{noteStatus}</span>
                <button
                  className="px-3 py-1 bg-surface-container-high hover:bg-surface-variant text-on-surface font-semibold rounded transition-colors"
                  type="button"
                  onClick={() => {
                    setNoteStatus("Saved just now by M. Vance");
                    prependTimeline("Reviewer Note Updated", `Just now · ${reviewerNote.slice(0, 64)}...`);
                    recordAudit({ action: "Saved KYC reviewer note", entity: "kyc_case", entityId: "KYC-94182", summary: reviewerNote.slice(0, 80) });
                    toast({ title: "Note saved", description: "Annotation sealed to KYC-94182 audit trail." });
                  }}
                >
                  Save Note
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low p-4 rounded-xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0"><PortalIcon name="verified" className="text-[18px]" /></div>
            <div>
              <div className="font-bold text-on-surface">SEC Rule 17a-4, GDPR Art. 17(3)(b) &amp; FINMA Circ. 2008/21 Compliance Verified</div>
              <div className="text-[11px] text-muted-foreground">Cryptographic review record locked in immutable ClickHouse WORM storage repository.</div>
            </div>
          </div>
          <div className="flex items-center gap-3 self-end md:self-auto font-mono text-[10px] text-muted-foreground bg-surface-container-high px-3 py-1.5 rounded-lg">
            <span className="text-on-surface-variant">Merkle Root:</span>
            <span className="text-primary font-bold">0x8a1f4b72e01a89c91e04...94182</span>
            <span className="text-primary font-sans font-bold ms-1">● WORM LOCKED</span>
          </div>
        </div>
      </div>

      {so0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-inverse-surface/60 backdrop-blur-md overflow-y-auto">
          <form onSubmit={handleEscalateSubmit} className="relative w-full max-w-3xl my-8 bg-surface-container-lowest rounded-2xl shadow-[0_20px_60px_rgba(46,50,48,0.22)] overflow-hidden">
            <div className="h-1.5 w-full bg-gradient-to-r from-error via-tertiary-container to-tertiary"></div>
            <div className="px-8 pt-7 pb-5 flex items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-error-container flex items-center justify-center text-error flex-shrink-0 shadow-sm"><PortalIcon name="security" className="text-[28px]" fill /></div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="font-headline font-bold text-xl text-on-surface">Escalate to AML &amp; Financial Crime Desk</h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-error-container text-destructive-foreground-container">Critical Action</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Initiate formal AML case file and lock trader allocation for <strong className="text-on-surface">Elena Althaus (#KYC-94182)</strong>
                  </p>
                </div>
              </div>
              <button className="p-2 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container-high transition-colors" title="Close modal" type="button" onClick={() => setSo0(false)}><PortalIcon name="close" className="text-[20px]" /></button>
            </div>

            <div className="mx-8 mb-6 p-4 rounded-xl bg-tertiary-fixed/40 border border-tertiary-container/30 flex items-start gap-3.5">
              <PortalIcon name="policy" className="text-tertiary text-[22px] flex-shrink-0 mt-0.5" fill />
              <div className="space-y-1 text-xs text-on-tertiary-fixed">
                <div className="font-bold uppercase tracking-wider text-[11px] text-tertiary">Mandatory Regulatory Filing Notice</div>
                <p className="leading-relaxed">
                  Escalating creates an immutable AML investigation record in compliance with <strong className="font-semibold">FINMA Art. 9, EU 5AMLD</strong>, and <strong className="font-semibold">FATF Rule 16</strong>. Trading credentials on account <span className="font-mono bg-surface-container-lowest/80 px-1.5 py-0.5 rounded font-semibold text-on-surface">#MT5-882049</span> will be placed under immediate risk quarantine.
                </p>
              </div>
            </div>

            <div className="px-8 space-y-6">
              <div className="space-y-2">
                <label className="text-xs font-label font-bold uppercase tracking-wider text-on-surface-variant flex items-center justify-between">
                  <span>Suspicion / Risk Vector Category <span className="text-error">*</span></span>
                  <span className="text-[11px] text-muted-foreground font-normal lowercase">AML taxonomy v4.8</span>
                </label>
                <div className="relative">
                  <select className="w-full px-4 py-2.5 bg-surface-container rounded-xl text-sm font-semibold text-on-surface appearance-none focus:outline-none focus:ring-2 focus:ring-primary pe-10 cursor-pointer shadow-inner" value={amlVector} onChange={(e) => setAmlVector(e.target.value)}>
                    <option>Complex Corporate Vehicle / Offshore Linkage Suspicion</option>
                    <option>PEP Nexus / Adverse Media Correlation</option>
                    <option>Sanction Boundary / Geo-Velocity Anomaly</option>
                    <option>Synthetic Identity / Document Tampering Indicator</option>
                    <option>Structuring / Source of Funds (SoF) Anomaly</option>
                    <option>High-Frequency Account Linkage &amp; Co-located Subnet Risk</option>
                  </select>
                  <PortalIcon name="expand_more" className="absolute end-3.5 top-3 text-muted-foreground pointer-events-none text-[20px]" />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-label font-bold uppercase tracking-wider text-on-surface-variant">
                  Investigation Priority &amp; SLA Target <span className="text-error">*</span>
                </label>
                <div className="grid grid-cols-3 gap-3 p-1.5 bg-surface-container rounded-xl">
                  {[
                    { id: "standard" as const, label: "Standard", sla: "(48h)" },
                    { id: "urgent" as const, label: "Urgent / Tier-1", sla: "(12h)" },
                    { id: "critical" as const, label: "Critical Freeze", sla: "(2h)" },
                  ].map((p) => {
                    const selected = amlPriority === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setAmlPriority(p.id)}
                        className={`py-2 px-3 rounded-lg text-xs transition-all text-center flex items-center justify-center gap-1.5 ${
                          selected
                            ? "font-bold bg-surface-container-lowest text-on-surface shadow-sm ring-2 ring-primary"
                            : "font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container-high"
                        }`}
                      >
                        {selected && <span className="w-2 h-2 rounded-full bg-tertiary"></span>}
                        <span>{p.label}</span>
                        <span className={`text-[10px] font-mono ${selected ? "text-primary font-bold" : "opacity-80"}`}>{p.sla}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-label font-bold uppercase tracking-wider text-on-surface-variant">
                  Assign to MLRO / Special Investigation Team <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <select className="w-full px-4 py-2.5 bg-surface-container rounded-xl text-sm font-semibold text-on-surface appearance-none focus:outline-none focus:ring-2 focus:ring-primary pe-10 cursor-pointer" value={amlAssignee} onChange={(e) => setAmlAssignee(e.target.value)}>
                    <option>MLRO Tier-2 Escalation Desk — Marcus Vance / Lead Investigator Rostova</option>
                    <option>Special Financial Crime Taskforce — Zurich Desk (Dr. K. Amann)</option>
                    <option>International Sanction Advisory Unit — Geneve External Liaison</option>
                    <option>Emergency Risk Committee &amp; Legal General Counsel</option>
                  </select>
                  <PortalIcon name="supervisor_account" className="absolute end-3.5 top-3 text-muted-foreground pointer-events-none text-[20px]" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-label font-bold uppercase tracking-wider text-on-surface-variant">
                    Investigation Case Summary &amp; Evidence Grounding <span className="text-error">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-muted-foreground">{amlSummary.length} characters</span>
                </div>
                <div className="relative">
                  <textarea
                    className="w-full p-4 bg-surface-container rounded-xl text-xs leading-relaxed font-body text-on-surface focus:outline-none focus:ring-2 focus:ring-primary resize-none shadow-inner"
                    rows={4}
                    value={amlSummary}
                    onChange={(e) => setAmlSummary(e.target.value)}
                  />
                  <div className="absolute bottom-3 end-3 flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high text-[10px] font-semibold text-muted-foreground">
                    <PortalIcon name="lock" className="text-[13px]" />
                    HSM Encrypted
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <span className="block text-xs font-label font-bold uppercase tracking-wider text-on-surface-variant">Immediate Enforcement Safeguards</span>
                <div className="space-y-2.5 bg-surface-container-low p-4 rounded-xl">
                  <label className="flex items-start gap-3 cursor-pointer select-none">
                    <input checked={amlSafeguards.quarantine} onChange={(e) => setAmlSafeguards((s) => ({ ...s, quarantine: e.target.checked }))} className="mt-0.5 w-4 h-4 rounded text-primary accent-primary cursor-pointer" type="checkbox" />
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-on-surface">Quarantine Trading Account #MT5-882049</span>
                      <p className="text-[11px] text-muted-foreground">Immediately revokes FIX API credentials, suspends incoming liquidity allocations, and halts order execution.</p>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer select-none">
                    <input checked={amlSafeguards.wormProof} onChange={(e) => setAmlSafeguards((s) => ({ ...s, wormProof: e.target.checked }))} className="mt-0.5 w-4 h-4 rounded text-primary accent-primary cursor-pointer" type="checkbox" />
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-on-surface">Attach Cryptographic HSM WORM Proof to Case Dossier</span>
                      <p className="text-[11px] text-muted-foreground">Produces a Write-Once-Read-Many cryptographic hash for regulatory evidentiary custody.</p>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer select-none">
                    <input checked={amlSafeguards.notifyCro} onChange={(e) => setAmlSafeguards((s) => ({ ...s, notifyCro: e.target.checked }))} className="mt-0.5 w-4 h-4 rounded text-primary accent-primary cursor-pointer" type="checkbox" />
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-on-surface">Notify Compliance Lead &amp; Chief Risk Officer via Secure Ingress</span>
                      <p className="text-[11px] text-muted-foreground">Dispatches encrypted priority broadcast to Desk Principals.</p>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer select-none">
                    <input checked={amlSafeguards.notifyTrader} onChange={(e) => setAmlSafeguards((s) => ({ ...s, notifyTrader: e.target.checked }))} className="mt-0.5 w-4 h-4 rounded text-primary accent-primary cursor-pointer" type="checkbox" />
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-on-surface">Notify Trader of Routine Underwriting Delay</span>
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-tertiary text-on-tertiary">Anti-Tipping-Off Safeguard Active</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">Dispatches neutral systemic review notification. Completely suppresses all AML, SAR, or investigative flags per 31 U.S.C. 5318(g)(2).</p>
                    </div>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono border-t border-surface-container-high pt-4">
                <div className="flex items-center gap-2"><PortalIcon name="verified_user" className="text-[15px] text-primary" /><span>SEC 17a-4, FINMA Art. 17 &amp; GDPR Compliance Sealing</span></div>
                <span className="text-primary font-bold">SHA-256 Key Armed</span>
              </div>

              <div className="pb-8 pt-2 flex items-center justify-end gap-3.5">
                <button className="px-5 py-2.5 rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high text-xs font-bold transition-all shadow-sm" type="button" onClick={() => setSo0(false)}>Cancel &amp; Return to Dossier</button>
                <button className="px-6 py-2.5 rounded-xl bg-error hover:bg-error/95 text-destructive-foreground text-xs font-bold tracking-wide flex items-center gap-2 shadow-md transition-all" type="submit">
                  <PortalIcon name="lock" className="text-[17px]" />
                  <span>Confirm Escalation &amp; Create AML Case #AML-2025-0418</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {so1 && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-[2px] transition-opacity duration-300" id="drawerBackdrop">
          <div className="fixed inset-y-0 end-0 max-w-full flex ps-10">
            <div className="w-screen max-w-2xl bg-surface-bright shadow-2xl flex flex-col justify-between overflow-hidden">
              <div className="px-7 py-5 bg-surface-container flex flex-col gap-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-sm"><PortalIcon name="contact_mail" className="text-[22px]" /></div>
                    <div>
                      <h2 className="text-lg font-headline font-bold text-on-surface leading-tight">Request Additional Information</h2>
                      <p className="text-xs text-on-surface-variant mt-0.5">Issue formal verification request to applicant Elena Althaus (#KYC-94182)</p>
                    </div>
                  </div>
                  <button className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high rounded-lg transition-colors" title="Close sheet" type="button" onClick={() => setSo1(false)}><PortalIcon name="close" className="text-[20px]" /></button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high font-mono text-[11px] text-on-surface"><PortalIcon name="mail" className="text-[14px] text-muted-foreground" />elena.a@scalper.ch</span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high font-mono text-[11px] text-on-surface"><PortalIcon name="smartphone" className="text-[14px] text-muted-foreground" />SMS: +41 44 289 9120</span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-container text-primary-foreground text-[11px] font-bold">Account #MT5-882049</span>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-7 py-6 space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs uppercase font-label tracking-wider font-bold text-muted-foreground">Document Deficiency &amp; Request Type</label>
                    <span className="text-[11px] text-primary font-semibold">{selectedDefCount} items selected</span>
                  </div>
                  <div className="space-y-2">
                    {DEFICIENCY_ITEMS.map((item) => {
                      const checked = Boolean(deficiencies[item.id]);
                      return (
                        <label
                          key={item.id}
                          className={`flex items-start gap-3 p-3.5 rounded-xl cursor-pointer transition-all ${
                            checked ? "bg-surface-container-low hover:bg-surface-container" : "bg-surface-container-lowest hover:bg-surface-container-low"
                          }`}
                        >
                          <input
                            checked={checked}
                            onChange={(e) => setDeficiencies((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                            className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary accent-[#4a7c59]"
                            type="checkbox"
                          />
                          <div className="space-y-0.5 text-xs">
                            <span className="font-bold text-on-surface flex items-center gap-1.5">
                              {item.title}
                              {item.badge && <span className={`px-2 py-0.2 rounded font-mono text-[10px] ${item.badgeClass}`}>{item.badge}</span>}
                            </span>
                            <p className="text-on-surface-variant">{item.desc}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="text-xs uppercase font-label tracking-wider font-bold text-muted-foreground">Response Deadline</label>
                  <div className="grid grid-cols-4 gap-2">
                    {["48 Hours", "72 Hours", "5 Days", "7 Days"].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDeadline(d)}
                        className={`py-2 text-xs rounded-lg text-center transition-colors ${
                          deadline === d
                            ? "font-bold bg-primary text-primary-foreground shadow-sm"
                            : "font-semibold bg-surface-container text-on-surface hover:bg-surface-container-high"
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-container text-xs text-on-surface-variant">
                    <PortalIcon name="info" className="text-[16px] text-tertiary" />
                    <span>Trader account <strong>#MT5-882049</strong> will remain in pending status. Capital allocation holds until verification clears.</span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="text-xs uppercase font-label tracking-wider font-bold text-muted-foreground">Communication Channels</label>
                  <div className="space-y-2">
                    <label className="flex items-center justify-between p-3 rounded-xl bg-surface-container cursor-pointer">
                      <div className="flex items-center gap-3">
                        <PortalIcon name="mail" className="text-primary text-[20px]" />
                        <div className="text-xs"><span className="font-semibold text-on-surface block">Automated Email Notification</span><span className="text-muted-foreground font-mono text-[11px]">elena.a@scalper.ch</span></div>
                      </div>
                      <input checked={channels.email} onChange={(e) => setChannels((c) => ({ ...c, email: e.target.checked }))} className="w-4 h-4 rounded text-primary focus:ring-primary accent-[#4a7c59]" type="checkbox" />
                    </label>
                    <label className="flex items-center justify-between p-3 rounded-xl bg-surface-container cursor-pointer">
                      <div className="flex items-center gap-3">
                        <PortalIcon name="sms" className="text-primary text-[20px]" />
                        <div className="text-xs"><span className="font-semibold text-on-surface block">SMS Direct Dispatch</span><span className="text-muted-foreground font-mono text-[11px]">+41 44 289 9120</span></div>
                      </div>
                      <input checked={channels.sms} onChange={(e) => setChannels((c) => ({ ...c, sms: e.target.checked }))} className="w-4 h-4 rounded text-primary focus:ring-primary accent-[#4a7c59]" type="checkbox" />
                    </label>
                    <label className="flex items-center justify-between p-3 rounded-xl bg-surface-container cursor-pointer">
                      <div className="flex items-center gap-3">
                        <PortalIcon name="web" className="text-primary text-[20px]" />
                        <div className="text-xs"><span className="font-semibold text-on-surface block">In-Portal Banner on Trader Web Dashboard</span><span className="text-muted-foreground text-[11px]">Displays high-priority submission prompt upon login</span></div>
                      </div>
                      <input checked={channels.portal} onChange={(e) => setChannels((c) => ({ ...c, portal: e.target.checked }))} className="w-4 h-4 rounded text-primary focus:ring-primary accent-[#4a7c59]" type="checkbox" />
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs uppercase font-label tracking-wider font-bold text-muted-foreground">Message to Trader (Visible in Portal)</label>
                    <button
                      className="text-xs text-primary font-bold hover:underline flex items-center gap-1"
                      type="button"
                      onClick={() => {
                        setTraderMsg(
                          "Dear Elena, Please upload a Swiss utility bill or bank confirmation issued within the past 90 days along with a 3-month personal Source of Funds statement via your encrypted portal within " + deadline + ".",
                        );
                        toast({ title: "Template loaded", description: "Swiss Tier-2 compliance template inserted." });
                      }}
                    >
                      <PortalIcon name="auto_fix_high" className="text-[14px]" />
                      Load Default Swiss Tier-2 Template
                    </button>
                  </div>
                  <textarea
                    className="w-full p-3.5 bg-surface-container rounded-xl text-xs text-on-surface leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
                    rows={5}
                    value={traderMsg}
                    onChange={(e) => setTraderMsg(e.target.value)}
                  />
                </div>

                {attachmentAttached && (
                  <div className="space-y-2">
                    <label className="text-xs uppercase font-label tracking-wider font-bold text-muted-foreground">Requirement Reference Guide</label>
                    <div className="p-3 bg-surface-container rounded-xl flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <PortalIcon name="picture_as_pdf" className="text-tertiary text-[24px]" />
                        <div className="text-xs"><span className="font-bold text-on-surface">Swiss_KYC_Standard_Requirements_v4.pdf</span><span className="text-muted-foreground block font-mono text-[11px]">1.2 MB · Attached for applicant reference</span></div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button className="p-1.5 text-on-surface-variant hover:text-on-surface transition-colors" title="Preview document details" type="button" onClick={() => toast({ title: "PDF Attachment Verified", description: "Swiss_KYC_Standard_Requirements_v4.pdf (1.2 MB) SHA-256 valid." })}><PortalIcon name="visibility" className="text-[18px]" /></button>
                        <button className="p-1.5 text-error hover:bg-error-container/30 rounded transition-colors" title="Remove attachment" type="button" onClick={() => setAttachmentAttached(false)}><PortalIcon name="delete" className="text-[18px]" /></button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs uppercase font-label tracking-wider font-bold text-muted-foreground">Internal Compliance Note (Private)</label>
                    <span className="text-[10px] uppercase font-bold text-tertiary tracking-wider flex items-center gap-1"><PortalIcon name="lock" className="text-[13px]" />Audited Ledger Only</span>
                  </div>
                  <textarea className="w-full p-3 bg-surface-container rounded-xl text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary" rows={2} value={privateNote} onChange={(e) => setPrivateNote(e.target.value)} />
                </div>
              </div>

              <div className="px-7 py-4 bg-surface-container flex flex-wrap items-center justify-between gap-3 shadow-[0_-2px_10px_rgba(46,50,48,0.05)]">
                <div className="flex items-center gap-2">
                  <PortalIcon name="lock_clock" className="text-primary text-[18px]" />
                  <span className="text-xs text-on-surface-variant font-medium">Auto-dispatches encrypted SMS token</span>
                </div>
                <div className="flex items-center gap-2">
                  <button className="px-4 py-2.5 rounded-xl bg-surface-container-high text-on-surface text-xs font-semibold hover:bg-surface-variant transition-colors" type="button" onClick={() => setSo1(false)}>Cancel</button>
                  <button
                    className="px-4 py-2.5 rounded-xl bg-surface-container-high text-on-surface text-xs font-semibold hover:bg-surface-variant transition-colors flex items-center gap-1.5"
                    type="button"
                    onClick={() => {
                      toast({ title: "Draft saved", description: "Information request draft stored locally." });
                      setSo1(false);
                    }}
                  >
                    <PortalIcon name="save" className="text-[16px]" />
                    Save Draft
                  </button>
                  <button className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-md hover:bg-primary/90 transition-all flex items-center gap-2" type="button" onClick={handleDispatchInfoRequest}>
                    <span>Dispatch Information Request</span>
                    <PortalIcon name="arrow_forward" className="text-[16px]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
