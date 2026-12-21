"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { createSupportTicket } from "@/lib/trader-store";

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

  // Report Discrepancy Modal
  const [discrepancyOpen, setDiscrepancyOpen] = useState(false);
  const [discrepancyDetails, setDiscrepancyDetails] = useState("");

  const verifyEmail = () => {
    if (!verificationSent) {
      setVerificationSent(true);
      toast({
        title: "Verification code dispatched",
        description: `A 6-digit confirmation code was sent to ${profile?.email ?? "your invited email"}.`,
      });
      return;
    }
    if (!/^\d{6}$/.test(verificationCode.trim())) {
      toast({
        title: "Code did not match",
        description: "Enter the 6-digit verification code sent to your invited address.",
        variant: "destructive",
      });
      return;
    }
    setEmailVerified(true);
    setStep("credentials");
  };

  const handleReportDiscrepancy = (e: React.FormEvent) => {
    e.preventDefault();
    if (discrepancyDetails.trim().length < 10) {
      toast({
        title: "Provide discrepancy details",
        description: "Describe which migrated account balance, phase, or history field needs correction.",
        variant: "destructive",
      });
      return;
    }
    const created = createSupportTicket({
      subject: `Migration Discrepancy Report · Invite ${inviteToken || profile?.id || "N/A"}`,
      category: "KYC & Billing",
      priority: "high",
      body: `Migration Invite Token: ${inviteToken || "N/A"}\nSource Provider: ${profile?.sourceProvider ?? "Legacy Provider"}\nTrader: ${profile?.fullName ?? "Unknown"} (${profile?.email ?? ""})\n\nDiscrepancy Reported:\n${discrepancyDetails.trim()}`,
    });
    setDiscrepancyOpen(false);
    setDiscrepancyDetails("");
    toast({
      title: `Discrepancy ticket ${created.id} opened`,
      description: "Our Migration Operations Desk will audit your legacy snapshot before activation.",
    });
  };

  const completeClaim = () => {
    if (!profile || !emailVerified || !dataConfirmed || !newPlatformTerms) return;
    if (!profile.linkedToExisting && password.length < 12) {
      toast({
        title: "Choose a stronger password",
        description: "Use at least 12 characters with mixed letters and numbers.",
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
        description: error instanceof Error ? error.message : "Could not persist migration state.",
        variant: "destructive",
      });
      return;
    }
    if (!result) {
      toast({
        title: "Invitation is no longer available",
        description: "Contact support to issue a fresh migration invitation.",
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
      title:
        result.status === "already-claimed"
          ? "Invitation already claimed"
          : profile.linkedToExisting
            ? "Legacy history linked"
            : "Migrated trader profile activated",
      description: "Redirecting to your Apex Markets Trader Dashboard.",
    });
    router.push("/dashboard");
  };

  if (!loaded) {
    return (
      <div className="mx-auto max-w-3xl p-4">
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading your migration invitation…
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl p-4">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto rounded-full bg-destructive/10 p-3">
              <CircleAlert className="h-6 w-6 text-destructive" />
            </div>
            <CardTitle>Migration invitation unavailable</CardTitle>
            <CardDescription>
              This invitation link may be invalid, expired, or already completed.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center gap-2">
            <Button onClick={() => router.push("/dashboard")}>Open Trader Dashboard</Button>
            <Button variant="outline" onClick={() => router.push("/login")}>
              Go to Sign In
            </Button>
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
            <div className="mx-auto rounded-full bg-emerald-500/10 p-3">
              <CheckCircle2 className="h-7 w-7 text-emerald-600" />
            </div>
            <CardTitle>
              {profile.linkedToExisting ? "Legacy history linked" : "Migration profile activated"}
            </CardTitle>
            <CardDescription>
              {profile.linkedToExisting
                ? `${profile.fullName}, your ${profile.sourceProvider} trading history is now linked to your active Apex Markets profile.`
                : `${profile.fullName}, your migrated profile from ${profile.sourceProvider} is active on Apex Markets.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <PostMigrationCarryoverCard profile={profile} />
            <Button className="w-full" onClick={() => router.push("/dashboard")}>
              Enter Trader Dashboard
              <ArrowRight className="ms-1.5 h-4 w-4" />
            </Button>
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
          <div className="mx-auto rounded-full bg-primary/10 p-3">
            <UserRoundCheck className="h-7 w-7 text-primary" />
          </div>
          <CardTitle className="text-2xl">
            {profile.linkedToExisting
              ? "Link your legacy trading history"
              : "Claim your migrated trader profile"}
          </CardTitle>
          <CardDescription>
            {profile.linkedToExisting
              ? `Your ${profile.sourceProvider} history matched your existing Apex Markets profile. Verify your email to attach read-only records without creating a duplicate account.`
              : `Your ${profile.sourceProvider} profile has been prepared for seamless onboarding onto Apex Markets. Review carried-over data before activating your workspace.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-6 grid grid-cols-3 gap-2">
            {steps.map((label, index) => (
              <div
                key={label}
                className={`rounded-md border px-3 py-2 text-center text-xs ${
                  index === currentStepIndex
                    ? "border-primary bg-primary/5 font-semibold text-primary"
                    : index < currentStepIndex
                      ? "border-emerald-500/40 text-emerald-700"
                      : "text-muted-foreground"
                }`}
              >
                {index < currentStepIndex ? "✓ " : `${index + 1}. `}
                {label}
              </div>
            ))}
          </div>

          {step === "review" && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border p-4">
                  <p className="text-xs text-muted-foreground">Trader name</p>
                  <p className="mt-1 font-medium">{profile.fullName}</p>
                </div>
                <div className="rounded-lg border p-4">
                  <p className="text-xs text-muted-foreground">Invitation email</p>
                  <p className="mt-1 font-medium">{profile.email}</p>
                </div>
                <div className="rounded-lg border p-4">
                  <p className="text-xs text-muted-foreground">Country</p>
                  <p className="mt-1 font-medium">{profile.country}</p>
                </div>
                <div className="rounded-lg border p-4">
                  <p className="text-xs text-muted-foreground">Current challenge phase</p>
                  <p className="mt-1 font-medium capitalize">
                    {profile.challengePhase.replace("-", " ")}
                  </p>
                </div>
              </div>

              <PostMigrationCarryoverCard profile={profile} />
              <LegacyHistory profile={profile} />

              <div className="space-y-3 rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">Before you continue</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setDiscrepancyOpen(true)}
                  >
                    <AlertTriangle className="me-1.5 h-3.5 w-3.5 text-amber-600" />
                    Report Discrepancy
                  </Button>
                </div>
                <label className="flex items-start gap-3 text-sm">
                  <Checkbox
                    checked={dataConfirmed}
                    onCheckedChange={(checked) => setDataConfirmed(checked === true)}
                  />
                  <span>
                    I confirm this profile and the legacy history shown above belong to me. Any
                    balance or phase discrepancies have been reported before acceptance.
                  </span>
                </label>
                <label className="flex items-start gap-3 text-sm">
                  <Checkbox
                    checked={newPlatformTerms}
                    onCheckedChange={(checked) => setNewPlatformTerms(checked === true)}
                  />
                  <span>
                    {profile.linkedToExisting
                      ? "I understand this attaches read-only legacy records to my existing identity; legacy broker passwords and open positions are not transferred."
                      : "I understand legacy broker passwords, raw KYC files, and open positions are not carried over automatically."}
                  </span>
                </label>
              </div>
              <div className="flex justify-end">
                <Button
                  disabled={!dataConfirmed || !newPlatformTerms}
                  onClick={() => setStep("verify")}
                >
                  Continue to email verification
                </Button>
              </div>
            </div>
          )}

          {step === "verify" && (
            <div className="mx-auto max-w-lg space-y-4">
              <div className="rounded-lg border p-4">
                <div className="flex items-center gap-2 font-medium">
                  <MailCheck className="h-4 w-4 text-primary" /> Verify {profile.email}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Confirm ownership of your invited email address via a one-time 6-digit security code.
                </p>
              </div>
              {verificationSent && (
                <div className="space-y-2">
                  <Label htmlFor="migration-code">6-digit verification code</Label>
                  <Input
                    id="migration-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="Enter 6-digit code"
                    value={verificationCode}
                    onChange={(event) =>
                      setVerificationCode(event.target.value.replace(/\D/g, ""))
                    }
                    className="font-mono"
                  />
                </div>
              )}
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => setStep("review")}>
                  Back
                </Button>
                <Button onClick={verifyEmail}>
                  {verificationSent ? "Verify email" : "Send verification code"}
                </Button>
              </div>
            </div>
          )}

          {step === "credentials" && (
            <div className="mx-auto max-w-lg space-y-4">
              {profile.linkedToExisting ? (
                <>
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/60 p-4 text-sm dark:bg-emerald-950/20">
                    <p className="flex items-center gap-2 font-medium">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" /> Email verified
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      No duplicate login will be created. Confirm below to link your audited legacy
                      history to your active Apex Markets profile.
                    </p>
                  </div>
                  <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                    <Checkbox
                      checked={newPlatformTerms}
                      onCheckedChange={(checked) => setNewPlatformTerms(checked === true)}
                    />
                    <span>
                      I confirm this history belongs to me and should be linked to my existing
                      platform identity.
                    </span>
                  </label>
                  <div className="flex justify-between">
                    <Button variant="ghost" onClick={() => setStep("verify")}>
                      Back
                    </Button>
                    <Button disabled={!newPlatformTerms} onClick={completeClaim}>
                      <UserRoundCheck className="me-2 h-4 w-4" /> Link &amp; Enter Dashboard
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/60 p-4 text-sm dark:bg-emerald-950/20">
                    <p className="flex items-center gap-2 font-medium">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" /> Email verified
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      Set a dedicated password for your new Apex Markets portal. Legacy credentials
                      are never reused.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="migration-password">New password</Label>
                    <Input
                      id="migration-password"
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Minimum 12 characters recommended for institutional funded security.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="migration-password-confirm">Confirm new password</Label>
                    <Input
                      id="migration-password-confirm"
                      type="password"
                      autoComplete="new-password"
                      value={passwordConfirmation}
                      onChange={(event) => setPasswordConfirmation(event.target.value)}
                    />
                  </div>
                  <div className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                    <Checkbox
                      checked={newPlatformTerms}
                      onCheckedChange={(checked) => setNewPlatformTerms(checked === true)}
                    />
                    <span>
                      I confirm my migrated profile and acknowledge historical records remain
                      read-only while new trading credentials provision on the dashboard.
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <Button variant="ghost" onClick={() => setStep("verify")}>
                      Back
                    </Button>
                    <Button onClick={completeClaim}>
                      <LockKeyhole className="me-2 h-4 w-4" /> Activate &amp; Go to Dashboard
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Report Discrepancy Modal */}
      <Dialog open={discrepancyOpen} onOpenChange={setDiscrepancyOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              Report Migration Discrepancy
            </DialogTitle>
            <DialogDescription>
              Pre-filled with invitation token{" "}
              <code className="font-mono text-foreground">{inviteToken || profile.id}</code>. Our
              Migration Operations Desk will audit your {profile.sourceProvider} records before
              activation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReportDiscrepancy} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="disc-token" className="text-xs">
                Invite Reference Token
              </Label>
              <Input
                id="disc-token"
                value={inviteToken || profile.id}
                disabled
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="disc-notes" className="text-xs">
                Discrepancy Details
              </Label>
              <Textarea
                id="disc-notes"
                rows={4}
                value={discrepancyDetails}
                onChange={(e) => setDiscrepancyDetails(e.target.value)}
                placeholder="Specify missing account ID, incorrect closing balance, or phase status mismatch..."
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setDiscrepancyOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Submit Discrepancy Ticket</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PostMigrationCarryoverCard({ profile }: { profile: MigratedTraderProfile }) {
  return (
    <div className="grid gap-3 rounded-xl border border-border bg-muted/20 p-4 text-xs sm:grid-cols-2">
      <div className="space-y-1.5">
        <div className="font-semibold text-emerald-700 dark:text-emerald-400">
          Carried Forward Automatically
        </div>
        <ul className="space-y-1 text-muted-foreground">
          <li>
            • {profile.legacyAccounts.length} read-only legacy account{" "}
            {profile.legacyAccounts.length === 1 ? "snapshot" : "snapshots"}
          </li>
          <li>• Verified payout history &amp; phase progression ({profile.challengePhase})</li>
          <li>• Partner referral attribution &amp; loyalty standing</li>
        </ul>
      </div>
      <div className="space-y-1.5">
        <div className="font-semibold text-foreground">Fresh Setup on Apex Markets</div>
        <ul className="space-y-1 text-muted-foreground">
          <li>• Brand-new MT5 / cTrader / TradeLocker bridge credentials</li>
          <li>• Independent portal password &amp; TOTP 2FA enrollment</li>
          <li>• Updated KYC / Tax form check before first payout</li>
        </ul>
      </div>
    </div>
  );
}

function LegacyHistory({ profile }: { profile: MigratedTraderProfile }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="h-4 w-4" /> Legacy history
        </CardTitle>
        <CardDescription>
          Imported from {profile.sourceProvider}. Read-only snapshot; not a live trading account.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
          <span>Legacy KYC metadata</span>
          <Badge variant="secondary">{profile.legacyKycStatus}</Badge>
        </div>
        {!profile.legacyAccounts.length ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            No legacy account snapshots were included in this migration.
          </p>
        ) : (
          <div className="space-y-2">
            {profile.legacyAccounts.map((account) => (
              <div key={`${profile.id}-${account.externalId}`} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{account.externalId}</p>
                    <p className="text-xs text-muted-foreground">
                      {account.platform} · {account.phase} · {account.status}
                    </p>
                  </div>
                  <Badge variant="outline">Read only</Badge>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Balance</p>
                    <p>
                      {account.balance === null
                        ? "—"
                        : formatLegacyMoney(account.balance, account.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Equity</p>
                    <p>
                      {account.equity === null
                        ? "—"
                        : formatLegacyMoney(account.equity, account.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Closed trades</p>
                    <p>{account.closedTrades ?? "—"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Historical P&amp;L</p>
                    <p>
                      {account.totalPnl === null
                        ? "—"
                        : formatLegacyMoney(account.totalPnl, account.currency)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" /> KYC metadata is informational only.
          Fresh identity verification may be required before live payout settlements.
        </p>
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
