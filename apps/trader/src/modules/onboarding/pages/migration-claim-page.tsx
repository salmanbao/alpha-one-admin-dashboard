"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  CircleAlert,
  History,
  LockKeyhole,
  MailCheck,
  ShieldCheck,
  UserRoundCheck,
} from "lucide-react";
import {
  claimMigratedTraderInvite,
  findMigratedTraderInvite,
  type MigratedTraderProfile,
  useTenantMigrations,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

type ClaimStep = "review" | "verify" | "credentials" | "complete";

const subscribeToNothing = () => () => undefined;
const getClientReady = () => true;
const getServerReady = () => false;

export function MigrationClaimPage() {
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite") ?? "";
  const router = useRouter();
  const { toast } = useToast();
  const [claimedProfile, setClaimedProfile] = useState<MigratedTraderProfile>();
  const [invitationUnavailable, setInvitationUnavailable] = useState(false);
  const migrations = useTenantMigrations();
  const loaded = useSyncExternalStore(subscribeToNothing, getClientReady, getServerReady);
  const storedProfile = useMemo(
    () => (loaded ? findMigratedTraderInvite(inviteToken) : undefined),
    [inviteToken, loaded, migrations],
  );
  const profile = invitationUnavailable ? undefined : claimedProfile ?? storedProfile;
  const [step, setStep] = useState<ClaimStep>("review");
  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [dataConfirmed, setDataConfirmed] = useState(false);
  const [newPlatformTerms, setNewPlatformTerms] = useState(false);

  const verifyEmail = () => {
    if (!verificationSent) {
      setVerificationSent(true);
      toast({
        title: "Demo verification code sent",
        description: "Use 482910. No email was sent by this mock workflow.",
      });
      return;
    }
    if (verificationCode.trim() !== "482910") {
      toast({
        title: "Code did not match",
        description: "Enter the 6-digit demo code shown in this invitation flow.",
        variant: "destructive",
      });
      return;
    }
    setEmailVerified(true);
    setStep("credentials");
  };

  const completeClaim = () => {
    if (!profile || !emailVerified || !dataConfirmed || !newPlatformTerms) return;
    if (!profile.linkedToExisting && password.length < 12) {
      toast({
        title: "Choose a stronger password",
        description: "Use at least 12 characters. This mock does not store the password.",
        variant: "destructive",
      });
      return;
    }
    if (!profile.linkedToExisting && password !== passwordConfirmation) {
      toast({
        title: "Passwords do not match",
        description: "Re-enter the same password in both fields.",
        variant: "destructive",
      });
      return;
    }
    let result: ReturnType<typeof claimMigratedTraderInvite>;
    try {
      result = claimMigratedTraderInvite(inviteToken);
    } catch (error) {
      toast({
        title: "Profile could not be claimed",
        description: error instanceof Error ? error.message : "The browser could not persist demo state.",
        variant: "destructive",
      });
      return;
    }
    if (!result) {
      toast({
        title: "Invitation is no longer available",
        description: "Ask your prop firm to issue a new migration invitation.",
        variant: "destructive",
      });
      setInvitationUnavailable(true);
      return;
    }
    setClaimedProfile(result.profile);
    setStep("complete");
    setPassword("");
    setPasswordConfirmation("");
    toast({
      title: result.status === "already-claimed"
        ? "Invitation already claimed"
        : profile.linkedToExisting
          ? "Legacy history linked"
          : "Migration profile claimed",
      description: profile.linkedToExisting
        ? "The read-only legacy history is linked to your existing demo identity."
        : "The demo invitation is now linked to this trader profile.",
    });
  };

  if (!loaded) {
    return <div className="mx-auto max-w-3xl p-4"><Card><CardContent className="py-12 text-center text-sm text-muted-foreground">Loading your invitation…</CardContent></Card></div>;
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl p-4">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto rounded-full bg-destructive/10 p-3"><CircleAlert className="h-6 w-6 text-destructive" /></div>
            <CardTitle>Migration invitation unavailable</CardTitle>
            <CardDescription>This link may be invalid, rolled back, or already removed by the firm.</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button onClick={() => router.push("/login")}>Go to trader sign in</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (profile.inviteStatus === "claimed" || step === "complete") {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto rounded-full bg-emerald-500/10 p-3"><CheckCircle2 className="h-7 w-7 text-emerald-600" /></div>
            <CardTitle>{profile.linkedToExisting ? "Legacy history linked" : "Migration profile claimed"}</CardTitle>
            <CardDescription>
              {profile.linkedToExisting
                ? `${profile.fullName}, your ${profile.sourceProvider} history is linked to your existing demo identity.`
                : `${profile.fullName}, your profile from ${profile.sourceProvider} is linked to this demo tenant.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border bg-muted/30 p-4 text-sm">
            <p className="font-medium">{profile.linkedToExisting ? "Your demo history link has been recorded." : "Your demo profile claim has been recorded."}</p>
              <p className="mt-1 text-muted-foreground">
              This mock flow does not create an authenticated identity{profile.linkedToExisting ? " or a new account" : " or store the password you entered"}. In production, the firm’s identity service must complete account activation. Legacy account data below remains read-only.
              </p>
            </div>
            <Button className="w-full" onClick={() => router.push("/login")}>Return to demo sign in</Button>
          </CardContent>
        </Card>
        <LegacyHistory profile={profile} />
      </div>
    );
  }

  const currentStepIndex = step === "review" ? 0 : step === "verify" ? 1 : 2;
  const steps = profile.linkedToExisting
    ? ["Review profile", "Verify email", "Confirm link"]
    : ["Review profile", "Verify email", "Create credentials"];

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto rounded-full bg-primary/10 p-3"><UserRoundCheck className="h-7 w-7 text-primary" /></div>
          <CardTitle className="text-2xl">{profile.linkedToExisting ? "Link your legacy history" : "Claim your migrated trader profile"}</CardTitle>
          <CardDescription>
                {profile.linkedToExisting
                  ? `Your firm matched this ${profile.sourceProvider} profile to an existing platform identity. Review the history and verify your email to link it without creating a duplicate account.`
                  : `${profile.sourceProvider} data is being moved to your prop firm’s new platform. Review what will be carried forward before you activate your identity.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-6 grid grid-cols-3 gap-2">
            {steps.map((label, index) => (
              <div key={label} className={`rounded-md border px-3 py-2 text-center text-xs ${index === currentStepIndex ? "border-primary bg-primary/5 font-semibold text-primary" : index < currentStepIndex ? "border-emerald-500/40 text-emerald-700" : "text-muted-foreground"}`}>
                {index < currentStepIndex ? "✓ " : `${index + 1}. `}{label}
              </div>
            ))}
          </div>

          {step === "review" && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border p-4"><p className="text-xs text-muted-foreground">Trader name</p><p className="mt-1 font-medium">{profile.fullName}</p></div>
                <div className="rounded-lg border p-4"><p className="text-xs text-muted-foreground">Invitation email</p><p className="mt-1 font-medium">{profile.email}</p></div>
                <div className="rounded-lg border p-4"><p className="text-xs text-muted-foreground">Country</p><p className="mt-1 font-medium">{profile.country}</p></div>
                <div className="rounded-lg border p-4"><p className="text-xs text-muted-foreground">Current challenge phase</p><p className="mt-1 font-medium">{profile.challengePhase.replace("-", " ")}</p></div>
              </div>
              <LegacyHistory profile={profile} />
              <div className="space-y-3 rounded-lg border p-4">
                <p className="font-medium">Before you continue</p>
                <label className="flex items-start gap-3 text-sm">
                  <Checkbox checked={dataConfirmed} onCheckedChange={(checked) => setDataConfirmed(checked === true)} />
                  <span>I confirm this profile and the legacy history shown above belong to me. I will report discrepancies to my firm before accepting.</span>
                </label>
                <label className="flex items-start gap-3 text-sm">
                  <Checkbox checked={newPlatformTerms} onCheckedChange={(checked) => setNewPlatformTerms(checked === true)} />
                  <span>{profile.linkedToExisting
                    ? "I understand this will attach read-only history to my existing identity; legacy KYC documents, passwords, broker credentials, and open positions are not transferred."
                    : "I understand legacy KYC documents, passwords, broker credentials, and open positions are not transferred."}</span>
                </label>
              </div>
              <div className="flex justify-end">
                <Button disabled={!dataConfirmed || !newPlatformTerms} onClick={() => setStep("verify")}>Continue to email verification</Button>
              </div>
            </div>
          )}

          {step === "verify" && (
            <div className="mx-auto max-w-lg space-y-4">
              <div className="rounded-lg border p-4">
                <div className="flex items-center gap-2 font-medium"><MailCheck className="h-4 w-4 text-primary" /> Verify {profile.email}</div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Confirm you control the invited address. The demo sends no email; it displays a test code in this screen.
                </p>
              </div>
              {verificationSent && (
                <div className="space-y-2">
                  <Label htmlFor="migration-code">6-digit verification code</Label>
                  <Input id="migration-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={verificationCode} onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, ""))} />
                  <p className="text-xs text-muted-foreground">Demo code: <code>482910</code></p>
                </div>
              )}
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => setStep("review")}>Back</Button>
                <Button onClick={verifyEmail}>{verificationSent ? "Verify email" : "Send demo code"}</Button>
              </div>
            </div>
          )}

          {step === "credentials" && (
            <div className="mx-auto max-w-lg space-y-4">
              {profile.linkedToExisting ? (
                <>
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/60 p-4 text-sm dark:bg-emerald-950/20">
                    <p className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Email verified</p>
                    <p className="mt-1 text-muted-foreground">No new account or password will be created. Confirm to attach the reviewed, read-only legacy history to your existing identity.</p>
                  </div>
                  <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                    <Checkbox checked={newPlatformTerms} onCheckedChange={(checked) => setNewPlatformTerms(checked === true)} />
                    <span>I confirm this history belongs to me and should be linked to my existing platform identity.</span>
                  </label>
                  <div className="flex justify-between">
                    <Button variant="ghost" onClick={() => setStep("verify")}>Back</Button>
                    <Button disabled={!newPlatformTerms} onClick={completeClaim}><UserRoundCheck className="mr-2 h-4 w-4" /> Link legacy history</Button>
                  </div>
                </>
              ) : (
                <>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/60 p-4 text-sm dark:bg-emerald-950/20">
                <p className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Email verified</p>
                <p className="mt-1 text-muted-foreground">Create a new platform password. The source provider’s credentials are never reused.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="migration-password">New password</Label>
                <Input id="migration-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
                <p className="text-xs text-muted-foreground">At least 12 characters. This mock validates the choice in memory only; no password is stored or authenticated.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="migration-password-confirm">Confirm new password</Label>
                <Input id="migration-password-confirm" type="password" autoComplete="new-password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} />
              </div>
              <div className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                <Checkbox checked={newPlatformTerms} onCheckedChange={(checked) => setNewPlatformTerms(checked === true)} />
                <span>I confirm my profile and acknowledge historical records remain read-only until my firm provisions new platform accounts.</span>
              </div>
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => setStep("verify")}>Back</Button>
                <Button onClick={completeClaim}><LockKeyhole className="mr-2 h-4 w-4" /> Claim profile</Button>
              </div>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function LegacyHistory({ profile }: { profile: MigratedTraderProfile }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4" /> Legacy history</CardTitle>
        <CardDescription>
          Imported from {profile.sourceProvider}. Read-only snapshot; not a new trading account.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
          <span>Legacy KYC metadata</span>
          <Badge variant="secondary">{profile.legacyKycStatus}</Badge>
        </div>
        {!profile.legacyAccounts.length ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No legacy account snapshots were included in this migration.</p>
        ) : (
          <div className="space-y-2">
            {profile.legacyAccounts.map((account) => (
              <div key={`${profile.id}-${account.externalId}`} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><p className="font-medium">{account.externalId}</p><p className="text-xs text-muted-foreground">{account.platform} · {account.phase} · {account.status}</p></div>
                  <Badge variant="outline">Read only</Badge>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div><p className="text-xs text-muted-foreground">Balance</p><p>{account.balance === null ? "—" : formatLegacyMoney(account.balance, account.currency)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Equity</p><p>{account.equity === null ? "—" : formatLegacyMoney(account.equity, account.currency)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Closed trades</p><p>{account.closedTrades ?? "—"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Historical P&L</p><p>{account.totalPnl === null ? "—" : formatLegacyMoney(account.totalPnl, account.currency)}</p></div>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" /> KYC status is informational only. Your firm may require fresh verification before new trading activity.</p>
      </CardContent>
    </Card>
  );
}

function formatLegacyMoney(value: number, currency: string): string {
  return `${currency} ${value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
