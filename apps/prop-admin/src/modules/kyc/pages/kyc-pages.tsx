"use client";

/**
 * KYC Module — pages.
 *
 *   1. KycOverviewPage  — KPIs + recent submissions table
 *   2. KycReviewsPage  — DataTable of KYC records with Approve/Reject/Request Info actions
 *   3. KycRiskPage     — risk distribution donut + high-risk records table
 *
 * UX Constitution refs:
 *   - §22-23 Contextual Actions: actions appear where the decision happens
 *   - §24 Destructive Actions: Reject wrapped in AlertDialog with consequence
 *   - §28 Entity Workspaces: "Request Info" reveals a small dialog for docs
 */

import { useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver, plural } from "@/lib/platform/terminology";
import { getTenantKyc, getTenantTraders, type KycRecord } from "@/lib/platform/mock-data";
import {
  applyKycDecision,
  effectiveKycStatus,
  getKycDecision,
  kycBlacklistMatch,
  useKycVersion,
} from "@/modules/kyc/kyc-store";
import { useLifecycleLog } from "@pfaas/lifecycle";
import {
  getFraudConsortiumVersion,
  matchFraudConsortiumIdentifier,
  readFraudConsortium,
  subscribeFraudConsortium,
} from "@pfaas/platform-core";
import { useMemo, useSyncExternalStore } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, kycStatusTone } from "@/components/platform/status";
import { DonutSeries } from "@/components/platform/charts";
import {
  ShieldCheck,
  Clock,
  FileSearch,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Download,
  FileText,
  Send,
  ShieldAlert,
  X,
  Eye,
  ZoomIn,
  RotateCw,
  History,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PermissionGuard } from "@/components/platform/guards";
