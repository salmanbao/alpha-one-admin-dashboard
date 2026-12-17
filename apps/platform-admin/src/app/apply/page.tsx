"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  FileWarning,
  Globe,
  Palette,
  RefreshCw,
  Rocket,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import {
  findTenantKybApplicationByCodeInState,
  getPlatformKybStatusServerSnapshot,
  getPlatformKybStatusSnapshot,
  resubmitTenantKybDocument,
  submitTenantKybApplication,
  subscribePlatformKybStatus,
  type KybDocumentUpload,
  type KybStatus,
  type TenantKybCase,
} from "@/lib/platform-kyb-status-store";
import {
  hydrateTenants,
  readPersistedCustomTenants,
  useTenants,
} from "@/lib/platform/tenant-store";
import { tenants as SEED_TENANTS } from "@/lib/platform/mock-data";
import type { TenantContext } from "@/lib/platform/types";
import { cn } from "@/lib/utils";

type SaasTier = "starter" | "growth" | "scale" | "enterprise";

interface PlanOption {
  id: SaasTier;
  name: string;
  priceMonthly: number;
  tagline: string;
  badge?: string;
  features: string[];
}

const PLAN_OPTIONS: PlanOption[] = [
  {
    id: "starter",
    name: "Starter",
    priceMonthly: 890,
    tagline: "Launch your first evaluation program quickly.",
    features: [
      "Up to 1,500 active trader accounts",
      "MT5 & TradeLocker broker bridges",
      "Standard white-label trader portal",
      "Core risk engine & daily drawdown checks",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    priceMonthly: 1900,
    tagline: "For scaling prop firms with affiliate & payout automation.",
    badge: "Most Popular",
    features: [
      "Up to 10,000 active trader accounts",
      "Custom vanity domain + DKIM/SPF email auth",
      "Rise, Wise & crypto payout rails",
      "Affiliate ledger, coupons & CRM module",
    ],
  },
  {
    id: "scale",
    name: "Scale",
    priceMonthly: 4900,
    tagline: "High-volume operations with AI risk & cohort analytics.",
    features: [
      "Up to 50,000 active trader accounts",
      "Sub-second latency arbitrage detection",
      "Multi-currency checkout & automated KYB/KYC",
      "Priority SLA & dedicated bridge cluster",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    priceMonthly: 12000,
    tagline: "Global multi-brand infrastructure with custom MSA.",
    features: [
      "Unlimited accounts & custom API quotas",
      "Data-residency pinning (US / EU / APAC)",
      "BYOCert TLS + 24x7 enterprise SRE SLA",
      "Custom risk rule plugins & dedicated liquidity",
    ],
  },
];

const BRAND_SWATCHES = [
  "#4a7c59",
  "#0f766e",
  "#1d4ed8",
  "#7c3aed",
  "#b45309",
  "#be123c",
  "#0f172a",
];

const JURISDICTIONS = [
  "United Kingdom",
  "United Arab Emirates (DMCC)",
  "United States (Delaware)",
  "Singapore",
  "Cyprus (EU)",
  "Sweden",
  "Canada",
  "Saint Lucia",
];

const DOC_REQUIREMENTS: Array<{
  kind: KybDocumentUpload["kind"];
  label: string;
  description: string;
  sampleFilename: string;
  sampleSize: string;
}> = [
  {
    kind: "incorporation_certificate",
    label: "Certificate of Incorporation",
    description: "Official registry extract or articles of association issued within 12 months.",
    sampleFilename: "certificate-of-incorporation-2026.pdf",
    sampleSize: "1.4 MB",
  },
  {
    kind: "director_id",
    label: "Director / UBO Government ID",
    description: "Passport or national ID for all beneficial owners holding ≥25% equity.",
    sampleFilename: "ubo-passport-verified-scan.pdf",
    sampleSize: "2.1 MB",
  },
  {
    kind: "aml_policy",
    label: "AML / Payout Compliance Policy",
    description: "Written AML/CFT screening procedures and trader payout underwriting rules.",
    sampleFilename: "aml-cft-compliance-manual-v2.pdf",
    sampleSize: "840 KB",
  },
];

function computeMockChecksum(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}a4f9c210`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const STEPS = [
  { id: 1, title: "SaaS Plan & Tier", icon: Sparkles },
  { id: 2, title: "Brand & Domain", icon: Palette },
  { id: 3, title: "Entity, UBO & KYB", icon: ShieldCheck },
  { id: 4, title: "Review & Submit", icon: FileCheck2 },
] as const;

type ApplyMode = "apply" | "track";

const TRACKER_STAGES = [
  { id: "submitted", label: "Submitted", icon: FileCheck2 },
  { id: "kyb", label: "KYB Verification", icon: ShieldCheck },
  { id: "sandbox", label: "Sandbox Provisioning", icon: Server },
  { id: "live", label: "Live", icon: Rocket },
] as const;

function kybStatusMeta(
  status: KybStatus,
  linkedTenant?: TenantContext,
): {
  label: string;
  badgeClass: string;
  completedStageIndex: number;
  activeStageIndex: number;
  isLive: boolean;
} {
  switch (status) {
    case "approved": {
      const tenantStatus = linkedTenant?.status;
      if (
        tenantStatus === "onboarding" ||
        tenantStatus === "provisioning" ||
        tenantStatus === "provisioning_failed" ||
        tenantStatus === "invited" ||
        tenantStatus === "trial"
      ) {
        return {
          label: "Approved — Sandbox Provisioning",
          badgeClass:
            "border-sky-400 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
          completedStageIndex: 1,
          activeStageIndex: 2,
          isLive: false,
        };
      }
      return {
        label: "Approved & Live",
        badgeClass:
          "border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
        completedStageIndex: 3,
        activeStageIndex: 3,
        isLive: true,
      };
    }
    case "docs_requested":
      return {
        label: "Action Required — Docs Requested",
        badgeClass:
          "border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
        completedStageIndex: 0,
        activeStageIndex: 1,
        isLive: false,
      };
    case "rejected":
      return {
        label: "Declined",
        badgeClass:
          "border-rose-500 bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
        completedStageIndex: 0,
        activeStageIndex: 1,
        isLive: false,
      };
    default:
      return {
        label: "Under Review",
        badgeClass:
          "border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
        completedStageIndex: 0,
        activeStageIndex: 1,
        isLive: false,
      };
  }
}

export default function ApplyForOnboardingPage() {
  const kybState = useSyncExternalStore(
    subscribePlatformKybStatus,
    getPlatformKybStatusSnapshot,
    getPlatformKybStatusServerSnapshot,
  );
  const liveTenants = useTenants();

  // Hydrate persisted custom tenants & overrides when visiting standalone /apply route
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => hydrateTenants(SEED_TENANTS, readPersistedCustomTenants());
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const [mode, setMode] = useState<ApplyMode>("apply");
  const [trackInput, setTrackInput] = useState("APP-BETA-2026");
  const [trackedCode, setTrackedCode] = useState("APP-BETA-2026");

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [saasPlan, setSaasPlan] = useState<SaasTier>("growth");

  // Auto-open tracker tab when landing via ?track=APP-...
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const usp = new URLSearchParams(window.location.search);
      const trackParam = usp.get("track");
      if (trackParam && trackParam.trim().length > 0) {
        const clean = trackParam.trim();
        setMode("track");
        setTrackInput(clean);
        setTrackedCode(clean);
      }
    } catch {
      /* ignore URL parse issues */
    }
  }, []);

  const trackedCase = useMemo(
    () => findTenantKybApplicationByCodeInState(kybState, trackedCode),
    [kybState, trackedCode],
  );

  const copyCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code);
    }
    toast({
      title: "Application code copied",
      description: `${code} copied to clipboard. Use it anytime to track KYB progress.`,
    });
  };

  const openTrackerFor = (code: string) => {
    setTrackInput(code);
    setTrackedCode(code);
    setMode("track");
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("track", code);
        window.history.replaceState({}, "", url.pathname + url.search);
      } catch {
        /* ignore */
      }
    }
  };

  const handleResubmitDoc = (
    caseRecord: TenantKybCase,
    doc: KybDocumentUpload,
    newFileName: string,
    sizeLabel: string,
  ) => {
    try {
      const checksum = computeMockChecksum(
        `${caseRecord.id}:${doc.id}:${newFileName}:${Date.now()}`,
      );
      const updated = resubmitTenantKybDocument(
        caseRecord.id,
        doc.id,
        newFileName,
        checksum,
        sizeLabel,
      );
      toast({
        title: "Replacement document submitted",
        description: `${doc.label} (${newFileName}) uploaded with SHA-256 ${checksum.slice(0, 12)}… — ${updated.applicationCode} is back Under Review in Super-Admin KYB.`,
      });
    } catch (err) {
      toast({
        title: "Resubmission failed",
        description: err instanceof Error ? err.message : "Could not upload replacement file.",
        variant: "destructive",
      });
    }
  };

  // Step 2: Brand & Domain
  const [brandName, setBrandName] = useState("Vanguard Prop Capital");
  const [tagline, setTagline] = useState("Institutional capital for disciplined traders.");
  const [customDomain, setCustomDomain] = useState("app.vanguardprop.io");
  const [brandColor, setBrandColor] = useState("#0f766e");

  // Step 3: Legal Entity, UBO & KYB Docs
  const [legalEntity, setLegalEntity] = useState("Vanguard Prop Technologies Ltd.");
  const [jurisdiction, setJurisdiction] = useState("United Kingdom");
  const [registrationNumber, setRegistrationNumber] = useState("UK-15492038");
  const [uboName, setUboName] = useState("Claire Sterling");
  const [uboOwnershipPct, setUboOwnershipPct] = useState("65");
  const [contactEmail, setContactEmail] = useState("founders@vanguardprop.io");
  const [documents, setDocuments] = useState<Record<KybDocumentUpload["kind"], KybDocumentUpload | null>>({
    incorporation_certificate: null,
    director_id: null,
    aml_policy: null,
  });

  // Step 4: Submitted confirmation
  const [submittedCase, setSubmittedCase] = useState<TenantKybCase | null>(null);

  const selectedPlan = PLAN_OPTIONS.find((p) => p.id === saasPlan) ?? PLAN_OPTIONS[1];
  const uploadedDocsList = Object.values(documents).filter((d): d is KybDocumentUpload => d !== null);
  const initials =
    brandName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "PF";

  const attachDocument = (
    kind: KybDocumentUpload["kind"],
    label: string,
    filename: string,
    sizeLabel: string,
  ) => {
    const uploadedAt = new Date().toISOString();
    const doc: KybDocumentUpload = {
      id: `doc-${kind}-${Date.now()}`,
      kind,
      label,
      filename,
      sizeLabel,
      checksum: computeMockChecksum(`${kind}:${filename}:${sizeLabel}`),
      uploadedAt,
    };
    setDocuments((prev) => ({ ...prev, [kind]: doc }));
    toast({
      title: "KYB document attached",
      description: `${filename} (${sizeLabel}) — SHA-256 ${doc.checksum.slice(0, 12)}…`,
    });
  };

  const attachAllSamples = () => {
    const now = new Date().toISOString();
    const next: Record<KybDocumentUpload["kind"], KybDocumentUpload | null> = {
      incorporation_certificate: null,
      director_id: null,
      aml_policy: null,
    };
    for (const req of DOC_REQUIREMENTS) {
      next[req.kind] = {
        id: `doc-${req.kind}-${Date.now()}`,
        kind: req.kind,
        label: req.label,
        filename: req.sampleFilename,
        sizeLabel: req.sampleSize,
        checksum: computeMockChecksum(`${req.kind}:${req.sampleFilename}`),
        uploadedAt: now,
      };
    }
    setDocuments(next);
    toast({
      title: "Sample KYB pack attached",
      description: "All 3 required corporate & compliance documents attached with SHA-256 checksums.",
    });
  };

  const canAdvanceStep2 =
    brandName.trim().length >= 2 &&
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
      customDomain.trim(),
    );

  const missingRequiredDocs = DOC_REQUIREMENTS.filter((req) => !documents[req.kind]);

  const canAdvanceStep3 =
    legalEntity.trim().length >= 3 &&
    registrationNumber.trim().length >= 3 &&
    uboName.trim().length >= 2 &&
    contactEmail.includes("@") &&
    missingRequiredDocs.length === 0;

  const handleSubmit = () => {
    try {
      const created = submitTenantKybApplication({
        brandName,
        saasPlan,
        customDomain,
        brandColor,
        legalEntity,
        jurisdiction,
        registrationNumber,
        uboName,
        uboOwnershipPct: Number(uboOwnershipPct) || 100,
        contactEmail,
        documents: uploadedDocsList,
      });
      setSubmittedCase(created);
      toast({
        title: `Application submitted — ${created.id}`,
        description: `${created.tenantName} is now queued in Super-Admin KYB Underwriting (Pending Review).`,
      });
    } catch (err) {
      toast({
        title: "Submission error",
        description: err instanceof Error ? err.message : "Please review required fields.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top public navbar */}
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Building2 className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold leading-none">PFaaS Founder Onboarding</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Self-Serve Prop Firm Application &amp; KYB Intake
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link href="/">
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Operator Sign In
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {/* Mode Switcher: New Prop Firm Application vs Track Status & Resubmit Docs */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs
            value={mode}
            onValueChange={(v) => setMode(v as ApplyMode)}
            className="w-full sm:w-auto"
          >
            <TabsList className="grid w-full grid-cols-2 sm:inline-grid sm:w-auto">
              <TabsTrigger value="apply" className="gap-1.5 text-xs sm:text-sm">
                <Sparkles className="h-3.5 w-3.5" />
                New Prop Firm Application
              </TabsTrigger>
              <TabsTrigger value="track" className="gap-1.5 text-xs sm:text-sm">
                <Search className="h-3.5 w-3.5" />
                Track Status &amp; Resubmit Docs
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <p className="text-xs text-muted-foreground">
            {mode === "apply"
              ? "Complete 4 steps to submit your prop firm for KYB underwriting."
              : "Enter your Application ID (e.g. APP-BETA-2026) to track stages or replace rejected docs."}
          </p>
        </div>

        {mode === "track" ? (
          <div className="space-y-6">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">Applicant KYB Status &amp; Resubmission Tracker</CardTitle>
                <CardDescription>
                  Look up your application by Application Code or KYB Case ID to monitor underwriting stages, read reviewer notes, and re-upload requested compliance documents.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  className="flex flex-col gap-2 sm:flex-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setTrackedCode(trackInput.trim());
                  }}
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={trackInput}
                      onChange={(e) => setTrackInput(e.target.value)}
                      placeholder="Enter Application ID (e.g. APP-BETA-2026, APP-GAMMA-2026, KYB-9038)"
                      className="pl-9 font-mono text-sm"
                    />
                  </div>
                  <Button type="submit" className="shrink-0">
                    Look Up Status
                  </Button>
                </form>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Quick Sample Applications (1-Click Lookup)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {kybState.kybCases.slice(0, 6).map((c) => {
                      const active = trackedCase?.id === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => openTrackerFor(c.applicationCode)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors",
                            active
                              ? "border-primary bg-primary/10 font-semibold text-foreground"
                              : "bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
                          )}
                        >
                          <span className="font-mono">{c.applicationCode}</span>
                          <span className="text-[11px] opacity-80">· {c.tenantName}</span>
                          {c.status === "docs_requested" ? (
                            <Badge variant="destructive" className="ml-0.5 h-4 px-1.5 text-[9px]">
                              Docs Requested
                            </Badge>
                          ) : c.status === "approved" ? (
                            <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[9px] text-emerald-700 dark:text-emerald-300">
                              Live
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="ml-0.5 h-4 px-1.5 text-[9px]">
                              Under Review
                            </Badge>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>

            {!trackedCase ? (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                  <FileWarning className="mb-2 h-8 w-8 text-muted-foreground/60" />
                  <p className="text-sm font-medium">
                    No application found for &ldquo;{trackedCode || "—"}&rdquo;
                  </p>
                  <p className="mt-1 max-w-md text-xs text-muted-foreground">
                    Double-check your Application Code (e.g. <span className="font-mono">APP-BETA-2026</span>) or pick one of the sample applications above.
                  </p>
                </CardContent>
              </Card>
            ) : (() => {
              const linkedTenant = liveTenants.find(
                (t) =>
                  t.id === trackedCase.provisionedTenantId ||
                  t.id === trackedCase.tenantId ||
                  t.name.toLowerCase() === trackedCase.tenantName.toLowerCase(),
              );
              const meta = kybStatusMeta(trackedCase.status, linkedTenant);
              const docs = trackedCase.documents ?? [];
              const rejectedCount = docs.filter((d) => d.status === "rejected").length;
              return (
                <div className="space-y-5">
                  {/* Application Header & 4-Stage Visual Progress Bar */}
                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-3 w-3 rounded-full border"
                              style={{ backgroundColor: trackedCase.brandColor ?? "#0f766e" }}
                            />
                            <CardTitle className="text-lg">{trackedCase.tenantName}</CardTitle>
                            <Badge variant="outline" className={meta.badgeClass}>
                              {meta.label}
                            </Badge>
                          </div>
                          <CardDescription className="text-xs">
                            {trackedCase.legalEntity} · {trackedCase.jurisdiction} · Reg{" "}
                            <span className="font-mono">{trackedCase.registrationNumber}</span>
                          </CardDescription>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="rounded-md border bg-muted/40 px-2.5 py-1 text-right">
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                              Application ID
                            </p>
                            <p className="font-mono text-xs font-semibold">
                              {trackedCase.applicationCode}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-9 w-9"
                            onClick={() => copyCode(trackedCase.applicationCode)}
                            aria-label="Copy Application Code"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {/* 4-Stage Visual Progress Bar */}
                      <div className="rounded-lg border bg-muted/20 p-4">
                        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {TRACKER_STAGES.map((stage, idx) => {
                            const Icon = stage.icon;
                            const isComplete =
                              meta.isLive || idx <= meta.completedStageIndex;
                            const isCurrent =
                              !meta.isLive && idx === meta.activeStageIndex;
                            const isActionRequired =
                              isCurrent &&
                              (trackedCase.status === "docs_requested" ||
                                trackedCase.status === "rejected");

                            return (
                              <li key={stage.id} className="relative flex flex-col gap-1.5">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={cn(
                                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                                      isComplete
                                        ? "border-emerald-600 bg-emerald-600 text-white"
                                        : isActionRequired
                                          ? "border-rose-600 bg-rose-600 text-white"
                                          : isCurrent
                                            ? "border-primary bg-primary text-primary-foreground"
                                            : "border-border bg-background text-muted-foreground",
                                    )}
                                  >
                                    {isComplete ? (
                                      <Check className="h-3.5 w-3.5" />
                                    ) : isActionRequired ? (
                                      <AlertTriangle className="h-3.5 w-3.5" />
                                    ) : (
                                      <Icon className="h-3.5 w-3.5" />
                                    )}
                                  </span>
                                  {idx < TRACKER_STAGES.length - 1 ? (
                                    <span
                                      className={cn(
                                        "hidden h-0.5 flex-1 rounded-full sm:block",
                                        isComplete ? "bg-emerald-500" : "bg-border",
                                      )}
                                    />
                                  ) : null}
                                </div>
                                <div>
                                  <p
                                    className={cn(
                                      "text-xs font-medium",
                                      isComplete || isCurrent
                                        ? "text-foreground"
                                        : "text-muted-foreground",
                                    )}
                                  >
                                    {stage.label}
                                  </p>
                                  <p className="text-[10px] text-muted-foreground">
                                    {isComplete
                                      ? "Completed"
                                      : isActionRequired
                                        ? trackedCase.status === "rejected"
                                          ? "Declined"
                                          : `${rejectedCount} doc${rejectedCount === 1 ? "" : "s"} required`
                                        : isCurrent
                                          ? "In progress"
                                          : "Pending"}
                                  </p>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </div>

                      {/* Reviewer Feedback Notes */}
                      <div
                        className={cn(
                          "rounded-lg border p-3.5 text-xs",
                          trackedCase.status === "docs_requested" ||
                            trackedCase.status === "rejected"
                            ? "border-rose-500/40 bg-rose-50/60 dark:bg-rose-950/20"
                            : trackedCase.status === "approved"
                              ? "border-emerald-500/40 bg-emerald-50/60 dark:bg-emerald-950/20"
                              : "border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20",
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-semibold">
                            {trackedCase.status === "docs_requested" ? (
                              <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                            ) : trackedCase.status === "approved" ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Clock className="h-3.5 w-3.5 text-amber-600" />
                            )}
                            Reviewer Feedback Notes
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {trackedCase.updatedBy} ·{" "}
                            {new Date(trackedCase.updatedAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1.5 leading-relaxed text-foreground">
                          {trackedCase.lastDecisionNote}
                        </p>
                      </div>

                      {/* Quick Metadata */}
                      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        <div className="rounded-md border bg-muted/20 p-2.5">
                          <span className="text-[10px] uppercase text-muted-foreground">Case ID</span>
                          <p className="mt-0.5 font-mono font-medium">{trackedCase.id}</p>
                        </div>
                        <div className="rounded-md border bg-muted/20 p-2.5">
                          <span className="text-[10px] uppercase text-muted-foreground">SaaS Plan</span>
                          <p className="mt-0.5 font-medium uppercase">
                            {trackedCase.saasPlan ?? "growth"}
                          </p>
                        </div>
                        <div className="rounded-md border bg-muted/20 p-2.5">
                          <span className="text-[10px] uppercase text-muted-foreground">Underwriting</span>
                          <p className="mt-0.5 font-medium capitalize">
                            {trackedCase.paymentUnderwritingStatus.replace("_", " ")}
                          </p>
                        </div>
                        <div className="rounded-md border bg-muted/20 p-2.5">
                          <span className="text-[10px] uppercase text-muted-foreground">Sanctions</span>
                          <p className="mt-0.5 font-medium capitalize">
                            {trackedCase.sanctionsScreening.replace("_", " ")}
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Full KYB Document Checklist + Inline Re-Upload */}
                  <Card>
                    <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <CardTitle className="text-base">KYB Document Checklist</CardTitle>
                        <CardDescription className="text-xs">
                          Re-upload any document marked Action Required to immediately move your case back to Under Review in the Super-Admin KYB queue.
                        </CardDescription>
                      </div>
                      <Button variant="outline" size="sm" asChild>
                        <Link href="/?view=platform-kyb-status&autostart=1">
                          Open Super-Admin KYB Queue
                          <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {docs.length === 0 ? (
                        <p className="py-6 text-center text-xs text-muted-foreground">
                          No KYB documents attached to this application yet.
                        </p>
                      ) : (
                        docs.map((doc) => {
                          const docStatus = doc.status ?? "pending";
                          const isRejected = docStatus === "rejected";
                          return (
                            <div
                              key={doc.id}
                              className={cn(
                                "rounded-lg border p-3.5 space-y-2.5",
                                isRejected
                                  ? "border-rose-500/40 bg-rose-50/40 dark:bg-rose-950/15"
                                  : "bg-card",
                              )}
                            >
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <div className="space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-medium">{doc.label}</span>
                                    {docStatus === "verified" ? (
                                      <Badge
                                        variant="outline"
                                        className="border-emerald-400 bg-emerald-50 text-[10px] text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                                      >
                                        Verified
                                      </Badge>
                                    ) : isRejected ? (
                                      <Badge variant="destructive" className="text-[10px]">
                                        Action Required
                                      </Badge>
                                    ) : (
                                      <Badge
                                        variant="outline"
                                        className="border-amber-400 bg-amber-50 text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-200"
                                      >
                                        Under Review
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="font-mono text-[11px] text-muted-foreground">
                                    {doc.filename} · {doc.sizeLabel} · SHA-256{" "}
                                    {doc.checksum.slice(0, 14)}…
                                  </p>
                                  <p className="text-[11px] text-muted-foreground">
                                    Uploaded {new Date(doc.uploadedAt).toLocaleString()}
                                  </p>
                                </div>

                                {isRejected ? (
                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border bg-background px-2.5 text-xs font-medium hover:bg-muted">
                                      <Upload className="h-3.5 w-3.5" />
                                      Re-upload Document
                                      <input
                                        type="file"
                                        className="sr-only"
                                        onChange={(e) => {
                                          const f = e.target.files?.[0];
                                          if (f) {
                                            handleResubmitDoc(
                                              trackedCase,
                                              doc,
                                              f.name,
                                              formatBytes(f.size),
                                            );
                                          }
                                        }}
                                      />
                                    </label>
                                    <Button
                                      type="button"
                                      size="sm"
                                      className="h-8 gap-1.5 text-xs"
                                      onClick={() =>
                                        handleResubmitDoc(
                                          trackedCase,
                                          doc,
                                          `${doc.kind.replace(/_/g, "-")}-notarized-v2.pdf`,
                                          "2.2 MB",
                                        )
                                      }
                                    >
                                      <RefreshCw className="h-3.5 w-3.5" />
                                      Upload Verified Replacement
                                    </Button>
                                  </div>
                                ) : null}
                              </div>

                              {isRejected && doc.rejectionReason ? (
                                <div className="rounded-md border border-rose-500/30 bg-background/80 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                                  <span className="font-semibold">Reviewer note: </span>
                                  {doc.rejectionReason}
                                </div>
                              ) : null}
                            </div>
                          );
                        })
                      )}
                    </CardContent>
                  </Card>
                </div>
              );
            })()}
          </div>
        ) : submittedCase ? (
          <Card className="mx-auto max-w-2xl border-emerald-500/40">
            <CardHeader className="text-center pb-3">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <CardTitle className="text-xl">Application Received &amp; Queued for KYB</CardTitle>
              <CardDescription>
                Your prop firm onboarding package has been persisted directly into the PFaaS Platform
                KYB underwriting queue.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Prominent copyable Application Code */}
              <div className="flex flex-col items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4 sm:flex-row">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Your Application Tracking Code
                  </p>
                  <p className="mt-0.5 font-mono text-xl font-bold tracking-wider text-foreground">
                    {submittedCase.applicationCode}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => copyCode(submittedCase.applicationCode)}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Code
                </Button>
              </div>

              <div className="rounded-lg border bg-muted/30 p-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">KYB Case ID</span>
                  <span className="font-mono font-semibold">{submittedCase.id}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Underwriting Status</span>
                  <Badge variant="outline" className="border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                    Pending Review
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Prop Firm Brand</span>
                  <span className="flex items-center gap-1.5 font-medium">
                    <span
                      className="h-3 w-3 rounded-full border"
                      style={{ backgroundColor: submittedCase.brandColor }}
                    />
                    {submittedCase.tenantName}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Selected SaaS Tier</span>
                  <span className="font-medium uppercase">{submittedCase.saasPlan}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Custom Vanity Domain</span>
                  <span className="font-mono text-xs">{submittedCase.customDomain}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Legal Entity</span>
                  <span className="text-right">
                    {submittedCase.legalEntity} ({submittedCase.jurisdiction})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">KYB Documents Uploaded</span>
                  <span className="font-mono text-xs">
                    {submittedCase.documents?.length ?? 0} verified file(s)
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  className="flex-1"
                  onClick={() => openTrackerFor(submittedCase.applicationCode)}
                >
                  Track Application Status
                  <ArrowRight className="ml-1.5 h-4 w-4" />
                </Button>
                <Button variant="outline" className="flex-1" asChild>
                  <Link href="/?view=platform-kyb-status&autostart=1">
                    Inspect in Super-Admin KYB Queue
                  </Link>
                </Button>
              </div>
              <div className="flex justify-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSubmittedCase(null);
                    setStep(1);
                  }}
                >
                  Submit Another Application
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {/* Stepper Header */}
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                Launch Your White-Label Prop Firm on PFaaS
              </h1>
              <p className="text-sm text-muted-foreground">
                Select your SaaS tier, preview your branded trader portal, and submit KYB underwriting
                documents in under 3 minutes.
              </p>
            </div>

            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {STEPS.map((s) => {
                const Icon = s.icon;
                const active = step === s.id;
                const complete = step > s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (s.id < step) setStep(s.id);
                      }}
                      disabled={s.id > step}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors",
                        active
                          ? "border-primary bg-primary/5 font-semibold text-foreground"
                          : complete
                            ? "border-emerald-500/40 bg-emerald-50/40 text-foreground hover:bg-emerald-50/70 dark:bg-emerald-950/20"
                            : "bg-card text-muted-foreground opacity-70",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                          active
                            ? "bg-primary text-primary-foreground"
                            : complete
                              ? "bg-emerald-600 text-white"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {complete ? <Check className="h-3.5 w-3.5" /> : s.id}
                      </span>
                      <span className="min-w-0 truncate">
                        <Icon className="mr-1 inline h-3.5 w-3.5 opacity-70" />
                        {s.title}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {/* STEP 1: SaaS Plan & Tier */}
            {step === 1 && (
              <div className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  {PLAN_OPTIONS.map((plan) => {
                    const selected = saasPlan === plan.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSaasPlan(plan.id)}
                        className={cn(
                          "flex flex-col rounded-xl border bg-card p-5 text-left transition-all",
                          selected
                            ? "border-primary ring-2 ring-primary/20 shadow-sm"
                            : "hover:border-primary/40",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-base font-semibold">{plan.name}</span>
                              {plan.badge ? (
                                <Badge variant="secondary" className="text-[10px]">
                                  {plan.badge}
                                </Badge>
                              ) : null}
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">{plan.tagline}</p>
                          </div>
                          <div className="text-right">
                            <span className="font-mono text-xl font-bold tabular-nums">
                              ${plan.priceMonthly.toLocaleString()}
                            </span>
                            <span className="block text-[11px] text-muted-foreground">/month</span>
                          </div>
                        </div>
                        <Separator className="my-3.5" />
                        <ul className="space-y-1.5 text-xs text-muted-foreground">
                          {plan.features.map((f) => (
                            <li key={f} className="flex items-center gap-2">
                              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </button>
                    );
                  })}
                </div>

                <div className="flex justify-end">
                  <Button onClick={() => setStep(2)}>
                    Continue to Brand &amp; Domain
                    <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {/* STEP 2: Brand Identity & Custom Domain */}
            {step === 2 && (
              <div className="grid gap-6 lg:grid-cols-5">
                <Card className="lg:col-span-3">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Brand Identity &amp; Vanity Domain</CardTitle>
                    <CardDescription>
                      Configure how your white-label Trader Portal and Operator Console will look.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="apply-brand-name">Prop Firm Brand Name</Label>
                      <Input
                        id="apply-brand-name"
                        value={brandName}
                        onChange={(e) => setBrandName(e.target.value)}
                        placeholder="e.g. Vanguard Prop Capital"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="apply-tagline">Portal Tagline</Label>
                      <Input
                        id="apply-tagline"
                        value={tagline}
                        onChange={(e) => setTagline(e.target.value)}
                        placeholder="Trade. Prove. Scale."
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="apply-domain">Custom Vanity Domain (FQDN)</Label>
                      <Input
                        id="apply-domain"
                        value={customDomain}
                        onChange={(e) => setCustomDomain(e.target.value)}
                        placeholder="app.yourpropfirm.com"
                        className="font-mono text-sm"
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Automated ACME TLS 1.3 &amp; CNAME provisioning will be prepared after KYB sign-off.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="apply-color">Primary Brand Color</Label>
                      <div className="flex flex-wrap items-center gap-2">
                        {BRAND_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setBrandColor(hex)}
                            className={cn(
                              "h-7 w-7 rounded-full border-2 transition-transform",
                              brandColor.toLowerCase() === hex
                                ? "scale-110 border-foreground"
                                : "border-transparent",
                            )}
                            style={{ backgroundColor: hex }}
                            aria-label={`Select brand color ${hex}`}
                          />
                        ))}
                        <Input
                          id="apply-color"
                          value={brandColor}
                          onChange={(e) => setBrandColor(e.target.value)}
                          className="h-8 w-28 font-mono text-xs"
                        />
                        <input
                          type="color"
                          value={/^#[0-9a-f]{6}$/i.test(brandColor) ? brandColor : "#0f766e"}
                          onChange={(e) => setBrandColor(e.target.value)}
                          className="h-8 w-10 cursor-pointer rounded border"
                          aria-label="Pick custom brand color"
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Live White-Label Preview Card */}
                <Card className="lg:col-span-2">
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-1.5 text-sm">
                      <Globe className="h-4 w-4 text-primary" />
                      Live Trader Portal Preview
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Real-time preview of your firm&apos;s branded shell.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div
                      className="rounded-xl border bg-card p-4 shadow-sm space-y-4"
                      style={{ borderColor: `${brandColor}50` }}
                    >
                      <div className="flex items-center justify-between gap-2 border-b pb-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                            style={{ backgroundColor: brandColor }}
                          >
                            {initials}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">
                              {brandName || "Your Prop Firm"}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {tagline || "White-label evaluation portal"}
                            </p>
                          </div>
                        </div>
                        <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                          {customDomain || "app.firm.io"}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-lg border bg-muted/30 p-2.5">
                          <span className="text-[10px] text-muted-foreground">Funded Capital</span>
                          <p className="mt-0.5 font-mono text-sm font-semibold">$100,000</p>
                        </div>
                        <div className="rounded-lg border bg-muted/30 p-2.5">
                          <span className="text-[10px] text-muted-foreground">Profit Split</span>
                          <p className="mt-0.5 font-mono text-sm font-semibold">80 / 20</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className="inline-flex h-8 flex-1 items-center justify-center rounded-md px-3 text-xs font-medium text-white"
                          style={{ backgroundColor: brandColor }}
                        >
                          Start Evaluation
                        </span>
                        <span className="inline-flex h-8 items-center justify-center rounded-md border px-3 text-xs font-medium">
                          Trader Login
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <div className="flex justify-between lg:col-span-5">
                  <Button variant="outline" onClick={() => setStep(1)}>
                    <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
                  </Button>
                  <Button disabled={!canAdvanceStep2} onClick={() => setStep(3)}>
                    Continue to Entity &amp; KYB
                    <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {/* STEP 3: Legal Entity, UBO & Mock KYB Document Upload */}
            {step === 3 && (
              <div className="space-y-6">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Corporate Entity &amp; Beneficial Owner (UBO)</CardTitle>
                    <CardDescription>
                      Required for payment rail underwriting (Rise, Wise, Stripe, Crypto) and global sanctions checks.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="apply-entity">Registered Legal Entity Name</Label>
                      <Input
                        id="apply-entity"
                        value={legalEntity}
                        onChange={(e) => setLegalEntity(e.target.value)}
                        placeholder="Vanguard Prop Technologies Ltd."
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="apply-jurisdiction">Incorporation Jurisdiction</Label>
                      <Select value={jurisdiction} onValueChange={setJurisdiction}>
                        <SelectTrigger id="apply-jurisdiction">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {JURISDICTIONS.map((j) => (
                            <SelectItem key={j} value={j}>
                              {j}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="apply-reg">Corporate Registration Number</Label>
                      <Input
                        id="apply-reg"
                        value={registrationNumber}
                        onChange={(e) => setRegistrationNumber(e.target.value)}
                        placeholder="UK-15492038 / DMCC-884120"
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="apply-email">Founder / Compliance Contact Email</Label>
                      <Input
                        id="apply-email"
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="founders@yourfirm.io"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="apply-ubo">Primary Beneficial Owner (UBO) Full Name</Label>
                      <Input
                        id="apply-ubo"
                        value={uboName}
                        onChange={(e) => setUboName(e.target.value)}
                        placeholder="Claire Sterling"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="apply-ubo-pct">UBO Ownership Percentage (%)</Label>
                      <Input
                        id="apply-ubo-pct"
                        type="number"
                        min={25}
                        max={100}
                        value={uboOwnershipPct}
                        onChange={(e) => setUboOwnershipPct(e.target.value)}
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-base">KYB Verification Documents</CardTitle>
                      <CardDescription>
                        Attach corporate &amp; UBO verification files (simulated file vault with SHA-256 fingerprint).
                      </CardDescription>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={attachAllSamples}>
                      <Upload className="mr-1.5 h-3.5 w-3.5" /> Attach All Sample Docs
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {DOC_REQUIREMENTS.map((req) => {
                      const doc = documents[req.kind];
                      return (
                        <div
                          key={req.kind}
                          className="flex flex-col gap-3 rounded-lg border p-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium">{req.label}</span>
                              {doc ? (
                                <Badge variant="outline" className="border-emerald-400 bg-emerald-50 text-emerald-700 text-[10px] dark:bg-emerald-950 dark:text-emerald-300">
                                  Attached
                                </Badge>
                              ) : (
                                <Badge variant="secondary" className="text-[10px]">
                                  Pending
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">{req.description}</p>
                            {doc ? (
                              <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                                {doc.filename} · {doc.sizeLabel} · SHA-256 {doc.checksum}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border bg-background px-2.5 text-xs font-medium hover:bg-muted">
                              <Upload className="h-3.5 w-3.5" />
                              Choose File
                              <input
                                type="file"
                                className="sr-only"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) {
                                    attachDocument(req.kind, req.label, f.name, formatBytes(f.size));
                                  }
                                }}
                              />
                            </label>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="h-8 text-xs"
                              onClick={() =>
                                attachDocument(req.kind, req.label, req.sampleFilename, req.sampleSize)
                              }
                            >
                              Use Sample
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>

                <div className="flex justify-between">
                  <Button variant="outline" onClick={() => setStep(2)}>
                    <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
                  </Button>
                  <Button disabled={!canAdvanceStep3} onClick={() => setStep(4)}>
                    Review Application
                    <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {/* STEP 4: Review & Submit */}
            {step === 4 && (
              <div className="space-y-5">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Review &amp; Submit for KYB Underwriting</CardTitle>
                    <CardDescription>
                      Confirm your SaaS tier, branding, entity details, and KYB pack before submitting to PFaaS Compliance.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="rounded-lg border bg-muted/20 p-3.5 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          SaaS Subscription &amp; Branding
                        </p>
                        <p className="font-semibold">
                          {selectedPlan.name} Plan (${selectedPlan.priceMonthly.toLocaleString()}/mo)
                        </p>
                        <p className="flex items-center gap-1.5 text-xs">
                          <span
                            className="h-3 w-3 rounded-full border"
                            style={{ backgroundColor: brandColor }}
                          />
                          <span className="font-medium">{brandName}</span> ·{" "}
                          <span className="font-mono text-muted-foreground">{customDomain}</span>
                        </p>
                      </div>

                      <div className="rounded-lg border bg-muted/20 p-3.5 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Legal Entity &amp; UBO
                        </p>
                        <p className="font-semibold">{legalEntity}</p>
                        <p className="text-xs text-muted-foreground">
                          {jurisdiction} · Reg <span className="font-mono">{registrationNumber}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          UBO: {uboName} ({uboOwnershipPct}%) · {contactEmail}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-lg border p-3.5 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Attached KYB Documents ({uploadedDocsList.length})
                      </p>
                      <div className="space-y-1.5">
                        {uploadedDocsList.map((doc) => (
                          <div
                            key={doc.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded bg-muted/30 px-2.5 py-1.5 text-xs"
                          >
                            <span className="flex items-center gap-1.5 font-medium">
                              <FileCheck2 className="h-3.5 w-3.5 text-emerald-600" />
                              {doc.label}: <span className="font-mono">{doc.filename}</span>
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {doc.sizeLabel} · {doc.checksum.slice(0, 12)}…
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <div className="flex justify-between">
                  <Button variant="outline" onClick={() => setStep(3)}>
                    <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
                  </Button>
                  <Button onClick={handleSubmit}>
                    <ShieldCheck className="mr-1.5 h-4 w-4" />
                    Submit KYB Application
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
