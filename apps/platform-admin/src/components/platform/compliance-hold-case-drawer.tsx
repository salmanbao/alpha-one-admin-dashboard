"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  Gavel,
  PlayCircle,
  Send,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
} from "@/components/platform/drawer-parts";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency, StatusBadge } from "@/components/platform/status";
import {
  holdPayout,
  releaseComplianceHoldWithEvidence,
  requestComplianceDocument,
  simulateComplianceEvidenceUpload,
  usePayouts,
  type ComplianceDocType,
  type ComplianceEvidenceItem,
  type PlatformPayout,
} from "@/lib/platform/payout-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const DOC_TYPE_OPTIONS: Array<{
  value: ComplianceDocType;
  label: string;
  defaultMessage: string;
  sampleFile: string;
  sampleSummary: string;
}> = [
  {
    value: "bank-proof",
    label: "Bank Proof / IBAN Statement",
    defaultMessage:
      "Please upload a bank statement or IBAN ownership letter (≤90 days) showing full beneficiary name matching KYC.",
    sampleFile: "bank-ownership-statement-2026.pdf",
    sampleSummary:
      "IBAN ending ••••4821 matches registered trader identity; statement issued 14 days ago.",
  },
  {
    value: "source-of-funds",
    label: "Source of Funds Declaration",
    defaultMessage:
      "Provide signed Source of Funds declaration and recent pay slip or brokerage statement for AML velocity review.",
    sampleFile: "source-of-funds-declaration-signed.pdf",
    sampleSummary:
      "Signed SOF declaration verified alongside brokerage equity statement; AML score clear.",
  },
  {
    value: "kyc-reverification",
    label: "KYC Re-Verification (ID + Liveness)",
    defaultMessage:
      "Complete enhanced KYC re-verification with updated proof of address and government photo ID.",
    sampleFile: "kyc-enhanced-reverification-pack.pdf",
    sampleSummary:
      "Passport biometric match 99.4%, liveness passed, residential utility bill confirmed.",
  },
  {
    value: "trading-audit",
    label: "Trading Execution & Fill Audit",
    defaultMessage:
      "Tenant risk desk to attach MT5/cTrader execution audit confirming no latency-arbitrage or copy-farm violation.",
    sampleFile: "mt5-fill-audit-clearance-report.pdf",
    sampleSummary:
      "Reviewed 68 funded trades; average hold duration 47m, zero news-tick scalping anomalies.",
  },
];

interface ComplianceHoldCaseDrawerProps {
  payoutId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actorName: string;
  onReleased?: (payout: PlatformPayout) => void;
  readOnly?: boolean;
}

