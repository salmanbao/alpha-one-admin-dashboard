"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock3,
  FileWarning,
  Globe,
  Lock,
  MailCheck,
  MessageSquareWarning,
  PenLine,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { checkCountryEligibility, checkGlobalSanctionsMatch } from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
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
  const { toast } = useToast();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("alex.rivera@apexmarkets.io");
  const [password, setPassword] = useState("••••••••••••");

  // Sign-up flow state
  const [fullName, setFullName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [country, setCountry] = useState("United Arab Emirates");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [eSignName, setESignName] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);

  const countryCheck = checkCountryEligibility(country);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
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
      description: `Enter 6-digit code sent to ${signupEmail} (demo code: 482910).`,
    });
  };

  const handleVerifyOtp = () => {
    if (otpCode.trim().length < 6) {
      toast({
        title: "Invalid verification code",
        description: "Enter the 6-digit verification code from your inbox.",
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
      description: "Agreement archived in Document Vault. Proceed to KYC or select a challenge.",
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
              ? "Sign in to monitor evaluations, payouts, and journal analytics"
              : "Register, verify email, confirm jurisdiction eligibility, and e-sign risk terms"}
          </CardDescription>
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => setMode("signin")}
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
                Sign In to Workspace
              </Button>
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
                    {emailVerified ? "Verified" : otpSent ? "Resend" : "Send OTP"}
                  </Button>
                </div>
              </div>

              {otpSent && !emailVerified ? (
                <div className="flex items-end gap-2 rounded-lg border border-border bg-muted/30 p-3">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="signup-otp" className="text-xs">
                      6-Digit Email Code (demo: 482910)
                    </Label>
                    <Input
                      id="signup-otp"
                      maxLength={6}
                      placeholder="482910"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                    />
                  </div>
                  <Button type="button" size="sm" onClick={handleVerifyOtp}>
                    <MailCheck className="mr-1.5 h-3.5 w-3.5" />
                    Verify Email
                  </Button>
                </div>
              ) : null}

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
  const [eSignAccepted, setESignAccepted] = useState(Boolean(store.kyc.agreementSignedAt));

  const countryCheck = checkCountryEligibility(country);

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
    toast({
      title: `KYC Verification Submitted via ${provider}`,
      description: "Compliance review queued; payout gate updated.",
    });
    setStep(3);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trader Identity Verification (KYC)"
        description="Automated Sumsub / Veriff identity verification, sanctions country screening, and e-signed trader agreement."
        badge={
          <Badge variant={store.kyc.status === "verified" ? "default" : "secondary"}>
            {store.kyc.status.replace("_", " ").toUpperCase()}
          </Badge>
        }
      />

      <div className="grid max-w-2xl grid-cols-3 gap-3">
        {[
          { n: 1 as const, label: "1. Provider & Jurisdiction" },
          { n: 2 as const, label: "2. Document & E-Sign" },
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

      <Card className="max-w-2xl">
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
              {!countryCheck.allowed ? (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{countryCheck.reason}</span>
                </div>
              ) : null}
              <Button onClick={() => setStep(2)} disabled={!countryCheck.allowed}>
                Continue to {provider} Document Upload
              </Button>
            </div>
          ) : step === 2 ? (
            <form onSubmit={handleSubmit} className="space-y-4">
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
              <div className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
                {provider} liveness selfie check &amp; proof-of-address match attached for {fullName} ({country}).
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 p-3">
                <Checkbox
                  id="kyc-esign-consent"
                  checked={eSignAccepted}
                  onCheckedChange={(v) => setESignAccepted(Boolean(v))}
                />
                <Label htmlFor="kyc-esign-consent" className="text-xs leading-snug text-muted-foreground">
                  I certify all documents are genuine and e-sign the Independent Contractor &amp; AML Compliance Declaration.
                </Label>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button type="submit" disabled={!countryCheck.allowed || !eSignAccepted}>
                  <UserCheck className="mr-1.5 h-4 w-4" />
                  Submit via {provider}
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-base font-semibold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-5 w-5" />
                Verification Record On File ({store.kyc.status.replace("_", " ")})
              </div>
              <p className="text-sm text-muted-foreground">
                Provider: <strong className="text-foreground">{store.kyc.provider ?? "Sumsub"}</strong> ·{" "}
                {store.kyc.fullName} · {store.kyc.documentType} (••••{store.kyc.documentLast4}) ·{" "}
                {store.kyc.country}
              </p>
              {store.kyc.agreementSignedAt ? (
                <p className="text-xs text-muted-foreground">
                  E-Signed Agreement Timestamp:{" "}
                  <span className="font-mono">{store.kyc.agreementSignedAt.slice(0, 19).replace("T", " ")} UTC</span>
                </p>
              ) : null}
              <Button variant="outline" asChild>
                <Link href="/payout-eligibility">Check Payout Eligibility</Link>
              </Button>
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
  const active = getActiveAccount(store);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Broker Account Provisioning"
        description="Real-time MT5 / cTrader / TradeLocker bridge allocation status."
      />
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock3 className="h-5 w-5 text-primary" />
            {active.id} · {active.platform} Active
          </CardTitle>
          <CardDescription>Server {active.server} · Login #{active.loginId}</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button asChild>
            <Link href="/trading-credentials">Open Credentials</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Return to Dashboard</Link>
          </Button>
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
  const isSigned = agreementDoc
    ? store.signedAgreementIds.includes(agreementDoc.id)
    : false;
  const [agreeChecked, setAgreeChecked] = useState(isSigned);

  const handleSign = () => {
    if (!agreementDoc || !agreeChecked) return;
    signFundedAgreement(agreementDoc.id);
    toast({
      title: "Funded Trader Agreement Signed",
      description: `Counter-signed on ${new Date().toISOString().slice(0, 10)}. Live payouts & scaling enabled.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Evaluation Passed"
        description="Review your official certificate, sign the Funded Trader Services Agreement, and confirm KYC."
      />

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
              <p className="text-xs leading-relaxed text-muted-foreground">
                By counter-signing below, you confirm independent contractor status, acknowledge the ±5 minute tier-1 news blackout window on Funded accounts, and authorize profit split distributions to your verified withdrawal methods.
              </p>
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
                <Button size="sm" disabled={!agreeChecked} onClick={handleSign}>
                  <PenLine className="mr-1.5 h-4 w-4" />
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
  const { toast } = useToast();
  const breached =
    store.accounts.find((a) => a.status === "breached") ?? getActiveAccount(store);
  const forensics = breached.breachForensics;

  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeNote, setDisputeNote] = useState("");

  const accountAppeals = store.appeals.filter(
    (a) => a.accountId === breached.id && a.kind === "breach-dispute",
  );
  const latestAppeal = accountAppeals[0] ?? null;

  const handleResetCheckout = () => {
    router.push(
      `/checkout?mode=reset&accountId=${encodeURIComponent(breached.id)}&promo=RESET20`,
    );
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
    const appeal = submitBreachOrOutageAppeal({
      accountId: breached.id,
      kind: "breach-dispute",
      symbol: forensics?.causingTrade.symbol,
      affectedTradeIds: forensics?.causingTrade.ticketId
        ? [forensics.causingTrade.ticketId]
        : [],
      reason: disputeNote.trim(),
    });
    setDisputeOpen(false);
    setDisputeNote("");
    toast({
      title: `Breach Appeal ${appeal.id} Filed`,
      description: "Synced live to Prop Admin Appeals Queue with forensic trade telemetry attached.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Breach Forensics Report · ${breached.id}`}
        description="Exact rule violated, UTC timestamp, threshold vs actual equity, and causing trade audit log."
        badge={
          <Badge variant="destructive" className="uppercase">
            {forensics?.ruleCode.replace(/_/g, " ") ?? "HARD BREACH"}
          </Badge>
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
                  MT5 Login #{breached.loginId}
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button onClick={handleResetCheckout}>
              <RotateCcw className="mr-1.5 h-4 w-4" />
              Reset Account Now (-20% Reset Offer)
            </Button>
            <Button variant="outline" asChild>
              <Link href="/checkout?plan=eval-2step-25k&promo=APEX10">Repurchase Challenge (10% Off)</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDisputeOpen((v) => !v)}
            >
              <MessageSquareWarning className="mr-1.5 h-4 w-4" />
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
            <CardTitle className="text-base">Submit Forensic Breach Appeal</CardTitle>
            <CardDescription>
              Ticket {forensics?.causingTrade.ticketId ?? breached.id} and bridge tick logs are automatically attached for our Risk Desk.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitDispute} className="space-y-3">
              <Textarea
                rows={3}
                placeholder="Describe any liquidity provider spike, stop-loss slippage, or calculation discrepancy you want reviewed..."
                value={disputeNote}
                onChange={(e) => setDisputeNote(e.target.value)}
              />
              <div className="flex gap-2">
                <Button type="submit" size="sm">
                  Submit Appeal Ticket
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
  return (
    <div className="space-y-6">
      <PageHeader
        title="Account Temporarily Locked"
        description="Compliance review required before new positions can be opened."
      />
      <Card className="max-w-xl">
        <CardContent className="flex flex-col items-start gap-4 py-6">
          <div className="flex items-center gap-2 font-semibold">
            <Lock className="h-5 w-5 text-amber-600" />
            Action Required by Risk &amp; Compliance
          </div>
          <p className="text-sm text-muted-foreground">
            Please verify recent KYC documentation or reply to your open support inquiry to lift the lock.
          </p>
          <div className="flex gap-2">
            <Button asChild>
              <Link href="/verification">Review KYC</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/support">Open Support Ticket</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
