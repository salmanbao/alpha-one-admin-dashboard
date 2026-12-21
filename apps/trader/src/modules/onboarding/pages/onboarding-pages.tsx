"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Award,
  Camera,
  CheckCircle2,
  Clock,
  Clock3,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  FileWarning,
  Globe,
  KeyRound,
  Lock,
  MailCheck,
  MessageSquareWarning,
  Paperclip,
  PenLine,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Upload,
  UserCheck,
} from "lucide-react";
import { checkCountryEligibility, checkGlobalSanctionsMatch } from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  CHALLENGE_CATALOG,
  completeTraderSignup,
  getActiveAccount,
  signFundedAgreement,
  submitBreachOrOutageAppeal,
  submitKycVerification,
  updateProfileSettings,
  useTraderStore,
  type KycState,
} from "@/lib/trader-store";
import { PageHeader, formatUsd } from "@/components/trader/shared";
import { QrCodeSvg } from "@/components/trader/qr-code-svg";

const ONBOARDING_COUNTRIES = [
  "United States",
  "United Arab Emirates",
  "Saudi Arabia",
  "United Kingdom",
  "Germany",
  "Singapore",
  "Canada",
  "Australia",
  "Iran",
  "North Korea",
  "Syria",
  "Russia",
  "Belarus",
  "Cuba",
];