export function ComplianceHoldCaseDrawer({
  payoutId,
  open,
  onOpenChange,
  actorName,
  onReleased,
  readOnly = false,
}: ComplianceHoldCaseDrawerProps) {
  const payouts = usePayouts();
  const payout = payoutId ? payouts.find((p) => p.id === payoutId) ?? null : null;

  const [docType, setDocType] = useState<ComplianceDocType>("bank-proof");
  const [reqMessage, setReqMessage] = useState(DOC_TYPE_OPTIONS[0].defaultMessage);
  const [uploadFilename, setUploadFilename] = useState(DOC_TYPE_OPTIONS[0].sampleFile);
  const [uploadSummary, setUploadSummary] = useState(DOC_TYPE_OPTIONS[0].sampleSummary);
  const [previewDoc, setPreviewDoc] = useState<ComplianceEvidenceItem | null>(null);
  const [previewedIds, setPreviewedIds] = useState<Set<string>>(() => new Set());
  const [releaseNote, setReleaseNote] = useState("");
  const [holdNote, setHoldNote] = useState("Compliance KYC/AML verification required");

  // Reset case-local state whenever the active payout changes to prevent cross-case leaks.
  useEffect(() => {
    setDocType("bank-proof");
    setReqMessage(DOC_TYPE_OPTIONS[0].defaultMessage);
    setUploadFilename(DOC_TYPE_OPTIONS[0].sampleFile);
    setUploadSummary(DOC_TYPE_OPTIONS[0].sampleSummary);
    setPreviewDoc(null);
    setPreviewedIds(new Set());
    setReleaseNote("");
    setHoldNote("Compliance KYC/AML verification required");
  }, [payoutId]);

  const handleDocTypeChange = (next: ComplianceDocType) => {
    setDocType(next);
    const meta = DOC_TYPE_OPTIONS.find((d) => d.value === next);
    if (meta) {
      setReqMessage(meta.defaultMessage);
      setUploadFilename(meta.sampleFile);
      setUploadSummary(meta.sampleSummary);
    }
  };

  if (!payout) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent size="xl">
          <SheetHeader>
            <SheetTitle>Compliance Case Resolution</SheetTitle>
            <SheetDescription>Select a payout case to review compliance evidence.</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex items-center justify-center py-12 text-center text-xs text-muted-foreground">
            No payout case is currently selected.
          </SheetBody>
          <SheetFooter>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    );
  }

  const docRequests = payout.docRequests ?? [];
  const attachments = payout.evidenceAttachments ?? [];
  const timeline = payout.resolutionTimeline ?? [];
  const hasHold =
    payout.status === "on-hold" ||
    timeline.some((e) => e.stage === "hold-placed") ||
    Boolean(payout.holdReason);
  const hasDocRequested =
    docRequests.length > 0 || timeline.some((e) => e.stage === "doc-requested");
  const hasProofUploaded =
    attachments.length > 0 || timeline.some((e) => e.stage === "proof-uploaded");
  const hasProofPreviewed =
    hasProofUploaded && (previewedIds.size > 0 || previewDoc !== null);
  const isReleased =
    payout.status !== "on-hold" && timeline.some((e) => e.stage === "released");

  const stages = [
    {
      id: "hold-placed",
      label: "Hold Placed",
      done: hasHold,
      active: hasHold && !hasDocRequested && !isReleased,
    },
    {
      id: "doc-requested",
      label: "Doc Requested",
      done: hasDocRequested,
      active: hasDocRequested && !hasProofUploaded && !isReleased,
    },
    {
      id: "proof-uploaded",
      label: "Proof Uploaded & Previewed",
      done: hasProofUploaded && (hasProofPreviewed || isReleased),
      active: hasProofUploaded && !hasProofPreviewed && !isReleased,
    },
    {
      id: "released",
      label: "Released to Payout Queue",
      done: isReleased,
      active: payout.status === "on-hold" && hasProofPreviewed,
    },
  ];

  const handleRequestDoc = () => {
    const res = requestComplianceDocument(payout.id, actorName, docType, reqMessage);
    if (res.ok) {
      toast({
        title: "Document request sent",
        description: `Requested ${DOC_TYPE_OPTIONS.find((d) => d.value === docType)?.label} for ${payout.reference}.`,
      });
    } else {
      toast({
        title: "Cannot send request",
        description: res.error ?? "Check request details.",
        variant: "destructive",
      });
    }
  };

  const handleSimulateUpload = () => {
    const res = simulateComplianceEvidenceUpload(
      payout.id,
      `${payout.traderName} (Trader Upload)`,
      docType,
      uploadFilename,
      uploadSummary,
    );
    if (res.ok && res.payout) {
      const latest = res.payout.evidenceAttachments?.[res.payout.evidenceAttachments.length - 1];
      if (latest) {
        setPreviewDoc(latest);
        setPreviewedIds((prev) => new Set([...prev, latest.id]));
      }
      toast({
        title: "Compliance proof received",
        description: `Uploaded ${uploadFilename} for ${payout.reference}. Inline preview ready.`,
      });
    } else {
      toast({
        title: "Upload failed",
        description: res.error ?? "Provide a valid filename.",
        variant: "destructive",
      });
    }
  };

  const handlePlaceHold = () => {
    const res = holdPayout(payout.id, actorName, holdNote);
    if (res.ok) {
      toast({
        title: `Compliance hold placed — ${payout.reference}`,
        description: "Payout moved to on-hold and timeline initialized.",
      });
    } else {
      toast({
        title: "Hold blocked",
        description: res.error ?? "Cannot place hold from current payout status.",
        variant: "destructive",
      });
    }
  };

  const handleRelease = () => {
    const res = releaseComplianceHoldWithEvidence(
      payout.id,
      actorName,
      releaseNote || "Compliance evidence reviewed and verified; released to payout queue.",
    );
    if (res.ok && res.payout) {
      toast({
        title: `Released ${payout.reference} to Payout Queue`,
        description: `${formatCurrency(payout.amount, payout.currency)} returned to ${res.payout.status} queue with full compliance audit trail.`,
      });
      setReleaseNote("");
      onReleased?.(res.payout);
    } else {
      toast({
        title: "Release blocked",
        description: res.error ?? "Payout is not currently on hold.",
        variant: "destructive",
      });
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="xl">
        <SheetHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Gavel className="h-4 w-4 text-primary" />
            <SheetTitle className="text-base">
              Compliance Hold Case — {payout.reference}
            </SheetTitle>
            <StatusBadge
              tone={
                payout.status === "on-hold"
                  ? "warning"
                  : payout.status === "paid"
                    ? "success"
                    : "info"
              }
            >
              {payout.status}
            </StatusBadge>
            <DrawerCopyButton
              value={payout.reference}
              label="Copy Ref"
              toastTitle="Payout reference copied"
              variant="ghost"
              className="h-6 px-1.5 text-[10px]"
            />
          </div>
          <SheetDescription>
            {payout.tenantName ?? payout.tenantId} · {payout.traderName} ·{" "}
            <span className="font-mono font-semibold text-foreground">
              {formatCurrency(payout.amount, payout.currency)}
            </span>{" "}
            via {payout.method}
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-5">
          {readOnly ? (
            <DrawerReadOnlyNotice message="Read-only mode active — document requests, evidence uploads, holds, and releases are disabled. You can still inspect and preview attached evidence." />
          ) : null}
          {/* 4-Stage Visual Case Resolution Timeline */}
          <div className="rounded-lg border bg-muted/20 p-3.5 space-y-3">
            <p className="text-xs font-medium text-muted-foreground">
              4-Stage Case Resolution Timeline
            </p>
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {stages.map((st, idx) => (
                <li
                  key={st.id}
                  className={cn(
                    "rounded-md border p-2 text-xs transition-colors",
                    st.done
                      ? "border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20"
                      : st.active
                        ? "border-amber-500/50 bg-amber-50/60 dark:bg-amber-950/20"
                        : "bg-card opacity-75",
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold",
                        st.done
                          ? "bg-emerald-600 text-white"
                          : st.active
                            ? "bg-amber-500 text-slate-950"
                            : "bg-muted text-muted-foreground",
                      )}
                    >
                      {st.done ? "✓" : idx + 1}
                    </span>
                    <span className="font-medium leading-tight">{st.label}</span>
                  </div>
                </li>
              ))}
            </ol>

            {payout.holdReason ? (
              <div className="rounded border border-amber-500/30 bg-amber-50/40 px-2.5 py-2 text-xs dark:bg-amber-950/20">
                <span className="font-semibold text-amber-800 dark:text-amber-300">
                  Active hold reason:{" "}
                </span>
                <span className="text-foreground">{payout.holdReason}</span>
              </div>
            ) : null}
          </div>

          {/* If not currently on hold, allow placing hold first */}
          {payout.status !== "on-hold" && !isReleased ? (
            <div className="rounded-lg border p-3.5 space-y-2.5">
              <p className="text-xs font-semibold">Place Compliance Hold on {payout.reference}</p>
              <Input
                value={holdNote}
                onChange={(e) => setHoldNote(e.target.value)}
                placeholder="Reason for compliance hold..."
                className="text-xs"
                disabled={readOnly}
              />
              <Button size="sm" variant="outline" onClick={handlePlaceHold} disabled={readOnly}>
                <Gavel className="me-1.5 h-3.5 w-3.5" /> Place on Compliance Hold
              </Button>
            </div>
          ) : null}

          {/* Step 2: Send Document Request */}
          <div className="rounded-lg border p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <Send className="h-3.5 w-3.5 text-primary" />
                Request Compliance Document
              </p>
              <Badge variant="outline" className="text-[10px]">
                {docRequests.length} sent
              </Badge>
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Document Category</Label>
              <Select
                value={docType}
                onValueChange={(v) => handleDocTypeChange(v as ComplianceDocType)}
                disabled={readOnly}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_TYPE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Request Instructions to Trader / Tenant</Label>
              <Textarea
                rows={2}
                value={reqMessage}
                onChange={(e) => setReqMessage(e.target.value)}
                className="text-xs"
                disabled={readOnly}
              />
            </div>

            <Button size="sm" variant="outline" onClick={handleRequestDoc} disabled={readOnly}>
              <Send className="me-1.5 h-3.5 w-3.5" /> Send Document Request
            </Button>

            {docRequests.length > 0 ? (
              <div className="space-y-1.5 pt-1">
                {docRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-start justify-between gap-2 rounded bg-muted/30 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium capitalize">{req.docType.replace(/-/g, " ")}</span>
                      <p className="text-[11px] text-muted-foreground">{req.message}</p>
                    </div>
                    <Badge
                      variant={req.status === "fulfilled" ? "default" : "secondary"}
                      className="shrink-0 text-[10px] capitalize"
                    >
                      {req.status}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {/* Step 3: Simulate Trader/Tenant Proof Upload & Inline Preview */}
          <div className="rounded-lg border p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <Upload className="h-3.5 w-3.5 text-primary" />
                Evidence Vault &amp; Proof Preview
              </p>
              <Badge variant="outline" className="text-[10px]">
                {attachments.length} file(s)
              </Badge>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Proof Filename</Label>
                <Input
                  value={uploadFilename}
                  onChange={(e) => setUploadFilename(e.target.value)}
                  className="h-8 font-mono text-xs"
                  disabled={readOnly}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Verification Extract</Label>
                <Input
                  value={uploadSummary}
                  onChange={(e) => setUploadSummary(e.target.value)}
                  className="h-8 text-xs"
                  disabled={readOnly}
                />
              </div>
            </div>

            <Button size="sm" variant="secondary" onClick={handleSimulateUpload} disabled={readOnly}>
              <Upload className="me-1.5 h-3.5 w-3.5" /> Record Proof Upload &amp; Preview
            </Button>

            {attachments.length > 0 ? (
              <div className="space-y-1.5">
                {attachments.map((att) => {
                  const isSelected = previewDoc?.id === att.id;
                  return (
                    <div
                      key={att.id}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs",
                        isSelected && "border-primary bg-primary/5",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-mono font-medium truncate">
                          <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          {att.filename}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {att.fileSize} · {att.uploadedBy} · {att.checksum}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={isSelected ? "default" : "outline"}
                        className="h-7 shrink-0 px-2 text-[11px]"
                        data-readonly-allow
                        onClick={() => {
                          setPreviewDoc(att);
                          setPreviewedIds((prev) => new Set([...prev, att.id]));
                        }}
                      >
                        <Eye className="me-1 h-3 w-3" /> Preview
                      </Button>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {/* Inline Mock Document Proof Preview Card */}
            {previewDoc ? (
              <div className="rounded-lg border-2 border-dashed border-emerald-500/40 bg-emerald-50/20 p-3.5 space-y-2.5 dark:bg-emerald-950/15">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    <span className="font-mono text-xs font-semibold">{previewDoc.filename}</span>
                  </div>
                  <Badge
                    variant="outline"
                    className="border-emerald-500/60 bg-emerald-50 text-emerald-700 text-[10px] dark:bg-emerald-950 dark:text-emerald-300"
                  >
                    <ShieldCheck className="me-1 h-3 w-3" /> Checksum Verified
                  </Badge>
                </div>
                <Separator />
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-muted-foreground">Beneficiary / Trader</span>
                    <p className="font-medium text-foreground">{payout.traderName}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Payout Reference</span>
                    <p className="font-mono font-medium text-foreground">
                      {payout.reference} ({formatCurrency(payout.amount, payout.currency)})
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Document Type</span>
                    <p className="font-medium capitalize text-foreground">
                      {previewDoc.docType.replace(/-/g, " ")}
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground">Integrity Hash</span>
                      <DrawerCopyButton
                        value={previewDoc.checksum}
                        label="Copy hash"
                        toastTitle="Checksum copied"
                        variant="ghost"
                        className="h-5 px-1 text-[10px]"
                      />
                    </div>
                    <p className="font-mono text-[10px] text-foreground break-all">{previewDoc.checksum}</p>
                  </div>
                </div>
                <div className="rounded border bg-background/90 p-2.5 text-xs leading-relaxed text-foreground">
                  <p className="text-xs font-medium text-muted-foreground mb-1">
                    Extracted Compliance Summary
                  </p>
                  {previewDoc.summary}
                </div>
              </div>
            ) : null}
          </div>

          {/* Step 4: Release to Payout Queue */}
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/20 p-3.5 space-y-3 dark:bg-emerald-950/10">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Release to Payout Queue
              </p>
              {isReleased ? (
                <StatusBadge tone="success">Released</StatusBadge>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Compliance Sign-Off Note</Label>
              <Textarea
                rows={2}
                value={releaseNote}
                onChange={(e) => setReleaseNote(e.target.value)}
                placeholder="e.g. Verified bank ownership proof & AML clearance — returning to disbursement queue."
                className="text-xs"
                disabled={readOnly || payout.status !== "on-hold"}
              />
            </div>
          </div>

          {/* Chronological Audit Timeline */}
          {timeline.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground tabular-nums">
                Case Audit Events ({timeline.length})
              </p>
              <div className="space-y-1.5">
                {timeline.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start gap-2 rounded-md border bg-muted/20 px-2.5 py-2 text-xs"
                  >
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-medium text-foreground">{ev.label}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {ev.at.slice(0, 16).replace("T", " ")} UTC
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{ev.detail}</p>
                      <p className="text-[10px] text-muted-foreground/80">Actor: {ev.actor}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </SheetBody>

        <SheetFooter className="sm:justify-between">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            size="sm"
            disabled={readOnly || payout.status !== "on-hold"}
            onClick={handleRelease}
          >
            <PlayCircle className="me-1.5 h-4 w-4" />
            {payout.status === "on-hold"
              ? "Release to Payout Queue"
              : `Payout is currently ${payout.status}`}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
