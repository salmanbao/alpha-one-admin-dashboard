"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  FileCheck2,
  Globe,
  Palette,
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
import { toast } from "@/hooks/use-toast";
import {
  submitTenantKybApplication,
  type KybDocumentUpload,
  type TenantKybCase,
} from "@/lib/platform-kyb-status-store";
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

export default function ApplyForOnboardingPage() {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [saasPlan, setSaasPlan] = useState<SaasTier>("growth");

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

  const canAdvanceStep3 =
    legalEntity.trim().length >= 3 &&
    registrationNumber.trim().length >= 3 &&
    uboName.trim().length >= 2 &&
    contactEmail.includes("@") &&
    uploadedDocsList.length >= 1;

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
        {submittedCase ? (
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
                <Button className="flex-1" asChild>
                  <Link href="/?view=platform-kyb-status&autostart=1">
                    Inspect in Super-Admin KYB Queue
                    <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  variant="outline"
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