export function LoginPage() {
  const router = useRouter();
  const store = useTraderStore();
  const { toast } = useToast();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("alex.rivera@apexmarkets.io");
  const [password, setPassword] = useState("••••••••••••");
  const [signinStep, setSigninStep] = useState<"credentials" | "totp">("credentials");
  const [totpCode, setTotpCode] = useState("");

  // Sign-up flow state
  const [fullName, setFullName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [country, setCountry] = useState("United Arab Emirates");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [eSignName, setESignName] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);

  const countryCheck = checkCountryEligibility(country);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (signinStep === "credentials") {
      if (!email.includes("@") || password.length < 6) {
        toast({
          title: "Enter valid credentials",
          description: "Provide your registered email address and password.",
          variant: "destructive",
        });
        return;
      }
      if (store.profile.twoFactorEnabled) {
        setSigninStep("totp");
        toast({
          title: "2FA Verification Required",
          description: "Enter the 6-digit code from your authenticator app.",
        });
        return;
      }
    } else {
      if (!/^\d{6}$/.test(totpCode.trim())) {
        toast({
          title: "Invalid authenticator code",
          description: "Enter the 6-digit TOTP code from Google Authenticator or Authy.",
          variant: "destructive",
        });
        return;
      }
    }
    const cleanedEmail = email.trim();
    if (cleanedEmail && cleanedEmail.includes("@")) {
      updateProfileSettings({ email: cleanedEmail });
    }
    toast({ title: "Signed in to Apex Markets Trader Portal" });
    router.push("/dashboard");
  };

  const handleSendOtp = () => {
    if (!signupEmail.includes("@")) {
      toast({
        title: "Enter a valid email address",
        description: "We will dispatch a 6-digit verification code to confirm your account.",
        variant: "destructive",
      });
      return;
    }
    setOtpSent(true);
    toast({
      title: "Verification code dispatched",
      description: `A 6-digit security code has been sent to ${signupEmail}.`,
    });
  };

  const handleVerifyOtp = () => {
    if (!/^\d{6}$/.test(otpCode.trim())) {
      toast({
        title: "Invalid verification code",
        description: "Enter the 6-digit numeric verification code from your inbox.",
        variant: "destructive",
      });
      return;
    }
    setEmailVerified(true);
    toast({ title: "Email address verified" });
  };

  const handleSignup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!countryCheck.allowed) {
      toast({
        title: "Jurisdiction restricted",
        description: countryCheck.reason,
        variant: "destructive",
      });
      return;
    }
    const sanctionsHit = checkGlobalSanctionsMatch({
      countryCode: country,
      email: signupEmail.trim(),
    });
    if (sanctionsHit.blocked) {
      toast({
        title: "Blocked by Platform Sanctions Policy",
        description: sanctionsHit.reason,
        variant: "destructive",
      });
      return;
    }
    if (signupPassword.length < 8) {
      toast({
        title: "Password too short",
        description: "Create a workspace password with at least 8 characters.",
        variant: "destructive",
      });
      return;
    }
    if (!emailVerified) {
      toast({
        title: "Email verification required",
        description: "Verify your 6-digit email OTP before creating your trader account.",
        variant: "destructive",
      });
      return;
    }
    if (!termsAccepted || eSignName.trim().length < 2) {
      toast({
        title: "E-signature required",
        description: "Type your legal name and accept the Trader Terms & Risk Disclosure.",
        variant: "destructive",
      });
      return;
    }
    completeTraderSignup({
      fullName: fullName.trim() || eSignName.trim(),
      email: signupEmail.trim(),
      country,
      eSignedName: eSignName.trim(),
    });
    toast({
      title: "Trader Account Created & Verified",
      description: referralCode.trim()
        ? `Partner code ${referralCode.trim().toUpperCase()} attributed. Proceed to KYC verification.`
        : "Agreement archived in Document Vault. Proceed to KYC or select a challenge.",
    });
    router.push("/verification");
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-primary font-serif text-lg font-bold text-primary-foreground">
            A
          </div>
          <CardTitle className="text-2xl">Apex Markets Trader Portal</CardTitle>
          <CardDescription>
            {mode === "signin"
              ? signinStep === "totp"
                ? "Complete Two-Factor Authentication to enter your funded workspace"
                : "Sign in to monitor evaluations, payouts, and journal analytics"
              : "Register, verify email, confirm jurisdiction eligibility, and e-sign risk terms"}
          </CardDescription>
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setSigninStep("credentials");
              }}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                mode === "signin"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode("signup")}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                mode === "signup"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Create Account
            </button>
          </div>
        </CardHeader>
        <CardContent>
          {mode === "signin" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              {signinStep === "credentials" ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email">Email Address</Label>
                    <Input
                      id="login-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="login-pass">Password</Label>
                      <Link
                        href="/forgot-password"
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Forgot password?
                      </Link>
                    </div>
                    <Input
                      id="login-pass"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  <Button type="submit" className="w-full">
                    Continue to Workspace
                  </Button>
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-foreground">
                      <ShieldCheck className="h-4 w-4 text-primary" />
                      Two-Factor Authentication Challenge
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      Enter the 6-digit TOTP code from your authenticator app for{" "}
                      <span className="font-mono text-foreground">{email}</span>.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="login-totp">6-Digit Authenticator Code</Label>
                    <Input
                      id="login-totp"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="000000"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      className="font-mono text-center text-base tracking-[0.35em]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setSigninStep("credentials")}
                    >
                      Back
                    </Button>
                    <Button type="submit" className="flex-1">
                      Verify &amp; Sign In
                    </Button>
                  </div>
                  <div className="text-center text-xs text-muted-foreground">
                    Lost authenticator?{" "}
                    <Link href="/recovery-codes" className="font-medium text-primary hover:underline">
                      Use a backup recovery code
                    </Link>
                  </div>
                </>
              )}
              <div className="text-center text-xs text-muted-foreground">
                Need a separate registration link?{" "}
                <Link href="/signup" className="font-medium text-primary hover:underline">
                  Open full signup page
                </Link>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSignup} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="signup-name">Full Legal Name</Label>
                  <Input
                    id="signup-name"
                    placeholder="Omar Al-Mansoor"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-country">Country of Residence</Label>
                  <Select value={country} onValueChange={setCountry}>
                    <SelectTrigger id="signup-country" className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ONBOARDING_COUNTRIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {!countryCheck.allowed ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="font-semibold">Country Blocked by Compliance Policy</div>
                    <p className="mt-0.5">{countryCheck.reason}</p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <Globe className="h-3.5 w-3.5 shrink-0" />
                  <span>{country} is eligible for funded evaluations and payouts.</span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="signup-email">Email Verification</Label>
                <div className="flex gap-2">
                  <Input
                    id="signup-email"
                    type="email"
                    placeholder="trader@domain.com"
                    value={signupEmail}
                    onChange={(e) => {
                      setSignupEmail(e.target.value);
                      setEmailVerified(false);
                    }}
                    required
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleSendOtp}
                    disabled={!countryCheck.allowed || emailVerified}
                  >
                    {emailVerified ? "Verified" : otpSent ? "Resend" : "Send Code"}
                  </Button>
                </div>
              </div>

              {otpSent && !emailVerified ? (
                <div className="flex items-end gap-2 rounded-lg border border-border bg-muted/30 p-3">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="signup-otp" className="text-xs">
                      6-Digit Email Verification Code
                    </Label>
                    <Input
                      id="signup-otp"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="Enter 6-digit code"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      className="font-mono"
                    />
                  </div>
                  <Button type="button" size="sm" onClick={handleVerifyOtp}>
                    <MailCheck className="me-1.5 h-3.5 w-3.5" />
                    Verify Email
                  </Button>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="signup-password">Create Password</Label>
                  <Input
                    id="signup-password"
                    type="password"
                    placeholder="Min 8 characters"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-ref">Partner / Referral Code (Optional)</Label>
                  <Input
                    id="signup-ref"
                    placeholder="e.g. ALEX-APEX15"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    className="font-mono uppercase"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="text-xs font-semibold text-foreground">
                  E-Signed Trader Agreement &amp; Risk Disclosure
                </div>
                <Input
                  id="signup-esign"
                  placeholder="Type full legal name to e-sign"
                  value={eSignName}
                  onChange={(e) => setESignName(e.target.value)}
                />
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="signup-terms"
                    checked={termsAccepted}
                    onCheckedChange={(v) => setTermsAccepted(Boolean(v))}
                  />
                  <Label htmlFor="signup-terms" className="text-xs leading-snug text-muted-foreground">
                    I accept the Evaluation Rules, Risk Disclosure, and Electronic Signature Consent.
                  </Label>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={!countryCheck.allowed || !emailVerified || !termsAccepted}
              >
                Create Verified Trader Account
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function VerificationPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [provider, setProvider] = useState<"Sumsub" | "Veriff">(store.kyc.provider ?? "Sumsub");
  const [fullName, setFullName] = useState(store.kyc.fullName);
  const [country, setCountry] = useState(store.kyc.country);
  const [docType, setDocType] = useState<KycState["documentType"]>(store.kyc.documentType);
  const [docLast4, setDocLast4] = useState(store.kyc.documentLast4);
  const [idFrontFile, setIdFrontFile] = useState("passport-front-verified.jpg");
  const [idBackFile, setIdBackFile] = useState("passport-mrz-back.jpg");
  const [poaFile, setPoaFile] = useState("utility-statement-nov2026.pdf");
  const [livenessCompleted, setLivenessCompleted] = useState(store.kyc.selfieLivenessPassed);
  const [eSignAccepted, setESignAccepted] = useState(Boolean(store.kyc.agreementSignedAt));
  const [attemptCount, setAttemptCount] = useState(1);

  const countryCheck = checkCountryEligibility(country);
  const mobileHandoffUrl = `https://verify.apexmarkets.io/${provider.toLowerCase()}/handoff?trader=${encodeURIComponent(store.profile.traderId)}`;

  const agreementSigned = store.signedAgreementIds.length > 0;
  const taxSigned = store.taxResidency.status === "signed";
  const kycVerified = store.kyc.status === "verified";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!countryCheck.allowed) {
      toast({
        title: "Restricted Jurisdiction",
        description: countryCheck.reason,
        variant: "destructive",
      });
      return;
    }
    const sanctionsHit = checkGlobalSanctionsMatch({
      countryCode: country,
      email: store.profile.email,
      documentId: docLast4,
    });
    if (sanctionsHit.blocked) {
      toast({
        title: "Sanctions Screening Match",
        description: sanctionsHit.reason,
        variant: "destructive",
      });
      return;
    }
    if (!idFrontFile || !poaFile) {
      toast({
        title: "Missing required documents",
        description: "Upload Government ID and Proof of Address (<90 days) to proceed.",
        variant: "destructive",
      });
      return;
    }
    if (!livenessCompleted) {
      toast({
        title: "Biometric Liveness Required",
        description: `Complete the ${provider} 3D selfie liveness check before submission.`,
        variant: "destructive",
      });
      return;
    }
    if (!eSignAccepted) {
      toast({
        title: "E-Signature Required",
        description: "Confirm your electronic signature consent prior to KYC submission.",
        variant: "destructive",
      });
      return;
    }
    submitKycVerification({
      provider,
      fullName,
      country,
      documentType: docType,
      documentLast4: docLast4,
      addressVerified: true,
      selfieLivenessPassed: true,
      agreementSignedAt: new Date().toISOString(),
    });
    setAttemptCount((c) => Math.min(3, c + 1));
    toast({
      title: `KYC Verification Submitted via ${provider}`,
      description: "ID, Proof of Address & Biometric Liveness archived for compliance review.",
    });
    setStep(3);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trader Identity Verification (KYC)"
        description="Automated Sumsub / Veriff ID verification, Proof of Address (<90d), 3D biometric liveness, and Funded Unlock compliance."
        badge={
          <Badge variant={store.kyc.status === "verified" ? "default" : "secondary"}>
            {store.kyc.status.replace("_", " ").toUpperCase()}
          </Badge>
        }
      />

      {/* 3-Part Funded Unlock Checklist */}
      <Card className="border-primary/25 bg-primary/[0.02]">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">
            3-Part Funded Payout Unlock Checklist
          </CardTitle>
          <CardDescription className="text-xs">
            Complete all three compliance pillars to unlock Funded Live accounts and instant profit-split payouts.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {[
            {
              step: "1. ID + Biometric Liveness",
              status: kycVerified ? "Verified" : store.kyc.status.replace("_", " "),
              done: kycVerified,
              href: "#kyc-steps",
            },
            {
              step: "2. Proof of Address (<90d)",
              status: store.kyc.addressVerified ? "Address Matched" : "Upload Required",
              done: store.kyc.addressVerified,
              href: "#kyc-steps",
            },
            {
              step: "3. Tax Form & Funded Agreement",
              status: taxSigned && agreementSigned ? "Signed & Filed" : "Action Needed",
              done: taxSigned && agreementSigned,
              href: taxSigned ? "/evaluation-passed" : "/tax-residency",
            },
          ].map((item) => (
            <div
              key={item.step}
              className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-xs ${
                item.done
                  ? "border-emerald-500/35 bg-emerald-500/[0.05]"
                  : "border-border bg-card"
              }`}
            >
              <div className="flex items-start gap-2">
                {item.done ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <div>
                  <div className="font-semibold text-foreground">{item.step}</div>
                  <div className="text-[11px] text-muted-foreground capitalize">{item.status}</div>
                </div>
              </div>
              {item.href.startsWith("/") ? (
                <Link href={item.href} className="shrink-0 font-medium text-primary hover:underline">
                  Open
                </Link>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Rejection / Action-Required Forensics Banner */}
      {store.kyc.status === "action_required" ? (
        <Card className="border-destructive/45 bg-destructive/5">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 text-xs">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-destructive">
                  <span>Verification Action Required — Re-upload Needed</span>
                  <Badge variant="outline" className="border-destructive/40 font-mono text-[10px] text-destructive">
                    Attempt {attemptCount} of 3
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  Forensics Note: Glare detected over passport MRZ zone or Proof of Address statement
                  older than 90 days. Upload sharp, uncropped scans below to re-run automated verification.
                </p>
              </div>
            </div>
            <Button size="sm" variant="destructive" onClick={() => setStep(2)}>
              Re-upload Documents
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div id="kyc-steps" className="grid max-w-3xl grid-cols-3 gap-3">
        {[
          { n: 1 as const, label: "1. Provider & Jurisdiction" },
          { n: 2 as const, label: "2. ID, PoA & Liveness" },
          { n: 3 as const, label: "3. Compliance Status" },
        ].map((s) => (
          <button
            key={s.n}
            type="button"
            onClick={() => setStep(s.n)}
            className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold ${
              step === s.n ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <Card className="max-w-3xl">
        <CardContent className="pt-6">
          {step === 1 ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Verification Provider</Label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["Sumsub", "Veriff"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setProvider(p)}
                      className={`rounded-xl border p-3 text-left transition ${
                        provider === p
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <div className="text-sm font-semibold">{p} Identity SDK</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {p === "Sumsub"
                          ? "Instant passport NFC + 3D liveness & PEP/OFAC screening (~90s)"
                          : "AI document authentication + biometric selfie match (~2 min)"}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="kyc-name">Full Legal Name (as printed on ID)</Label>
                  <Input id="kyc-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="kyc-country">Country of Residence</Label>
                  <Select value={country} onValueChange={setCountry}>
                    <SelectTrigger id="kyc-country" className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ONBOARDING_COUNTRIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {!countryCheck.allowed ? (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{countryCheck.reason}</span>
                </div>
              ) : null}
              <Button onClick={() => setStep(2)} disabled={!countryCheck.allowed}>
                Continue to {provider} Document &amp; Liveness Upload
              </Button>
            </div>
          ) : step === 2 ? (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                  <Label>Government ID Type</Label>
                  <Select
                    value={docType}
                    onValueChange={(v) => setDocType(v as KycState["documentType"])}
                  >
                    <SelectTrigger className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Passport">Passport</SelectItem>
                      <SelectItem value="National ID">National ID</SelectItem>
                      <SelectItem value="Driver License">Driver License</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="kyc-last4">Document Last 4 Digits</Label>
                  <Input
                    id="kyc-last4"
                    maxLength={4}
                    value={docLast4}
                    onChange={(e) => setDocLast4(e.target.value)}
                  />
                </div>
              </div>

              {/* Government ID Front & Back + Proof of Address Uploads */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 rounded-xl border border-dashed border-border bg-muted/20 p-3 text-xs">
                  <Label htmlFor="kyc-id-front" className="flex items-center gap-1.5 font-semibold">
                    <Upload className="h-3.5 w-3.5 text-primary" />
                    ID Front Side
                  </Label>
                  <Input
                    id="kyc-id-front"
                    type="file"
                    accept="image/*,.pdf"
                    className="h-8 text-[11px]"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setIdFrontFile(f.name);
                    }}
                  />
                  {idFrontFile ? (
                    <div className="flex items-center gap-1 truncate font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                      <FileCheck2 className="h-3 w-3 shrink-0" />
                      {idFrontFile}
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1.5 rounded-xl border border-dashed border-border bg-muted/20 p-3 text-xs">
                  <Label htmlFor="kyc-id-back" className="flex items-center gap-1.5 font-semibold">
                    <Upload className="h-3.5 w-3.5 text-primary" />
                    ID Back / MRZ
                  </Label>
                  <Input
                    id="kyc-id-back"
                    type="file"
                    accept="image/*,.pdf"
                    className="h-8 text-[11px]"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setIdBackFile(f.name);
                    }}
                  />
                  {idBackFile ? (
                    <div className="flex items-center gap-1 truncate font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                      <FileCheck2 className="h-3 w-3 shrink-0" />
                      {idBackFile}
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1.5 rounded-xl border border-dashed border-border bg-muted/20 p-3 text-xs">
                  <Label htmlFor="kyc-poa" className="flex items-center gap-1.5 font-semibold">
                    <FileText className="h-3.5 w-3.5 text-primary" />
                    Proof of Address (&lt;90d)
                  </Label>
                  <Input
                    id="kyc-poa"
                    type="file"
                    accept="image/*,.pdf"
                    className="h-8 text-[11px]"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setPoaFile(f.name);
                    }}
                  />
                  {poaFile ? (
                    <div className="flex items-center gap-1 truncate font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                      <FileCheck2 className="h-3 w-3 shrink-0" />
                      {poaFile}
                    </div>
                  ) : (
                    <div className="text-[10px] text-muted-foreground">Utility bill or bank statement</div>
                  )}
                </div>
              </div>

              {/* Interactive Biometric Liveness + Mobile QR Handoff */}
              <div className="grid gap-4 rounded-xl border border-border bg-muted/20 p-4 sm:grid-cols-12 sm:items-center">
                <div className="space-y-2 sm:col-span-8 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <Camera className="h-4 w-4 text-primary" />
                    {provider} 3D Biometric Liveness &amp; Mobile Handoff
                  </div>
                  <p className="text-muted-foreground leading-relaxed">
                    Run a 5-second facial liveness scan on this device or scan the QR code to continue seamlessly on your smartphone camera.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={livenessCompleted ? "secondary" : "default"}
                      onClick={() => {
                        setLivenessCompleted(true);
                        toast({
                          title: `${provider} Biometric Liveness Passed`,
                          description: "3D face map matched government ID photo (99.4% confidence).",
                        });
                      }}
                    >
                      {livenessCompleted ? (
                        <>
                          <CheckCircle2 className="me-1.5 h-3.5 w-3.5 text-emerald-600" />
                          Liveness Passed (99.4%)
                        </>
                      ) : (
                        <>
                          <Camera className="me-1.5 h-3.5 w-3.5" />
                          Run Biometric Liveness Check
                        </>
                      )}
                    </Button>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                      <Smartphone className="h-3 w-3" />
                      Attempt {attemptCount}/3
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-center gap-1.5 sm:col-span-4">
                  <div className="rounded-lg border border-border bg-white p-1.5">
                    <QrCodeSvg value={mobileHandoffUrl} size={96} label={`${provider} Mobile KYC QR`} />
                  </div>
                  <span className="text-[10px] font-medium text-muted-foreground">
                    Scan for Mobile Camera
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 p-3">
                <Checkbox
                  id="kyc-esign-consent"
                  checked={eSignAccepted}
                  onCheckedChange={(v) => setESignAccepted(Boolean(v))}
                />
                <Label htmlFor="kyc-esign-consent" className="text-xs leading-snug text-muted-foreground">
                  I certify all uploaded ID &amp; Proof of Address documents are genuine and e-sign the Independent Contractor &amp; AML Compliance Declaration.
                </Label>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button type="submit" disabled={!countryCheck.allowed || !eSignAccepted}>
                  <UserCheck className="me-1.5 h-4 w-4" />
                  Submit via {provider}
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-base font-semibold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-5 w-5" />
                Verification Record On File ({store.kyc.status.replace("_", " ")})
              </div>
              <p className="text-sm text-muted-foreground">
                Provider: <strong className="text-foreground">{store.kyc.provider ?? "Sumsub"}</strong> ·{" "}
                {store.kyc.fullName} · {store.kyc.documentType} (••••{store.kyc.documentLast4}) ·{" "}
                {store.kyc.country}
              </p>
              <div className="grid gap-2 text-xs sm:grid-cols-3">
                <div className="rounded-lg border bg-muted/25 p-2.5">
                  <div className="text-muted-foreground">ID Scan</div>
                  <div className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                    Front &amp; Back Cleared
                  </div>
                </div>
                <div className="rounded-lg border bg-muted/25 p-2.5">
                  <div className="text-muted-foreground">Proof of Address</div>
                  <div className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                    {store.kyc.addressVerified ? "Verified (<90d)" : "Pending"}
                  </div>
                </div>
                <div className="rounded-lg border bg-muted/25 p-2.5">
                  <div className="text-muted-foreground">Biometric Liveness</div>
                  <div className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                    {store.kyc.selfieLivenessPassed ? "3D Match Passed" : "Pending"}
                  </div>
                </div>
              </div>
              {store.kyc.agreementSignedAt ? (
                <p className="text-xs text-muted-foreground">
                  E-Signed Agreement Timestamp:{" "}
                  <span className="font-mono">{store.kyc.agreementSignedAt.slice(0, 19).replace("T", " ")} UTC</span>
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link href="/payout-eligibility">Check Payout Eligibility</Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/tax-residency">Complete Tax Residency ({store.taxResidency.formType})</Link>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function KycOnboardingPage() {
  return <VerificationPage />;
}

export function KycVerificationStatusPage() {
  return <VerificationPage />;
}

export function AccountProvisioningPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);
  const [showPwd, setShowPwd] = useState(false);

  const masterPwd = active.credentials?.masterPassword ?? `ApX#${active.loginId.slice(-4)}!Trd`;
  const investorPwd = active.credentials?.investorPassword ?? `Inv#${active.loginId.slice(-4)}!Obs`;

  const stages = [
    { label: "1. Order & Checkout Verified", detail: `${active.programName} allocation confirmed`, done: true },
    { label: "2. Account Risk Rules Applied", detail: `${active.maxDailyLossPct}% daily loss / ${active.maxDrawdownPct}% max drawdown limit`, done: true },
    { label: "3. Broker Bridge Login Allocated", detail: `${active.platform} · ${active.server}`, done: true },
    { label: "4. Credentials Ready for Trading", detail: `Login #${active.loginId} live on Equinix LD4`, done: true },
  ];

  const copyField = (label: string, val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: `${label} copied` });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Broker Account Provisioning Pipeline"
        description="Real-time MT5 / cTrader / TradeLocker bridge allocation and encrypted login delivery."
        badge={
          <Badge className="bg-emerald-600 text-white">Provisioned &amp; Live</Badge>
        }
      />

      {/* 4-Stage Pipeline */}
      <Card className="max-w-3xl">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock3 className="h-5 w-5 text-emerald-600" />
              Bridge Allocation Pipeline — {active.id}
            </CardTitle>
            <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              4 / 4 Stages Complete (100%)
            </span>
          </div>
          <Progress value={100} className="mt-2 h-2" />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-2">
            {stages.map((st) => (
              <div
                key={st.label}
                className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.04] p-3 text-xs"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <div className="font-semibold text-foreground">{st.label}</div>
                  <div className="text-[11px] text-muted-foreground">{st.detail}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Copyable Provisioned Credentials */}
          <div className="space-y-2.5 rounded-xl border border-border bg-muted/20 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-foreground">
                <KeyRound className="h-4 w-4 text-primary" />
                Provisioned {active.platform} Credentials
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setShowPwd((v) => !v)}
              >
                {showPwd ? <EyeOff className="me-1 h-3.5 w-3.5" /> : <Eye className="me-1 h-3.5 w-3.5" />}
                {showPwd ? "Hide" : "Reveal"}
              </Button>
            </div>
            {[
              { label: "Broker Server", val: active.server, secret: false },
              { label: "Login ID", val: active.loginId, secret: false },
              { label: "Master Password", val: masterPwd, secret: true },
              { label: "Investor Password", val: investorPwd, secret: true },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-2 border-t border-border/50 pt-2"
              >
                <span className="text-muted-foreground">{row.label}</span>
                <div className="flex items-center gap-2">
                  <code className="font-mono font-semibold text-foreground">
                    {row.secret && !showPwd ? "••••••••••••" : row.val}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => copyField(row.label, row.val)}
                  >
                    <Copy className="me-1 h-3 w-3" />
                    Copy
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={`/web-terminal?accountId=${encodeURIComponent(active.id)}`}>
                <Terminal className="me-1.5 h-4 w-4" />
                Launch Web Terminal
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/trading-credentials?id=${encodeURIComponent(active.id)}`}>
                Full Credentials &amp; Downloads
              </Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/dashboard">Return to Dashboard</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function EvaluationPassedPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const agreementDoc =
    store.documents.find((d) => d.kind === "agreement") ?? store.documents[0];
  const latestCert = store.documents.find((d) => d.kind === "certificate");
  const flagship =
    store.accounts.find((a) => a.phase === "funded") ?? getActiveAccount(store);
  const isSigned = agreementDoc
    ? store.signedAgreementIds.includes(agreementDoc.id)
    : false;
  const [agreeChecked, setAgreeChecked] = useState(isSigned);
  const [typedSignature, setTypedSignature] = useState(isSigned ? store.profile.fullName : "");

  const kycReady = store.kyc.status === "verified";
  const signatureMatches =
    typedSignature.trim().toLowerCase() === store.profile.fullName.trim().toLowerCase();

  const activationSteps = [
    { step: "1. Evaluation Passed", done: true, note: "Profit target & min days cleared" },
    { step: "2. KYC & Tax Verified", done: kycReady && store.taxResidency.status === "signed", note: `${store.kyc.status} · ${store.taxResidency.formType}` },
    { step: "3. Funded Agreement Signed", done: isSigned, note: isSigned ? "Counter-signed" : "Signature required" },
    { step: "4. Live Credentials Issued", done: isSigned && kycReady, note: flagship.loginId },
  ];

  const handleSign = () => {
    if (!agreementDoc || !agreeChecked) return;
    if (!signatureMatches) {
      toast({
        title: "Legal signature mismatch",
        description: `Type your exact legal name "${store.profile.fullName}" to execute the Funded Contract.`,
        variant: "destructive",
      });
      return;
    }
    signFundedAgreement(agreementDoc.id);
    toast({
      title: "Funded Trader Agreement Signed",
      description: `Counter-signed by ${typedSignature.trim()} on ${new Date().toISOString().slice(0, 10)}. Live payouts & scaling enabled.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Evaluation Passed — Funded Activation"
        description="Complete your 4-step funded activation, review your evaluation performance, and e-sign the Funded Trader Services Agreement."
      />

      {/* 4-Step Funded Activation Stepper */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {activationSteps.map((s) => (
          <Card
            key={s.step}
            className={
              s.done ? "border-emerald-500/35 bg-emerald-500/[0.04]" : "border-border/80"
            }
          >
            <CardContent className="flex items-start gap-2.5 p-3.5 text-xs">
              {s.done ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <div>
                <div className="font-semibold text-foreground">{s.step}</div>
                <div className="text-[11px] text-muted-foreground capitalize">{s.note}</div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Fee Refundable Callout */}
      <Card className="border-primary/35 bg-primary/[0.04]">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 text-xs">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div>
              <div className="font-semibold text-foreground">
                100% Evaluation Fee Refundable on Your First Funded Payout
              </div>
              <p className="text-muted-foreground">
                Your original challenge registration fee is automatically bundled and credited back alongside your first approved funded profit split.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button size="sm" asChild>
              <Link href="/funded-agreement">Contract E-Sign &amp; W-9/W-8BEN Gate</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/payout-eligibility">Inspect Payout Checklist</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-emerald-500/40 bg-emerald-500/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Award className="h-5 w-5 text-emerald-600" />
              Congratulations — Evaluation Target Achieved
            </CardTitle>
            <CardDescription>
              {latestCert
                ? `${latestCert.title} (${latestCert.refCode})`
                : "Your funded agreement and live credentials are ready."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Passed Evaluation Stats Summary */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border border-border/70 bg-background/80 p-3">
                <div className="text-muted-foreground">Allocated Capital</div>
                <div className="mt-0.5 font-mono text-base font-bold text-foreground">
                  {formatUsd(flagship.startingBalance)}
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-background/80 p-3">
                <div className="text-muted-foreground">Initial Profit Split</div>
                <div className="mt-0.5 font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                  {flagship.profitSplitPct}% / {100 - flagship.profitSplitPct}%
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-background/80 p-3">
                <div className="text-muted-foreground">Qualifying Days</div>
                <div className="mt-0.5 font-mono font-semibold text-foreground">
                  {flagship.tradingDaysCompleted} / {flagship.minTradingDays} min cleared
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-background/80 p-3">
                <div className="text-muted-foreground">Risk Integrity</div>
                <div className="mt-0.5 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  0 Violations
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-border/70 bg-background/70 p-3 text-xs text-muted-foreground">
              Issued to <strong className="text-foreground">{store.profile.fullName}</strong> ({store.profile.traderId}). Your updated account phase and login credentials are synced in the Trading Accounts hub.
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/verification">Confirm KYC Status</Link>
              </Button>
              {latestCert ? (
                <Button variant="outline" asChild>
                  <Link href={`/document-viewer?id=${latestCert.id}`}>Open Official Certificate</Link>
                </Button>
              ) : (
                <Button variant="outline" asChild>
                  <Link href="/certificates">View Certificates</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {agreementDoc ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{agreementDoc.title}</CardTitle>
              <CardDescription>{agreementDoc.subtitle} · Ref {agreementDoc.refCode}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Scrollable Contract Viewer */}
              <div className="max-h-44 overflow-y-auto rounded-lg border border-border bg-muted/20 p-3.5 text-xs leading-relaxed text-muted-foreground space-y-2">
                <p className="font-semibold text-foreground">
                  APEX MARKETS FUNDED TRADER SERVICES AGREEMENT (v3.2)
                </p>
                <p>
                  1. <strong>Independent Contractor Relationship:</strong> Trader ({store.profile.fullName},
                  ID {store.profile.traderId}) provides simulated market execution signals as an
                  independent contractor and is solely responsible for personal tax obligations in{" "}
                  {store.profile.country}.
                </p>
                <p>
                  2. <strong>Profit Split &amp; Fee Refund:</strong> Qualified net profits settle on
                  a {flagship.profitSplitPct}% trader split to verified payout rails, with 100% of
                  the initial evaluation fee refunded upon first approved withdrawal.
                </p>
                <p>
                  3. <strong>Risk &amp; News Compliance:</strong> Daily equity loss ({flagship.maxDailyLossPct}%)
                  and maximum drawdown ({flagship.maxDrawdownPct}%) are monitored continuously.
                  Funded executions are restricted ±5 minutes around Tier-1 red-folder news releases.
                </p>
                <p>
                  4. <strong>Prohibited Practices:</strong> Latency arbitrage, cross-account group
                  hedging, and third-party account management void payout eligibility.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="funded-typed-sig" className="text-xs">
                  Typed Legal Signature (enter &ldquo;{store.profile.fullName}&rdquo;)
                </Label>
                <Input
                  id="funded-typed-sig"
                  value={typedSignature}
                  disabled={isSigned}
                  onChange={(e) => setTypedSignature(e.target.value)}
                  placeholder={store.profile.fullName}
                  className="font-serif italic"
                />
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="eval-sign-agree"
                  checked={agreeChecked}
                  disabled={isSigned}
                  onCheckedChange={(v) => setAgreeChecked(Boolean(v))}
                />
                <Label htmlFor="eval-sign-agree" className="text-xs">
                  I accept the Funded Trader Services Agreement ({agreementDoc.refCode})
                </Label>
              </div>
              {isSigned ? (
                <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  Agreement Executed &amp; Archived in Vault
                </div>
              ) : (
                <Button size="sm" disabled={!agreeChecked || !signatureMatches} onClick={handleSign}>
                  <PenLine className="me-1.5 h-4 w-4" />
                  Sign Funded Trader Agreement
                </Button>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

export function AccountBreachPage() {
  const store = useTraderStore();
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();

  const breachedAccounts = useMemo(
    () => store.accounts.filter((a) => a.status === "breached"),
    [store.accounts],
  );
  const paramAccountId = params.get("accountId") ?? params.get("id");
  const initialBreachedId =
    (paramAccountId && store.accounts.some((a) => a.id === paramAccountId)
      ? paramAccountId
      : breachedAccounts[0]?.id) ?? getActiveAccount(store).id;

  const [selectedBreachId, setSelectedBreachId] = useState(initialBreachedId);
  const breached =
    store.accounts.find((a) => a.id === selectedBreachId) ??
    breachedAccounts[0] ??
    getActiveAccount(store);
  const forensics = breached.breachForensics;

  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeNote, setDisputeNote] = useState("");
  const [evidenceFile, setEvidenceFile] = useState("");

  const accountAppeals = store.appeals.filter(
    (a) => a.accountId === breached.id && a.kind === "breach-dispute",
  );
  const latestAppeal = accountAppeals[0] ?? null;

  // Dynamic repurchase plan matching breached account size
  const matchingCatalogPlan = useMemo(() => {
    const exact = CHALLENGE_CATALOG.find(
      (c) => c.accountSizeUsd === breached.startingBalance && c.model === "2-Step Evaluation",
    );
    return (
      exact ??
      CHALLENGE_CATALOG.find((c) => c.accountSizeUsd === breached.startingBalance) ??
      CHALLENGE_CATALOG[2]
    );
  }, [breached.startingBalance]);

  const freshPriceUsd = matchingCatalogPlan.priceUsd;
  const discountedResetPriceUsd = Math.round(freshPriceUsd * 0.8);
  const freshWithPromoUsd = Math.round(freshPriceUsd * 0.9);

  // Breach Equity-vs-Floor Mini-Chart computation
  const breachChart = useMemo(() => {
    const points = breached.equitySeries.length > 0
      ? breached.equitySeries
      : [{ day: "Start", equity: breached.startingBalance, balance: breached.startingBalance }];
    const floorUsd = forensics
      ? forensics.dailyStartEquityUsd * (1 - breached.maxDailyLossPct / 100)
      : breached.startingBalance * (1 - breached.maxDrawdownPct / 100);
    const vals = [...points.map((p) => p.equity), floorUsd];
    const minV = Math.min(...vals) - breached.startingBalance * 0.01;
    const maxV = Math.max(...vals) + breached.startingBalance * 0.01;
    const span = Math.max(1, maxV - minV);
    const w = 440;
    const h = 110;
    const padX = 14;
    const padY = 12;
    const polyline = points
      .map((p, i) => {
        const x = padX + (points.length > 1 ? (i / (points.length - 1)) * (w - padX * 2) : 0);
        const y = padY + (1 - (p.equity - minV) / span) * (h - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    const floorY = padY + (1 - (floorUsd - minV) / span) * (h - padY * 2);
    return { w, h, padX, polyline, floorY, floorUsd, points };
  }, [breached, forensics]);

  const handleResetCheckout = () => {
    router.push(
      `/checkout?mode=reset&accountId=${encodeURIComponent(breached.id)}&promo=RESET20`,
    );
  };

  const handleDownloadForensicJson = () => {
    const payload = {
      exportedAtUtc: new Date().toISOString(),
      traderId: store.profile.traderId,
      accountId: breached.id,
      programName: breached.programName,
      platform: breached.platform,
      server: breached.server,
      loginId: breached.loginId,
      breachReason: breached.breachReason,
      forensics: forensics ?? null,
      equitySeries: breached.equitySeries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `breach-forensics-${breached.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: "Forensic report exported",
      description: `Saved breach-forensics-${breached.id}.json`,
    });
  };

  const handleSubmitDispute = (e: React.FormEvent) => {
    e.preventDefault();
    if (disputeNote.trim().length < 10) {
      toast({
        title: "Add dispute details",
        description: "Explain why you believe the execution or risk calculation should be reviewed (min 10 chars).",
        variant: "destructive",
      });
      return;
    }
    const reasonWithFile = evidenceFile
      ? `${disputeNote.trim()} [Attached Evidence: ${evidenceFile}]`
      : disputeNote.trim();
    const appeal = submitBreachOrOutageAppeal({
      accountId: breached.id,
      kind: "breach-dispute",
      symbol: forensics?.causingTrade.symbol,
      affectedTradeIds: forensics?.causingTrade.ticketId
        ? [forensics.causingTrade.ticketId]
        : [],
      reason: reasonWithFile,
    });
    setDisputeOpen(false);
    setDisputeNote("");
    setEvidenceFile("");
    toast({
      title: `Breach Appeal ${appeal.id} Filed`,
      description: "Routed to Risk Forensics Queue (24h review SLA) with trade telemetry attached.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Breach Forensics Report · ${breached.id}`}
        description="Exact rule violated, UTC timestamp, equity-vs-floor telemetry, and causing trade audit log."
        badge={
          <Badge variant="destructive" className="uppercase">
            {forensics?.ruleCode.replace(/_/g, " ") ?? "HARD BREACH"}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {breachedAccounts.length > 1 ? (
              <Select value={breached.id} onValueChange={setSelectedBreachId}>
                <SelectTrigger className="h-8 w-52 text-xs" aria-label="Select breached account">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {breachedAccounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.id} · {acc.programName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Button variant="outline" size="sm" onClick={handleDownloadForensicJson}>
              <Download className="me-1.5 h-3.5 w-3.5" />
              Export Forensic JSON
            </Button>
          </div>
        }
      />

      <Card className="border-destructive/40 bg-destructive/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-destructive">
            <AlertTriangle className="h-5 w-5" />
            {forensics?.ruleName ?? "Drawdown Guardrail Triggered"}
          </CardTitle>
          <CardDescription>
            {breached.breachReason ?? "Drawdown threshold crossed during live trading."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {forensics ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted-foreground">Breach Timestamp (UTC)</div>
                <div className="mt-1 font-mono text-xs font-semibold tabular-nums">
                  {forensics.occurredAtUtc.replace("T", " ").replace("Z", " UTC")}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">{forensics.ruleVersion}</div>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted-foreground">Rule Threshold</div>
                <div className="mt-1 font-mono text-xs font-semibold tabular-nums">
                  {forensics.thresholdLabel}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  Daily Start: {formatUsd(forensics.dailyStartEquityUsd)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted-foreground">Actual Recorded</div>
                <div className="mt-1 font-mono text-xs font-semibold text-destructive tabular-nums">
                  {forensics.actualValueLabel}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  Equity at Breach: {formatUsd(forensics.equityAtBreachUsd)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="text-[11px] font-medium text-muted-foreground">Excess Over Limit</div>
                <div className="mt-1 font-mono text-sm font-bold text-destructive tabular-nums">
                  {formatUsd(forensics.breachDeltaUsd)}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {breached.platform} Login #{breached.loginId}
                </div>
              </div>
            </div>
          ) : null}

          {/* Equity vs Breach Floor Mini-Chart + Pricing Comparison */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-border bg-background p-3.5 lg:col-span-6 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">Equity vs. Hard Breach Floor</span>
                <span className="font-mono text-[11px] text-destructive">
                  Floor: {formatUsd(Math.round(breachChart.floorUsd))}
                </span>
              </div>
              <svg
                viewBox={`0 0 ${breachChart.w} ${breachChart.h}`}
                className="h-28 w-full overflow-visible"
                role="img"
                aria-label="Breach equity versus hard floor chart"
              >
                <line
                  x1={breachChart.padX}
                  y1={breachChart.floorY}
                  x2={breachChart.w - breachChart.padX}
                  y2={breachChart.floorY}
                  stroke="#ef4444"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <polyline
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={breachChart.polyline}
                />
              </svg>
              <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                <span>{breachChart.points[0]?.day}</span>
                <span>Breach Equity: {formatUsd(breached.equity)}</span>
                <span>{breachChart.points[breachChart.points.length - 1]?.day}</span>
              </div>
            </div>

            {/* Discounted Reset vs Fresh Challenge Pricing Breakdown */}
            <div className="rounded-xl border border-border bg-background p-3.5 lg:col-span-6 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Recovery Pricing ({matchingCatalogPlan.name})
                </span>
                <Badge variant="outline" className="border-amber-500/40 font-mono text-[10px] text-amber-700 dark:text-amber-300">
                  <Clock className="me-1 h-3 w-3" />
                  6d 23h Offer Window
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-primary/35 bg-primary/5 p-2.5">
                  <div className="text-[11px] text-muted-foreground">Discounted Reset (-20%)</div>
                  <div className="mt-0.5 flex items-baseline gap-1.5">
                    <span className="font-mono text-base font-bold text-primary">
                      {formatUsd(discountedResetPriceUsd)}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground line-through">
                      {formatUsd(freshPriceUsd)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-muted-foreground">
                    Keeps login #{breached.loginId} · Code RESET20
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-2.5">
                  <div className="text-[11px] text-muted-foreground">Fresh Challenge (-10%)</div>
                  <div className="mt-0.5 flex items-baseline gap-1.5">
                    <span className="font-mono text-base font-bold text-foreground">
                      {formatUsd(freshWithPromoUsd)}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground line-through">
                      {formatUsd(freshPriceUsd)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-muted-foreground">
                    New login &amp; platform · Code APEX10
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={handleResetCheckout}>
              <RotateCcw className="me-1.5 h-4 w-4" />
              Reset Account Now ({formatUsd(discountedResetPriceUsd)})
            </Button>
            <Button variant="outline" asChild>
              <Link
                href={`/checkout?plan=${encodeURIComponent(matchingCatalogPlan.id)}&promo=APEX10`}
              >
                Repurchase {matchingCatalogPlan.name} ({formatUsd(freshWithPromoUsd)})
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDisputeOpen((v) => !v)}
            >
              <MessageSquareWarning className="me-1.5 h-4 w-4" />
              Dispute Breach Decision
            </Button>
            <Button variant="outline" asChild>
              <Link href="/outage-claim">File Outage Claim</Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/risk-consultation">Book Free Risk Desk Review</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {latestAppeal ? (
        <Card
          className={
            latestAppeal.status === "accepted"
              ? "border-emerald-500/40 bg-emerald-500/5"
              : latestAppeal.status === "rejected"
                ? "border-destructive/40 bg-destructive/5"
                : "border-amber-500/40 bg-amber-500/5"
          }
        >
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 font-medium">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                <span>
                  Breach Appeal <span className="font-mono font-bold">{latestAppeal.id}</span>
                </span>
                <Badge
                  variant={
                    latestAppeal.status === "accepted"
                      ? "default"
                      : latestAppeal.status === "rejected"
                        ? "destructive"
                        : "secondary"
                  }
                  className="uppercase"
                >
                  {latestAppeal.status}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {latestAppeal.decisionNote ?? latestAppeal.reason}
              </p>
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link href="/outage-claim">View Appeals Ledger</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {disputeOpen ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Submit Forensic Breach Appeal</CardTitle>
                <CardDescription>
                  Ticket {forensics?.causingTrade.ticketId ?? breached.id} and bridge tick logs are automatically attached for our Risk Desk.
                </CardDescription>
              </div>
              <Badge variant="secondary" className="font-mono text-[11px]">
                24-Hour Risk Desk SLA
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitDispute} className="space-y-3">
              <Textarea
                rows={3}
                placeholder="Describe any liquidity provider spike, stop-loss slippage, or calculation discrepancy you want reviewed..."
                value={disputeNote}
                onChange={(e) => setDisputeNote(e.target.value)}
              />
              <div className="space-y-1.5">
                <Label htmlFor="breach-evidence" className="text-xs">
                  Attach Supporting Evidence (MT5 Journal Log / Chart Screenshot)
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="breach-evidence"
                    type="file"
                    accept="image/*,.pdf,.log,.txt,.csv"
                    className="max-w-sm text-xs"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      setEvidenceFile(f ? f.name : "");
                    }}
                  />
                  {evidenceFile ? (
                    <Badge variant="outline" className="font-mono text-[10px]">
                      <Paperclip className="me-1 h-3 w-3" />
                      {evidenceFile}
                    </Badge>
                  ) : null}
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm">
                  Submit Appeal Ticket (24h SLA)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setDisputeOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {forensics ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileWarning className="h-4 w-4 text-destructive" />
                Exact Causing Trade ({forensics.causingTrade.ticketId})
              </CardTitle>
              <CardDescription>
                Order execution snapshot captured at hard-breach liquidation.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <div className="rounded-lg border border-border p-2.5">
                  <div className="text-muted-foreground">Instrument</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold">
                    {forensics.causingTrade.symbol} · {forensics.causingTrade.side}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-2.5">
                  <div className="text-muted-foreground">Volume / Duration</div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                    {forensics.causingTrade.lots.toFixed(2)} lots · {forensics.causingTrade.durationSec}s
                  </div>
                </div>
                <div className="rounded-lg border border-border p-2.5">
                  <div className="text-muted-foreground">Realized P&amp;L</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-destructive tabular-nums">
                    {formatUsd(forensics.causingTrade.realizedPnlUsd)}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-2.5">
                  <div className="text-muted-foreground">Entry Price</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums">
                    {forensics.causingTrade.entryPrice.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-2.5">
                  <div className="text-muted-foreground">Stop Loss</div>
                  <div className="mt-0.5 font-mono font-semibold tabular-nums">
                    {forensics.causingTrade.stopLoss.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-2.5">
                  <div className="text-muted-foreground">Exit (Liquidation)</div>
                  <div className="mt-0.5 font-mono font-semibold text-destructive tabular-nums">
                    {forensics.causingTrade.exitPrice.toFixed(2)}
                  </div>
                </div>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-foreground">
                <span className="font-semibold">Bridge Execution Note:</span>{" "}
                {forensics.causingTrade.executionNote}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Risk-Engine Audit Timeline (UTC)</CardTitle>
              <CardDescription>
                Immutable telemetry sequence from daily snapshot to account lock.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3">
                {forensics.timeline.map((stepItem, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 rounded-lg border border-border p-3 text-xs"
                  >
                    <span
                      className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                        stepItem.severity === "breach"
                          ? "bg-destructive"
                          : stepItem.severity === "warning"
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-[11px] font-semibold text-muted-foreground tabular-nums">
                        {stepItem.timeUtc}
                      </div>
                      <p className="mt-0.5 leading-relaxed text-foreground">{stepItem.event}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

export function AccountLockedPage() {
  const store = useTraderStore();
  const caseRef = `CASE-APX-${store.profile.traderId.slice(-5)}`;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Account Temporarily Locked"
        description="Compliance or risk integrity review required before new orders or payout disbursements can proceed."
        badge={
          <Badge variant="destructive" className="font-mono text-[11px]">
            HOLD · COMP-EDD-204
          </Badge>
        }
      />
      <Card className="max-w-2xl border-amber-500/40">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="h-5 w-5 text-amber-600" />
            Action Required by Risk &amp; Compliance Desk
          </CardTitle>
          <CardDescription className="font-mono text-xs">
            Case Reference: {caseRef} · Reason Code: COMP-EDD-204 (Enhanced Document Verification)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-lg border bg-muted/25 p-3">
              <div className="text-muted-foreground">Lock Reason Code</div>
              <div className="mt-0.5 font-mono font-semibold text-foreground">COMP-EDD-204</div>
            </div>
            <div className="rounded-lg border bg-muted/25 p-3">
              <div className="text-muted-foreground">Case Reference</div>
              <div className="mt-0.5 font-mono font-semibold text-foreground">{caseRef}</div>
            </div>
            <div className="rounded-lg border bg-muted/25 p-3">
              <div className="text-muted-foreground">Review SLA</div>
              <div className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                Under 12 Hours
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            Existing open positions remain protected by your server-side Stop Loss / Take Profit
            levels. Upload updated Proof of Address (&lt;90 days) or reply to your open compliance
            inquiry referencing <strong className="font-mono text-foreground">{caseRef}</strong> to
            lift the temporary hold immediately.
          </p>

          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/verification">
                <Upload className="me-1.5 h-4 w-4" />
                Upload Verification Documents
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/support">Open Compliance Ticket ({caseRef})</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
