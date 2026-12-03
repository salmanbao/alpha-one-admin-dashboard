"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock3,
  Lock,
  PenLine,
  RotateCcw,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  getActiveAccount,
  resetBreachedAccount,
  signFundedAgreement,
  submitKycVerification,
  useTraderStore,
  type KycState,
} from "@/lib/trader-store";
import { PageHeader } from "@/components/trader/shared";

export function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [email, setEmail] = useState("alex.rivera@apexmarkets.io");
  const [password, setPassword] = useState("••••••••••••");

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    toast({ title: "Signed in to Apex Markets Trader Portal" });
    router.push("/dashboard");
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-primary font-serif text-lg font-bold text-primary-foreground">
            A
          </div>
          <CardTitle className="text-2xl">Apex Markets Trader Portal</CardTitle>
          <CardDescription>Sign in to monitor evaluations, payouts, and journal analytics</CardDescription>
        </CardHeader>
        <CardContent>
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
              <Label htmlFor="login-pass">Password</Label>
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
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function VerificationPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fullName, setFullName] = useState(store.kyc.fullName);
  const [country, setCountry] = useState(store.kyc.country);
  const [docType, setDocType] = useState<KycState["documentType"]>(store.kyc.documentType);
  const [docLast4, setDocLast4] = useState(store.kyc.documentLast4);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitKycVerification({
      fullName,
      country,
      documentType: docType,
      documentLast4: docLast4,
      addressVerified: true,
      selfieLivenessPassed: true,
    });
    toast({
      title: "KYC Verification Submitted",
      description: "Compliance review queued; payout gate updated.",
    });
    setStep(3);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trader Identity Verification (KYC)"
        description="Unified multi-step identity, proof-of-address, and liveness verification required prior to your first funded payout."
        badge={
          <Badge variant={store.kyc.status === "verified" ? "default" : "secondary"}>
            {store.kyc.status.replace("_", " ").toUpperCase()}
          </Badge>
        }
      />

      <div className="grid max-w-2xl grid-cols-3 gap-3">
        {[
          { n: 1 as const, label: "1. Identity Details" },
          { n: 2 as const, label: "2. Document & Liveness" },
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
              <div className="space-y-1.5">
                <Label htmlFor="kyc-name">Full Legal Name (as printed on ID)</Label>
                <Input id="kyc-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="kyc-country">Country of Residence</Label>
                <Input id="kyc-country" value={country} onChange={(e) => setCountry(e.target.value)} />
              </div>
              <Button onClick={() => setStep(2)}>Continue to Document Upload</Button>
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
                Liveness selfie check &amp; utility bill address match attached for {fullName}.
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button type="submit">
                  <UserCheck className="mr-1.5 h-4 w-4" />
                  Submit KYC Verification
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
                {store.kyc.fullName} · {store.kyc.documentType} (••••{store.kyc.documentLast4}) ·{" "}
                {store.kyc.country}
              </p>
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

  const handleReset = () => {
    const refreshed = resetBreachedAccount(breached.id);
    if (!refreshed) return;
    toast({
      title: `Account ${refreshed.id} Reset Completed`,
      description: "Phase 1 balance and drawdown limits restored.",
    });
    router.push(`/account-detail?id=${refreshed.id}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Account Breach Report · ${breached.id}`}
        description="Automated risk-engine incident summary and recovery options."
      />
      <Card className="border-destructive/40 bg-destructive/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-destructive">
            <AlertTriangle className="h-5 w-5" />
            Drawdown Guardrail Triggered
          </CardTitle>
          <CardDescription>
            {breached.breachReason ?? "Drawdown threshold crossed during live trading."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button onClick={handleReset}>
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Reset Account Now (-10% Demo Reset)
          </Button>
          <Button variant="outline" asChild>
            <Link href="/marketplace">Start New Challenge (10% Reset Discount)</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/risk-consultation">Book Free Risk Desk Review</Link>
          </Button>
        </CardContent>
      </Card>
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