import { formatPermissionRequirement, getKycRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { getSessionAudit, recordAudit } from "@/lib/audit";
import {
  addBlacklistEntry,
  addBlockedCountry,
  getKycBlacklistState,
  removeBlacklistEntry,
  removeBlockedCountry,
  useKycBlacklistVersion,
  type BlacklistEntryType,
} from "@/lib/kyc-blacklist-store";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const RISK_TONE: Record<KycRecord["riskLevel"], "success" | "warning" | "danger"> = {
  low: "success",
  medium: "warning",
  high: "danger",
};

const RISK_COLOR: Record<KycRecord["riskLevel"], string> = {
  low: "#059669",
  medium: "#f59e0b",
  high: "#dc2626",
};

/** Document types that a reviewer may request from an applicant. */
const REQUESTABLE_DOCS = [
  {
    id: "proof-of-address",
    label: "Proof of Address (utility bill, bank statement)",
    desc: "Dated within last 3 months",
  },
  {
    id: "selfie-with-id",
    label: "Selfie with ID",
    desc: "Holding government-issued photo ID",
  },
  {
    id: "bank-statement",
    label: "Bank Statement",
    desc: "Showing account holder name",
  },
  {
    id: "source-of-funds",
    label: "Source of Funds Declaration",
    desc: "Explaining the origin of trading capital",
  },
  {
    id: "other",
    label: "Other (specify in instructions)",
    desc: "Use instructions field below",
  },
] as const;

export function KycOverviewPage() {
  const { runtime, tenant, navigate, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const caps = getKycRoleCapabilities(user);
  useKycVersion(); // KPIs recompute when decisions change
  useLifecycleLog(); // R2-W3-01 — cross-app submissions re-render this queue
  const consortiumVersion = useSyncExternalStore(
    subscribeFraudConsortium,
    getFraudConsortiumVersion,
    () => 0,
  );
  const consortiumState = useMemo(() => {
    void consortiumVersion;
    return readFraudConsortium();
  }, [consortiumVersion]);
  const [consortiumQuery, setConsortiumQuery] = useState("");
  const consortiumHit = useMemo(
    () => (consortiumQuery.trim() ? matchFraudConsortiumIdentifier(consortiumQuery, consortiumState) : null),
    [consortiumQuery, consortiumState],
  );
  const [viewerRecord, setViewerRecord] = useState<KycRecord | null>(null);
  const records = getTenantKyc(tid).map((r) => ({ ...r, status: effectiveKycStatus(r) }));
  const pending = records.filter((r) => r.status === "pending").length;
  const inReview = records.filter((r) => r.status === "review").length;
  const approved = records.filter((r) => r.status === "approved").length;
  const rejected = records.filter((r) => r.status === "rejected").length;
  const highRisk = records.filter((r) => r.riskLevel === "high").length;

  const recent = [...records]
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
    .slice(0, 6);

  const handleExport = () => {
    exportToCsv(
      records,
      [
        { key: "accountName", header: term("trader"), value: (r) => r.accountName ?? "" },
        { key: "documentType", header: "Document", value: (r) => r.documentType },
        { key: "country", header: "Country", value: (r) => r.country },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "riskLevel", header: "Risk", value: (r) => r.riskLevel },
        { key: "submittedAt", header: "Submitted", value: (r) => r.submittedAt },
        { key: "reviewedAt", header: "Reviewed", value: (r) => r.reviewedAt ?? "" },
      ],
      `kyc-overview-${Date.now()}.csv`,
    );
  };

  const recentColumns: Column<KycRecord>[] = [
    { key: "account", header: term("trader"), cell: (r) => {
      const bl = kycBlacklistMatch(r);
      return (
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium">{r.accountName}</span>
        {bl.matched ? (
          <span className="text-[11px] font-semibold text-destructive" title={bl.reason}>
            · Sanctions match
          </span>
        ) : null}
        {r.source ? (
          <span className="text-[11px] font-medium text-muted-foreground" title="Submitted via the trader portal">
            · Portal
          </span>
        ) : null}
      </span>
      );
    }, sortValue: (r) => r.accountName ?? "" },
    { key: "documentType", header: "Document", cell: (r) => <span className="capitalize">{r.documentType}</span>, sortValue: (r) => r.documentType },
    { key: "country", header: "Country", cell: (r) => r.country, sortValue: (r) => r.country },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge tone={kycStatusTone(r.status)}>{r.status}</StatusBadge>,
      sortValue: (r) => r.status,
    },
    {
      key: "riskLevel",
      header: "Risk",
      cell: (r) => (
        <span
          className={
            r.riskLevel === "high"
              ? "text-xs font-semibold capitalize text-rose-600 dark:text-rose-400"
              : r.riskLevel === "medium"
                ? "text-xs font-medium capitalize text-amber-600 dark:text-amber-400"
                : "text-xs font-medium capitalize text-emerald-600 dark:text-emerald-400"
          }
        >
          {r.riskLevel}
        </span>
      ),
      sortValue: (r) => r.riskLevel,
    },
    {
      key: "submittedAt",
      header: "Submitted",
      cell: (r) => <span className="text-xs text-muted-foreground">{new Date(r.submittedAt).toLocaleDateString()}</span>,
      sortValue: (r) => r.submittedAt,
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <Button
          size="sm"
          variant="outline"
          className="h-7 whitespace-nowrap px-2 text-xs"
          onClick={(e) => {
            e.stopPropagation();
            setViewerRecord(r);
          }}
        >
          <Eye className="me-1 h-3 w-3" /> Review
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="KYC / AML"
        description={`Identity verification and anti-money-laundering checks for ${plural(term("trader")).toLowerCase()}.`}
        icon={ShieldCheck}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" className="whitespace-nowrap tabular-nums" onClick={() => navigate("kyc-reviews")}>
              Open Review Queue ({pending + inReview})
            </Button>
            {caps.canExportKyc ? (
              <Button
                size="sm"
                variant="outline"
                className="whitespace-nowrap"
                onClick={handleExport}
              >
                <Download className="me-1 h-4 w-4" /> Export
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent>
        {/* Cross-Tenant Fraud Consortium Instant Screening Strip */}
        <div className="mb-4 rounded-lg border border-border bg-card p-3.5 text-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <div className="font-semibold tabular-nums text-foreground">
                  Cross-Firm Fraud Screening ({consortiumState.signals.length} hashed signals)
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Screen an applicant email, payout wallet, or passport ID against opt-in cross-firm chargeback &amp; forgery hashes without sharing raw PII.
                </p>
              </div>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-80">
              <Input
                value={consortiumQuery}
                onChange={(e) => setConsortiumQuery(e.target.value)}
                placeholder="Check email, wallet, or PASS-UK-99812044..."
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>
          {consortiumQuery.trim() ? (
            <div
              className={`mt-2.5 rounded-md border px-3 py-2 text-[11px] ${
                consortiumHit
                  ? "border-destructive/50 bg-destructive/10 text-destructive"
                  : "border-emerald-500/35 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400"
              }`}
            >
              {consortiumHit ? (
                <span>
                  <strong>High-risk consortium match ({consortiumHit.id}):</strong>{" "}
                  {consortiumHit.category.replace(/_/g, " ")} reported by{" "}
                  {consortiumHit.reportedByTenantLabel} ({consortiumHit.confirmedIncidents} incidents) —{" "}
                  {consortiumHit.notes}
                </span>
              ) : (
                <span>No matching fraud signals found across participating firms.</span>
              )}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <button
            type="button"
            onClick={() => navigate("kyc-reviews")}
            className="block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard label="Pending" value={pending} icon={Clock} tone="warning" />
          </button>
          <button
            type="button"
            onClick={() => navigate("kyc-reviews")}
            className="block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard label="In Review" value={inReview} icon={FileSearch} />
          </button>
          <button
            type="button"
            onClick={() => navigate("kyc-reviews")}
            className="block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard label="Approved" value={approved} icon={CheckCircle2} tone="positive" />
          </button>
          <button
            type="button"
            onClick={() => navigate("kyc-reviews")}
            className="block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard label="Rejected" value={rejected} icon={XCircle} tone="negative" />
          </button>
          <button
            type="button"
            onClick={() => navigate("kyc-risk")}
            className="block w-full rounded-lg text-start transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MetricCard label="High Risk" value={highRisk} icon={AlertTriangle} tone="negative" />
          </button>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-medium">Recent Submissions</p>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => navigate("kyc-reviews")}>
              View full queue
            </Button>
          </div>
          <DataTable
            columns={recentColumns}
            data={recent}
            rowKey={(r) => r.id}
            onRowClick={(r) => setViewerRecord(r)}
            searchableText={(r) => `${r.traderName} ${r.documentType} ${r.country} ${r.status}`}
            searchPlaceholder="Search submissions…"
            pageSize={6}
            emptyTitle="No recent submissions"
            emptyDescription="New KYC submissions will appear here."
          />
        </div>
      </PageContent>
      {viewerRecord && (
        <KycDocumentViewer
          record={viewerRecord}
          open={!!viewerRecord}
          onOpenChange={(o) => {
            if (!o) setViewerRecord(null);
          }}
        />
      )}
    </Page>
  );
}

/**
 * Sumsub-grade KYC Document Inspector — Zoom (1x/2x/3x), Rotate 90°,
 * side-by-side OCR Extracted Data vs Signup Profile Diff, dynamic
 * Face Match / Tamper / PEP / Sanctions Hit Breakdown, Decision Audit
 * History, and inline Approve / Reject / Request Info actions.
 */
function KycDocumentViewer({ record, open, onOpenChange }: {
  record: KycRecord;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { runtime, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const canApprove = getKycRoleCapabilities(user).canApproveKyc;
  useKycVersion();

  const [activeDoc, setActiveDoc] = useState<"front" | "back" | "selfie">("front");
  const [zoom, setZoom] = useState<1 | 2 | 3>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [inlineAction, setInlineAction] = useState<null | "reject" | "info" | "override">(null);
  const [inlineReason, setInlineReason] = useState("");

  const effectiveStatus = effectiveKycStatus(record);
  const currentDecision = getKycDecision(record.id);
  const bl = kycBlacklistMatch(record);
  const trader = getTenantTraders(tid).find((t) => t.id === record.traderId);
  const docLabel = record.documentType.replace("-", " ");
  const seed = record.id.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  const initials = record.traderName
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  // Dynamic forensic telemetry driven by risk level + blacklist match
  const faceMatchScore =
    record.riskLevel === "high" ? 68 + (seed % 14) : record.riskLevel === "medium" ? 84 + (seed % 9) : 94 + (seed % 5);
  const tamperRisk =
    record.riskLevel === "high" ? "Suspicious EXIF / font kerning anomaly" : record.riskLevel === "medium" ? "Low-contrast glare on MRZ zone" : "Clean — 0 tamper markers";
  const pepHit = record.riskLevel === "high" || bl.matched;
  const sanctionsHit = bl.matched;
  const docNumber = `${record.country.slice(0, 2).toUpperCase()}-${String(400000 + (seed * 97) % 599999)}`;
  const dobYear = 1978 + (seed % 22);
  const dobMonth = String(1 + (seed % 12)).padStart(2, "0");
  const dobDay = String(1 + (seed % 27)).padStart(2, "0");
  const ocrDob = `${dobYear}-${dobMonth}-${dobDay}`;
  const ocrExpiry = `${2027 + (seed % 5)}-${dobMonth}-${dobDay}`;
  const signupCountry = trader?.country ?? record.country;
  const countryMismatch = signupCountry.toLowerCase() !== record.country.toLowerCase();

  const auditHistory = getSessionAudit()
    .filter((a) => a.entityId === record.id)
    .slice(0, 6);

  const mkSvg = (kind: "front" | "back" | "selfie") => {
    const bg = kind === "selfie" ? "#e8e0d4" : "#f4efe6";
    const accent = kind === "selfie" ? "#4a7c59" : "#705c30";
    const label =
      kind === "front"
        ? `${docLabel.toUpperCase()} · FRONT`
        : kind === "back"
          ? `${docLabel.toUpperCase()} · BACK / MRZ`
          : "SELFIE / LIVENESS";
    const body =
      kind === "selfie"
        ? `<circle cx="100" cy="70" r="36" fill="${accent}" opacity="0.18"/>
           <circle cx="100" cy="60" r="22" fill="${accent}" opacity="0.35"/>
           <rect x="60" y="95" width="80" height="40" rx="20" fill="${accent}" opacity="0.25"/>`
        : `<rect x="14" y="14" width="172" height="4" fill="${accent}" opacity="0.5"/>
           <rect x="14" y="24" width="90" height="3" fill="#8a7a60" opacity="0.4"/>
           <rect x="14" y="32" width="120" height="3" fill="#8a7a60" opacity="0.4"/>
           <text x="100" y="74" text-anchor="middle" font-size="24" font-weight="700" fill="${accent}">${initials}</text>
           <text x="100" y="94" text-anchor="middle" font-size="9" font-family="monospace" fill="#5a4a30">${docNumber}</text>
           ${kind === "back" ? `<text x="14" y="118" font-size="9" font-family="monospace" fill="#5a4a30">P&lt;${record.country.slice(0, 3).toUpperCase()}${record.traderName.replace(/[^A-Z]/g, "").slice(0, 12).padEnd(12, "<")}...</text>` : ""}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="156" viewBox="0 0 200 140">
      <rect width="200" height="140" fill="${bg}" rx="8"/>
      <rect x="6" y="6" width="188" height="128" fill="none" stroke="${accent}" stroke-width="1.5" stroke-dasharray="4 3" rx="6" opacity="0.5"/>
      ${body}
      <text x="100" y="132" text-anchor="middle" font-size="9" font-weight="600" fill="${accent}" letter-spacing="1">${label}</text>
      <text x="190" y="12" text-anchor="end" font-size="8" fill="#8a7a60" opacity="0.6">seed ${seed % 9999}</text>
    </svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  };

  const docs = [
    { id: "front" as const, title: `${docLabel} (front)`, detail: `${record.country} · ${docNumber}`, src: mkSvg("front") },
    { id: "back" as const, title: `${docLabel} (back)`, detail: "MRZ / barcode region", src: mkSvg("back") },
    { id: "selfie" as const, title: "Selfie / liveness", detail: `Face match ${faceMatchScore}%`, src: mkSvg("selfie") },
  ];
  const currentDoc = docs.find((d) => d.id === activeDoc) ?? docs[0];

  const handleInlineApprove = () => {
    if (!canApprove) return;
    if (bl.matched) {
      setInlineAction("override");
      setInlineReason("");
      return;
    }
    const res = applyKycDecision(record.id, "approved");
    if (!res.ok) {
      setInlineAction("override");
      toast({ title: "Compliance Override Required", description: res.reason, variant: "destructive" });
      return;
    }
    toast({ title: "KYC Approved", description: `${record.traderName} verified from document inspector.` });
    onOpenChange(false);
  };

  const handleConfirmInlineAction = () => {
    if (!inlineAction || inlineReason.trim().length < 5) return;
    if (inlineAction === "override") {
      const res = applyKycDecision(record.id, "approved", { complianceOverrideReason: inlineReason.trim() });
      if (res.ok) {
        toast({ title: "Approved with MLRO Override", description: `${record.traderName} approved under logged override.` });
      }
    } else if (inlineAction === "reject") {
      applyKycDecision(record.id, "rejected", { reason: inlineReason.trim() });
      toast({ title: "KYC Rejected", description: `${record.traderName} rejected — ${inlineReason.trim()}`, variant: "destructive" });
    } else if (inlineAction === "info") {
      applyKycDecision(record.id, "info-requested", { reason: inlineReason.trim() });
      toast({ title: "Additional Info Requested", description: `Document request dispatched to ${record.traderName}.` });
    }
    setInlineAction(null);
    setInlineReason("");
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setZoom(1);
          setRotation(0);
          setInlineAction(null);
          setInlineReason("");
        }
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <FileSearch className="h-4 w-4" />
            <span>KYC Forensic Inspector — {record.traderName}</span>
            <StatusBadge tone={kycStatusTone(effectiveStatus)} className="capitalize">
              {effectiveStatus}
            </StatusBadge>
            <span
              className="text-xs font-medium capitalize"
              style={{ color: RISK_COLOR[record.riskLevel] }}
            >
              · {record.riskLevel} risk
            </span>
          </DialogTitle>
          <DialogDescription>
            {docLabel} · {record.country} · Submitted {new Date(record.submittedAt).toLocaleString()} · Provider:{" "}
            {record.documentType === "passport" ? "Onfido" : "Sumsub"}
          </DialogDescription>
        </DialogHeader>

        {/* Main 2-column Sumsub-style workspace */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left: Interactive Zoom/Rotate Document Stage + Thumbnails */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-1">
                {docs.map((d) => (
                  <Button
                    key={d.id}
                    type="button"
                    size="sm"
                    variant={activeDoc === d.id ? "default" : "ghost"}
                    className="h-7 px-2 text-[11px] capitalize"
                    onClick={() => {
                      setActiveDoc(d.id);
                      setZoom(1);
                      setRotation(0);
                    }}
                  >
                    {d.id}
                  </Button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                {([1, 2, 3] as const).map((z) => (
                  <Button
                    key={z}
                    type="button"
                    size="sm"
                    variant={zoom === z ? "secondary" : "ghost"}
                    className="h-7 px-2 font-mono text-[11px]"
                    onClick={() => setZoom(z)}
                  >
                    <ZoomIn className="me-0.5 h-3 w-3" />
                    {z}x
                  </Button>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  title="Rotate 90 degrees"
                >
                  <RotateCw className="me-1 h-3 w-3" /> {rotation}°
                </Button>
              </div>
            </div>

            <div className="relative h-56 overflow-auto rounded-lg border bg-muted/20 flex items-center justify-center p-4">
              <img
                src={currentDoc.src}
                alt={currentDoc.title}
                className="max-h-44 rounded-md border shadow-xs transition-transform duration-200"
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transformOrigin: "center center",
                }}
              />
            </div>

            {/* Dynamic Biometric / Tamper / PEP / Sanctions Hit Breakdown */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
              <div className="rounded-md border p-2.5">
                <span className="block text-[11px] font-medium text-muted-foreground">Face match</span>
                <span
                  className={`font-mono text-sm font-bold tabular-nums ${
                    faceMatchScore >= 85 ? "text-emerald-600" : faceMatchScore >= 75 ? "text-amber-600" : "text-rose-600"
                  }`}
                >
                  {faceMatchScore}%
                </span>
              </div>
              <div className="rounded-md border p-2.5">
                <span className="block text-[11px] font-medium text-muted-foreground">Tamper check</span>
                <span className={`text-[11px] font-semibold ${record.riskLevel === "high" ? "text-rose-600" : "text-emerald-600"}`}>
                  {record.riskLevel === "high" ? "Alert" : "Pass"}
                </span>
                <p className="truncate text-[10px] text-muted-foreground" title={tamperRisk}>{tamperRisk}</p>
              </div>
              <div className="rounded-md border p-2.5">
                <span className="block text-[11px] font-medium text-muted-foreground">PEP screening</span>
                <span className={`text-[11px] font-semibold ${pepHit ? "text-amber-600" : "text-emerald-600"}`}>
                  {pepHit ? "Review required" : "Clear"}
                </span>
              </div>
              <div className="rounded-md border p-2.5">
                <span className="block text-[11px] font-medium text-muted-foreground">Sanctions / list</span>
                <span className={`text-[11px] font-semibold ${sanctionsHit ? "text-rose-600" : "text-emerald-600"}`}>
                  {sanctionsHit ? "Match found" : "Clear"}
                </span>
              </div>
            </div>
          </div>

          {/* Right: OCR vs Signup Profile Diff + Decision Audit History */}
          <div className="lg:col-span-5 space-y-3 text-xs">
            <div className="rounded-lg border p-3 space-y-2">
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-primary" />
                OCR Extracted Data vs Signup Profile Diff
              </p>
              <table className="w-full text-[11px]">
                <thead className="text-start text-muted-foreground border-b">
                  <tr>
                    <th className="pb-1">Field</th>
                    <th className="pb-1">OCR Scan</th>
                    <th className="pb-1">Signup</th>
                    <th className="pb-1 text-end">Match</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <td className="py-1.5 text-muted-foreground">Full Name</td>
                    <td className="py-1.5 font-medium">{record.traderName}</td>
                    <td className="py-1.5">{trader?.name ?? record.traderName}</td>
                    <td className="py-1.5 text-end text-emerald-600 font-semibold">Exact</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-muted-foreground">Country</td>
                    <td className="py-1.5 font-medium">{record.country}</td>
                    <td className="py-1.5">{signupCountry}</td>
                    <td className={`py-1.5 text-end font-semibold ${countryMismatch ? "text-rose-600" : "text-emerald-600"}`}>
                      {countryMismatch ? "Diff" : "Match"}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-muted-foreground">Doc #</td>
                    <td className="py-1.5 font-mono">{docNumber}</td>
                    <td className="py-1.5 text-muted-foreground">Verified</td>
                    <td className="py-1.5 text-end text-emerald-600 font-semibold">MRZ OK</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-muted-foreground">DOB / Exp</td>
                    <td className="py-1.5 font-mono">{ocrDob}</td>
                    <td className="py-1.5 font-mono text-muted-foreground">Exp {ocrExpiry}</td>
                    <td className="py-1.5 text-end text-emerald-600 font-semibold">Valid</td>
                  </tr>
                </tbody>
              </table>
              {bl.matched && (
                <div className="rounded border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-700 dark:text-rose-300">
                  <strong>Blacklist / Sanctions Match:</strong> {bl.reason}
                </div>
              )}
            </div>

            {/* Decision Audit History */}
            <div className="rounded-lg border p-3 space-y-2">
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-muted-foreground" />
                Decision Audit History
              </p>
              {currentDecision ? (
                <div className="rounded bg-muted/30 px-2.5 py-1.5 text-[11px]">
                  Latest verdict: <strong className="capitalize">{currentDecision.status}</strong> ·{" "}
                  {new Date(currentDecision.at).toLocaleString()}
                </div>
              ) : null}
              {auditHistory.length > 0 ? (
                <ul className="space-y-1.5 max-h-28 overflow-y-auto">
                  {auditHistory.map((ev) => (
                    <li key={ev.id} className="rounded border bg-muted/20 px-2 py-1 text-[11px]">
                      <div className="flex justify-between font-medium">
                        <span>{ev.action}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-[10px] text-muted-foreground">{ev.summary}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Submitted {new Date(record.submittedAt).toLocaleString()} — no session audit decisions recorded yet.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Inline Action Rationale Box */}
        {inlineAction && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 space-y-2 text-xs">
            <Label htmlFor={`viewer-reason-${record.id}`} className="font-semibold">
              {inlineAction === "override"
                ? "MLRO Compliance Override Reason (min 5 chars)"
                : inlineAction === "reject"
                  ? "Rejection Reason (required, shown to trader)"
                  : "Requested Documents / Instructions (required)"}
            </Label>
            <Textarea
              id={`viewer-reason-${record.id}`}
              value={inlineReason}
              onChange={(e) => setInlineReason(e.target.value)}
              rows={2}
              placeholder="Enter compliance rationale..."
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setInlineAction(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant={inlineAction === "reject" || inlineAction === "override" ? "destructive" : "default"}
                disabled={inlineReason.trim().length < 5}
                onClick={handleConfirmInlineAction}
              >
                Confirm {inlineAction === "override" ? "Override & Approve" : inlineAction === "reject" ? "Reject" : "Request Info"}
              </Button>
            </div>
          </div>
        )}

        {/* Inline Verdict Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <span className="text-[11px] text-muted-foreground">
            {canApprove
              ? "Decisions are saved and recorded in the audit log."
              : `Read-only view — ${formatPermissionRequirement("kyc.approve").toLowerCase()} to decide.`}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!canApprove}
              onClick={() => {
                setInlineAction("info");
                setInlineReason("");
              }}
            >
              <FileText className="me-1 h-3.5 w-3.5" /> Request Info
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="text-rose-600 border-rose-500/30 hover:bg-rose-500/10"
              disabled={!canApprove}
              onClick={() => {
                setInlineAction("reject");
                setInlineReason("");
              }}
            >
              <X className="me-1 h-3.5 w-3.5" /> Reject
            </Button>
            <Button
              size="sm"
              variant={bl.matched ? "destructive" : "default"}
              disabled={!canApprove}
              onClick={handleInlineApprove}
            >
              <CheckCircle2 className="me-1 h-3.5 w-3.5" />
              {bl.matched ? "Override & Approve" : "Approve KYC"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Per-record action cell — Approve (primary), Reject (destructive w/ AlertDialog),
 * and "Request Info" (opens a dialog with document-type checkboxes + freeform
 * instructions). Mirrors the PayoutReviewActions pattern from
 * `contextual-actions.tsx` (§22-23) and applies AlertDialog friction to the
 * destructive Reject (§24).
 */
function KycRecordActions({ record }: { record: KycRecord }) {
  const [requestInfoOpen, setRequestInfoOpen] = useState(false);
  const [selectedDocs, setSelectedDocs] = useState<Set<string>>(new Set());
  const [instructions, setInstructions] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [viewerOpen, setViewerOpen] = useState(false);

  const toggleDoc = (doc: string) => {
    setSelectedDocs((prev) => {
      const next = new Set(prev);
      if (next.has(doc)) next.delete(doc);
      else next.add(doc);
      return next;
    });
  };

  const resetRequestInfo = () => {
    setSelectedDocs(new Set());
    setInstructions("");
  };

  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const blacklistHit = kycBlacklistMatch(record);

  return (
    <div className="flex flex-wrap items-center gap-1">
      {blacklistHit.matched ? (
        <span className="text-[11px] font-semibold text-destructive" title={blacklistHit.reason}>
          Sanctions match ·
        </span>
      ) : null}
      {/* PRD §4.13 — "Review Documents" opens the document viewer modal
          before the reviewer Approves/Rejects. */}
      <Button
        size="sm"
        variant="outline"
        title="Review documents"
        onClick={() => setViewerOpen(true)}
      >
        <Eye className="h-3 w-3" /> Review
      </Button>
      <PermissionGuard
        permission="kyc.approve"
        fallback={<span className="text-xs text-muted-foreground">—</span>}
      >
        <Button
          size="sm"
          variant={blacklistHit.matched ? "destructive" : "default"}
          onClick={() => {
            const res = applyKycDecision(record.id, "approved");
            if (!res.ok) {
              setOverrideOpen(true);
              toast({
                title: "Sanctions / Blacklist Match",
                description: res.reason,
                variant: "destructive",
              });
              return;
            }
            toast({
              title: "Approved",
              description: `${record.traderName} KYC approved.`,
            });
          }}
        >
          {blacklistHit.matched ? "Override & Approve" : "Approve"}
        </Button>

        <AlertDialog open={overrideOpen} onOpenChange={setOverrideOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-rose-600">
                <ShieldAlert className="h-4 w-4" />
                Sanctions / Blacklist Match — Compliance Override Required
              </AlertDialogTitle>
              <AlertDialogDescription>
                {blacklistHit.reason ||
                  `${record.traderName} matched a firm blacklist or global sanctions entry.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor={`kyc-override-${record.id}`} className="text-xs text-muted-foreground">
                Compliance override reason (min 5 chars, logged to audit trail)
              </Label>
              <Textarea
                id={`kyc-override-${record.id}`}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. False positive confirmed by MLRO via secondary passport verification..."
                className="min-h-[72px]"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setOverrideReason("")}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={overrideReason.trim().length < 5}
                className="bg-rose-600 text-white hover:bg-rose-700"
                onClick={() => {
                  const res = applyKycDecision(record.id, "approved", {
                    complianceOverrideReason: overrideReason.trim(),
                  });
                  if (res.ok) {
                    toast({
                      title: "Approved with Compliance Override",
                      description: `${record.traderName} KYC approved under MLRO override.`,
                    });
                  }
                  setOverrideReason("");
                  setOverrideOpen(false);
                }}
              >
                Confirm Override & Approve
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Reject — AlertDialog friction (§24 Destructive Actions). PRD
            requires a captured reason (onReject(reason)); validated before
            the destructive confirm is enabled. Inside the kyc.approve
            PermissionGuard together with Approve/Request Info. */}
        <AlertDialog open={rejectOpen} onOpenChange={setRejectOpen}>
          <AlertDialogTrigger asChild>
            <Button
              size="sm"
              variant="ghost"
              className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/20"
            >
              <X className="h-3 w-3" /> Reject
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                Reject KYC submission?
              </AlertDialogTitle>
              <AlertDialogDescription>
                You are about to reject the {record.documentType.replace("-", " ")} submission
                from {record.traderName} ({record.country}).
              </AlertDialogDescription>
              <div className="rounded-md border border-rose-500/20 bg-rose-50 p-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-400">
                <span className="font-medium">Consequence:</span> The submission will move to
                Rejected status and the applicant will be notified. They may re-submit if
                eligible. This action is logged in the audit trail.
              </div>
            </AlertDialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor={`kyc-reject-${record.id}`} className="text-xs text-muted-foreground">
                Reason for rejection (required)
              </Label>
              <Textarea
                id={`kyc-reject-${record.id}`}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Proof of address is older than 3 months."
                className="min-h-[72px]"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={!rejectReason.trim()}
                onClick={() => {
                  applyKycDecision(record.id, "rejected", { reason: rejectReason.trim() });
                  toast({
                    title: "KYC rejected",
                    description: `${record.traderName}'s submission was rejected — ${rejectReason.trim()}`,
                    variant: "destructive",
                  });
                  setRejectReason("");
                }}
                className="bg-rose-600 text-white hover:bg-rose-700"
              >
                Reject
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Request Info — opens a dialog with doc-type checkboxes.
            Inside the kyc.approve PermissionGuard (kyc.read ≠ kyc.approve). */}
        <AlertDialog
          open={requestInfoOpen}
          onOpenChange={(open) => {
            setRequestInfoOpen(open);
            if (!open) resetRequestInfo();
          }}
        >
          <AlertDialogTrigger asChild>
            <Button size="sm" variant="outline">
              <FileText className="h-3 w-3" /> Request Info
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent className="sm:max-w-md">
            <AlertDialogHeader>
              <AlertDialogTitle>Request additional documents</AlertDialogTitle>
              <AlertDialogDescription>
                Select the document types you need {record.traderName} to provide. They will
                receive an email notification with your request.
              </AlertDialogDescription>
            </AlertDialogHeader>

            <div className="space-y-2 py-1">
              {REQUESTABLE_DOCS.map((doc) => {
                const id = `doc-${record.id}-${doc.id}`;
                const checked = selectedDocs.has(doc.id);
                return (
                  <div
                    key={doc.id}
                    className="flex items-start gap-2 rounded-lg border p-2 hover:bg-muted/50"
                  >
                    <Checkbox
                      id={id}
                      checked={checked}
                      onCheckedChange={() => toggleDoc(doc.id)}
                      className="mt-0.5"
                    />
                    <div className="flex-1">
                      <Label htmlFor={id} className="text-xs font-medium cursor-pointer">
                        {doc.label}
                      </Label>
                      <div className="text-[10px] text-muted-foreground">{doc.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`instr-${record.id}`} className="text-xs text-muted-foreground">
                Additional instructions (optional)
              </Label>
              <Textarea
                id={`instr-${record.id}`}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="e.g. Please upload a utility bill from the last 3 months..."
                className="min-h-[72px]"
              />
            </div>

            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={selectedDocs.size === 0 && !instructions.trim()}
                onClick={() => {
                  const docList = Array.from(selectedDocs).join(", ");
                  applyKycDecision(record.id, "info-requested", {
                    reason: docList ? `Needs: ${docList}` : instructions.trim(),
                  });
                  toast({
                    title: "Request sent to applicant",
                    description: `${record.traderName} has been asked to provide: ${
                      docList || "as described in instructions"
                    }.`,
                  });
                  resetRequestInfo();
                  setRequestInfoOpen(false);
                }}
              >
                <Send className="h-3 w-3" /> Send Request
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PermissionGuard>

      <KycDocumentViewer record={record} open={viewerOpen} onOpenChange={setViewerOpen} />
    </div>
  );
}

export function KycReviewsPage() {
  const { runtime, tenant, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  useKycVersion(); // rows react to decisions
  useLifecycleLog(); // live cross-app KYC submissions update queue immediately
  const records = getTenantKyc(tid).map((r) => ({ ...r, status: effectiveKycStatus(r) }));

  const [statusFilter, setStatusFilter] = useState<
    "all" | "action-needed" | "info-requested" | "approved" | "rejected"
  >("all");
  const [riskFilter, setRiskFilter] = useState<"all" | KycRecord["riskLevel"]>("all");

  const counts = {
    actionNeeded: records.filter((r) => r.status === "pending" || r.status === "review").length,
    infoRequested: records.filter((r) => r.status === "info-requested").length,
    approved: records.filter((r) => r.status === "approved").length,
    rejected: records.filter((r) => r.status === "rejected").length,
  };

  const filteredRecords = records.filter((r) => {
    if (statusFilter === "action-needed" && r.status !== "pending" && r.status !== "review") {
      return false;
    }
    if (
      statusFilter !== "all" &&
      statusFilter !== "action-needed" &&
      r.status !== statusFilter
    ) {
      return false;
    }
    if (riskFilter !== "all" && r.riskLevel !== riskFilter) {
      return false;
    }
    return true;
  });

  // SF-13: bulk decision path — selection via the DataTable API, actions
  // gated behind the same kyc.approve permission as the per-row buttons.
  const canApprove = getKycRoleCapabilities(user).canApproveKyc;
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkRejectOpen, setBulkRejectOpen] = useState(false);
  const [bulkRejectReason, setBulkRejectReason] = useState("");
  const [inspectDecidedRecord, setInspectDecidedRecord] = useState<KycRecord | null>(null);
  const actionable = filteredRecords.filter(
    (r) => selected.includes(r.id) && (r.status === "pending" || r.status === "review"),
  );

  const runBulkApprove = () => {
    let approvedCount = 0;
    const blocked: string[] = [];
    for (const r of actionable) {
      const res = applyKycDecision(r.id, "approved");
      if (res.ok) {
        approvedCount += 1;
      } else {
        blocked.push(`${r.traderName}: ${res.reason}`);
      }
    }
    if (blocked.length > 0 && approvedCount === 0) {
      toast({
        title: `Bulk approve blocked (${blocked.length})`,
        description: blocked.slice(0, 3).join("; "),
        variant: "destructive",
      });
    } else if (blocked.length > 0) {
      toast({
        title: `${approvedCount} approved · ${blocked.length} blocked by Sanctions/Blacklist`,
        description: `Blocked submissions require individual MLRO override: ${blocked.slice(0, 2).join("; ")}`,
        variant: "destructive",
      });
    } else {
      toast({
        title: `${approvedCount} submission(s) approved`,
        description: "Applicants notified. Bulk decision recorded in the audit log.",
      });
    }
    setSelected([]);
  };

  const runBulkReject = () => {
    if (!bulkRejectReason.trim()) return;
    actionable.forEach((r) =>
      applyKycDecision(r.id, "rejected", { reason: bulkRejectReason.trim() }),
    );
    toast({
      title: `${actionable.length} submission(s) rejected`,
      description: "Applicants notified and may re-submit.",
    });
    setBulkRejectOpen(false);
    setBulkRejectReason("");
    setSelected([]);
  };

  const columns: Column<KycRecord>[] = [
    { key: "account", header: term("trader"), cell: (r) => <span className="font-medium">{r.accountName}</span>, sortValue: (r) => r.accountName ?? "" },
    {
      key: "documentType",
      header: "Document",
      cell: (r) => <span className="capitalize">{r.documentType.replace("-", " ")}</span>,
      sortValue: (r) => r.documentType,
    },
    { key: "country", header: "Country", cell: (r) => r.country, sortValue: (r) => r.country },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge tone={kycStatusTone(r.status)}>{r.status}</StatusBadge>,
      sortValue: (r) => r.status,
    },
    {
      key: "riskLevel",
      header: "Risk",
      cell: (r) => (
        <span
          className={
            r.riskLevel === "high"
              ? "text-xs font-semibold capitalize text-rose-600 dark:text-rose-400"
              : r.riskLevel === "medium"
                ? "text-xs font-medium capitalize text-amber-600 dark:text-amber-400"
                : "text-xs font-medium capitalize text-emerald-600 dark:text-emerald-400"
          }
        >
          {r.riskLevel}
        </span>
      ),
      sortValue: (r) => r.riskLevel,
    },
    {
      key: "submittedAt",
      header: "Submitted",
      cell: (r) => <span className="text-xs text-muted-foreground">{new Date(r.submittedAt).toLocaleDateString()}</span>,
      sortValue: (r) => r.submittedAt,
    },
    {
      key: "reviewedAt",
      header: "Reviewed",
      cell: (r) => (
        <span className="text-xs text-muted-foreground">
          {r.reviewedAt ? new Date(r.reviewedAt).toLocaleDateString() : "—"}
        </span>
      ),
      sortValue: (r) => r.reviewedAt ?? "",
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) =>
        r.status === "pending" || r.status === "review" ? (
          <KycRecordActions record={r} />
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => setInspectDecidedRecord(r)}
          >
            <Eye className="me-1 h-3 w-3" /> View Docs &amp; Audit
          </Button>
        ),
    },
  ];

  return (
    <Page>
      <PageHeader title={`${term("trader")} KYC Reviews`} description={`Identity verification queue and history for ${plural(term("trader")).toLowerCase()} at ${tenant.branding.name}.`} icon={FileSearch} />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === "action-needed" ? "all" : "action-needed"))}
            className={`block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              statusFilter === "action-needed" ? "ring-2 ring-amber-500/40" : ""
            }`}
          >
            <MetricCard label="Action Needed" value={counts.actionNeeded} icon={Clock} tone={counts.actionNeeded > 0 ? "warning" : "positive"} />
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === "info-requested" ? "all" : "info-requested"))}
            className={`block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              statusFilter === "info-requested" ? "ring-2 ring-sky-500/40" : ""
            }`}
          >
            <MetricCard label="Info Requested" value={counts.infoRequested} icon={FileText} />
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === "approved" ? "all" : "approved"))}
            className={`block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              statusFilter === "approved" ? "ring-2 ring-emerald-500/40" : ""
            }`}
          >
            <MetricCard label="Approved" value={counts.approved} icon={CheckCircle2} tone="positive" />
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === "rejected" ? "all" : "rejected"))}
            className={`block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              statusFilter === "rejected" ? "ring-2 ring-rose-500/40" : ""
            }`}
          >
            <MetricCard label="Rejected" value={counts.rejected} icon={XCircle} tone="negative" />
          </button>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium tabular-nums">
              Submissions ({filteredRecords.length} of {records.length})
            </p>
            {!canApprove ? (
              <span className="text-xs text-muted-foreground">
                Read-only view — {formatPermissionRequirement("kyc.approve").toLowerCase()} to approve or reject submissions.
              </span>
            ) : null}
          </div>
          {/* Mobile 44px touch-friendly KYC approval cards */}
          <div className="space-y-3 md:hidden">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Mobile KYC status filter">
              {([
                { id: "all", label: `All (${records.length})` },
                { id: "action-needed", label: `Action (${counts.actionNeeded})` },
                { id: "approved", label: `Approved (${counts.approved})` },
                { id: "rejected", label: `Rejected (${counts.rejected})` },
              ] as const).map((item) => (
                <Button
                  key={item.id}
                  size="sm"
                  variant={statusFilter === item.id ? "default" : "outline"}
                  className="min-h-[44px] px-3 text-xs tabular-nums"
                  onClick={() => setStatusFilter(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            {filteredRecords.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                No matching KYC records.
              </div>
            ) : (
              filteredRecords.map((r) => {
                const isPending = r.status === "pending" || r.status === "review";
                return (
                  <div key={r.id} className="rounded-xl border border-border bg-background p-3.5 shadow-xs space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{r.accountName}</p>
                        <p className="text-xs text-muted-foreground capitalize">
                          {r.documentType.replace("-", " ")} · {r.country}
                        </p>
                      </div>
                      <StatusBadge tone={kycStatusTone(r.status)}>{r.status}</StatusBadge>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="capitalize">
                        Risk:{" "}
                        <strong
                          className={
                            r.riskLevel === "high"
                              ? "text-rose-600 dark:text-rose-400"
                              : r.riskLevel === "medium"
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-emerald-600 dark:text-emerald-400"
                          }
                        >
                          {r.riskLevel}
                        </strong>
                      </span>
                      <span className="tabular-nums">{new Date(r.submittedAt).toLocaleDateString()}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {isPending && canApprove ? (
                        <>
                          <Button
                            size="sm"
                            className="min-h-[44px] flex-1 gap-1.5 text-xs"
                            onClick={() => {
                              const res = applyKycDecision(r.id, "approved");
                              toast({
                                title: res.ok ? `Approved ${r.accountName}` : "Approval blocked",
                                description: res.ok
                                  ? "Applicant notified and audit logged."
                                  : res.reason,
                                variant: res.ok ? "default" : "destructive",
                              });
                            }}
                          >
                            <CheckCircle2 className="h-4 w-4" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="min-h-[44px] flex-1 gap-1.5 text-xs"
                            onClick={() => {
                              applyKycDecision(r.id, "rejected", {
                                reason: "Rejected via mobile compliance review",
                              });
                              toast({
                                title: `Rejected ${r.accountName}`,
                                description: "Applicant notified and may re-submit.",
                              });
                            }}
                          >
                            <XCircle className="h-4 w-4" /> Reject
                          </Button>
                        </>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-[44px] flex-1 gap-1.5 text-xs"
                        onClick={() => setInspectDecidedRecord(r)}
                      >
                        <Eye className="h-4 w-4" /> View Docs
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block">
            <DataTable
              columns={columns}
              data={filteredRecords}
              rowKey={(r) => r.id}
              searchableText={(r) => `${r.traderName} ${r.documentType} ${r.country} ${r.status} ${r.riskLevel}`}
              searchPlaceholder="Search KYC records…"
              emptyTitle="No matching KYC records"
              emptyDescription="Adjust the status or risk filter, or wait for new trader submissions."
              selectable={canApprove}
              selectedIds={selected}
              onSelectionChange={setSelected}
              toolbar={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter KYC by status">
                    {([
                      { id: "all", label: `All (${records.length})` },
                      { id: "action-needed", label: `Action Needed (${counts.actionNeeded})` },
                      { id: "info-requested", label: `Info Requested (${counts.infoRequested})` },
                      { id: "approved", label: `Approved (${counts.approved})` },
                      { id: "rejected", label: `Rejected (${counts.rejected})` },
                    ] as const).map((item) => (
                      <Button
                        key={item.id}
                        size="sm"
                        variant={statusFilter === item.id ? "default" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setStatusFilter(item.id)}
                      >
                        {item.label}
                      </Button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1 border-s ps-2" role="group" aria-label="Filter KYC by risk">
                    {(["all", "high", "medium", "low"] as const).map((lvl) => (
                      <Button
                        key={lvl}
                        size="sm"
                        variant={riskFilter === lvl ? "secondary" : "ghost"}
                        className="h-7 px-2 text-xs capitalize"
                        onClick={() => setRiskFilter(lvl)}
                      >
                        {lvl === "all" ? "Any risk" : lvl}
                      </Button>
                    ))}
                  </div>
                </div>
              }
              bulkToolbar={
                canApprove && actionable.length > 0 ? (
                  <>
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={runBulkApprove}>
                      <CheckCircle2 className="me-1 h-3 w-3" /> Approve selected ({actionable.length})
                    </Button>
                    <Button size="sm" variant="destructive" className="h-7 text-[11px]" onClick={() => setBulkRejectOpen(true)}>
                      <XCircle className="me-1 h-3 w-3" /> Reject selected
                    </Button>
                  </>
                ) : null
              }
            />
          </div>
        </div>
      </PageContent>

      {/* SF-13 bulk reject — reason required, same §24 friction as single reject */}
      <AlertDialog open={bulkRejectOpen} onOpenChange={setBulkRejectOpen}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Reject {actionable.length} KYC submission(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              A reason is required. Rejected status is applied to every selected submission
              and the applicants will be notified. They may re-submit.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={bulkRejectReason}
            onChange={(e) => setBulkRejectReason(e.target.value)}
            placeholder="Reason (required)"
            className="min-h-[72px]"
          />
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setBulkRejectReason("")}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={!bulkRejectReason.trim()} onClick={runBulkReject}>
              Reject {actionable.length} submission(s)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {inspectDecidedRecord && (
        <KycDocumentViewer
          record={inspectDecidedRecord}
          open={!!inspectDecidedRecord}
          onOpenChange={(o) => {
            if (!o) setInspectDecidedRecord(null);
          }}
        />
      )}
    </Page>
  );
}

export function KycRiskPage() {
  const { runtime, tenant, user } = usePlatform();
  const term = makeTermResolver(tenant);
  const tid = runtime.tenant?.id ?? "platform";
  const actor = user?.name ?? "Compliance Operator";
  const canEditCompliance = getKycRoleCapabilities(user).canManageComplianceLists;
  const editGuardTitle = canEditCompliance ? undefined : formatPermissionRequirement("kyc.approve");
  useKycVersion();
  useKycBlacklistVersion();
  const records = getTenantKyc(tid).map((r) => ({ ...r, status: effectiveKycStatus(r) }));
  const blacklist = getKycBlacklistState();

  const [blType, setBlType] = useState<BlacklistEntryType>("email");
  const [blValue, setBlValue] = useState("");
  const [blReason, setBlReason] = useState("");
  const [newCountry, setNewCountry] = useState("");

  const handleAddBlacklist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCompliance) return;
    const res = addBlacklistEntry({ type: blType, value: blValue, reason: blReason, actor });
    if (!res.ok) {
      toast({ title: "Cannot add blacklist entry", description: res.error, variant: "destructive" });
      return;
    }
    recordAudit({
      action: "Added KYC blacklist entry",
      entity: "kyc-blacklist",
      entityId: res.entry.id,
      summary: `Blacklisted ${res.entry.type} "${res.entry.value}": ${res.entry.reason}`,
      severity: "warning",
      module: "kyc",
    });
    setBlValue("");
    setBlReason("");
    toast({ title: "Identity added to blacklist", description: `${res.entry.value} will be blocked across signup & KYC.` });
  };

  const handleAddCountry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCompliance) return;
    const res = addBlockedCountry(newCountry);
    if (!res.ok) {
      toast({ title: "Cannot block country", description: res.error, variant: "destructive" });
      return;
    }
    recordAudit({
      action: "Blocked jurisdiction",
      entity: "kyc-country-block",
      summary: `Added ${newCountry.trim()} to tenant restricted countries list.`,
      severity: "warning",
      module: "kyc",
    });
    setNewCountry("");
    toast({ title: "Jurisdiction blocked", description: "Country blocking rule synced to trader signup & KYC gate." });
  };

  const riskData = (["low", "medium", "high"] as const).map((level) => ({
    label: level,
    value: records.filter((r) => r.riskLevel === level).length,
    color: RISK_COLOR[level],
  }));

  const highRisk = records.filter((r) => r.riskLevel === "high");

  const highRiskColumns: Column<KycRecord>[] = [
    { key: "account", header: term("trader"), cell: (r) => <span className="font-medium">{r.accountName}</span>, sortValue: (r) => r.accountName ?? "" },
    {
      key: "documentType",
      header: "Document",
      cell: (r) => <span className="capitalize">{r.documentType.replace("-", " ")}</span>,
      sortValue: (r) => r.documentType,
    },
    { key: "country", header: "Country", cell: (r) => r.country, sortValue: (r) => r.country },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge tone={kycStatusTone(r.status)}>{r.status}</StatusBadge>,
      sortValue: (r) => r.status,
    },
    {
      key: "riskLevel",
      header: "Risk",
      cell: (r) => (
        <span className="text-xs font-semibold capitalize" style={{ color: RISK_COLOR[r.riskLevel] }}>
          {r.riskLevel}
        </span>
      ),
      sortValue: (r) => r.riskLevel,
    },
    {
      key: "submittedAt",
      header: "Submitted",
      cell: (r) => <span className="text-xs tabular-nums text-muted-foreground">{new Date(r.submittedAt).toLocaleDateString()}</span>,
      sortValue: (r) => r.submittedAt,
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Risk & Blacklist"
        description={`AML risk distribution, high-risk ${plural(term("trader")).toLowerCase()} records, identity blacklist, and blocked jurisdictions for ${tenant.branding.name}.`}
        icon={AlertTriangle}
      />
      <PageContent>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-2 text-sm font-medium">Risk Distribution</p>
            <DonutSeries data={riskData} />
          </div>
          <div className="rounded-lg border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-medium">High-Risk Records</p>
              <span className="text-xs font-medium tabular-nums text-rose-700 dark:text-rose-400">
                {highRisk.length} flagged
              </span>
            </div>
            <DataTable
              columns={highRiskColumns}
              data={highRisk}
              rowKey={(r) => r.id}
              searchableText={(r) => `${r.traderName} ${r.documentType} ${r.country} ${r.status}`}
              searchPlaceholder={`Search high-risk ${plural(term("trader")).toLowerCase()}…`}
              pageSize={5}
              emptyTitle="No high-risk records"
              emptyDescription={`All KYC records are low or medium risk for ${tenant.branding.name}.`}
            />
          </div>
        </div>

        {/* KYC Identity Blacklist & Blocked Countries */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-lg border bg-card p-4 space-y-4 lg:col-span-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">KYC &amp; Fraud Identity Blacklist ({blacklist.entries.length})</p>
                <p className="text-xs text-muted-foreground">
                  Blocks matching emails, ID document hashes, IPs, and device fingerprints across signup, checkout, and payouts.
                </p>
              </div>
              <ShieldAlert className="h-4 w-4 text-rose-600" />
            </div>

            <form onSubmit={handleAddBlacklist} className="grid gap-2 sm:grid-cols-12">
              <select
                aria-label="Blacklist identifier type"
                value={blType}
                onChange={(e) => setBlType(e.target.value as BlacklistEntryType)}
                className="h-9 rounded-md border border-input bg-background px-2 text-xs sm:col-span-3"
              >
                <option value="email">Email Address</option>
                <option value="document_hash">ID Doc Hash</option>
                <option value="ip_address">IP Address</option>
                <option value="device_fingerprint">Device Fingerprint</option>
              </select>
              <Input
                placeholder="Identifier value..."
                value={blValue}
                onChange={(e) => setBlValue(e.target.value)}
                className="h-9 text-xs sm:col-span-3"
                required
              />
              <Input
                placeholder="Mandatory compliance reason..."
                value={blReason}
                onChange={(e) => setBlReason(e.target.value)}
                className="h-9 text-xs sm:col-span-4"
                required
              />
              <Button
                type="submit"
                size="sm"
                variant="destructive"
                className="h-9 sm:col-span-2"
                disabled={!canEditCompliance}
                title={editGuardTitle}
              >
                Blacklist
              </Button>
            </form>

            <div className="divide-y rounded-md border">
              {blacklist.entries.map((entry) => (
                <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] capitalize text-muted-foreground">
                        {entry.type.replace("_", " ")}
                      </span>
                      <span aria-hidden="true" className="text-muted-foreground">·</span>
                      <span className="font-mono font-semibold text-foreground">{entry.value}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {entry.reason} · Added by {entry.addedBy} ({entry.addedAt.slice(0, 10)})
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={!canEditCompliance}
                    title={editGuardTitle}
                    className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      if (!canEditCompliance) return;
                      removeBlacklistEntry(entry.id);
                      recordAudit({
                        action: "Removed KYC blacklist entry",
                        entity: "kyc-blacklist",
                        entityId: entry.id,
                        summary: `Removed ${entry.type} "${entry.value}" from blacklist.`,
                        severity: "info",
                        module: "kyc",
                      });
                      toast({ title: "Removed from blacklist", description: entry.value });
                    }}
                  >
                    <X className="me-1 h-3 w-3" /> Remove
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border bg-card p-4 space-y-3">
            <div>
              <p className="text-sm font-semibold">Blocked Jurisdictions ({blacklist.blockedCountries.length})</p>
              <p className="text-xs text-muted-foreground">
                OFAC / compliance country blocks enforced on trader registration &amp; KYC.
              </p>
            </div>
            <form onSubmit={handleAddCountry} className="flex gap-1.5">
              <Input
                placeholder="Add country..."
                value={newCountry}
                onChange={(e) => setNewCountry(e.target.value)}
                disabled={!canEditCompliance}
                className="h-8 text-xs"
              />
              <Button
                type="submit"
                size="sm"
                variant="outline"
                className="h-8 shrink-0"
                disabled={!canEditCompliance}
                title={editGuardTitle}
              >
                Block
              </Button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {blacklist.blockedCountries.map((country) => (
                <Badge key={country} variant="secondary" className="gap-1 text-xs">
                  <span>{country}</span>
                  <button
                    type="button"
                    disabled={!canEditCompliance}
                    title={editGuardTitle}
                    aria-label={`Unblock ${country}`}
                    onClick={() => {
                      if (!canEditCompliance) return;
                      removeBlockedCountry(country);
                      recordAudit({
                        action: "Unblocked jurisdiction",
                        entity: "kyc-country-block",
                        entityId: country,
                        summary: `${actor} removed ${country} from restricted jurisdictions list.`,
                        severity: "warning",
                        module: "kyc",
                      });
                      toast({ title: `Unblocked ${country}`, description: "Logged to compliance audit trail." });
                    }}
                    className="ms-0.5 text-muted-foreground hover:text-destructive disabled:opacity-40"
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          </div>
        </div>
      </PageContent>
    </Page>
  );
}
