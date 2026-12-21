"use client";

/**
 * Console Login + mandatory 2FA (docs/21 CON-01).
 *
 * The console realm has no exception path: every platform role signs in
 * with credentials *and* a second factor. Two steps:
 *
 *   1. Credentials (prefilled demo operator; matches any super-admin email
 *      in mock-data users[]) →
 *   2. 6-digit OTP challenge (authenticator app) → session established
 *
 * Demo semantics match TwoFactorDialog: any 6 digits pass, `000000`
 * fails with an inline error. The session flag (`pfaas:session`) is what
 * `Providers` gates on; Sign out clears it.
 */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@pfaas/ui/input-otp";
import { DEMO_FAILING_CODE } from "@/components/platform/two-factor-dialog";
import { users as mockUsers } from "@/lib/platform/mock-data";
import { getLoginRolePersonas } from "@/lib/platform/role-workspace";
import { toast } from "@/hooks/use-toast";
import { Loader2, ShieldCheck, KeyRound, ArrowLeft, Building2, Sparkles, Check } from "lucide-react";
import {
  AccountLockedPage,
  LOCKED_OPERATOR_EMAIL,
} from "@/modules/auth/account-locked-page";

const DEMO_EMAIL = "alex@pfaas.io";
const DEMO_PASSWORD = "demo-password";
const DEMO_OTP_CODE = "123456";

export function ConsoleLogin({ onLogin }: { onLogin: () => void }) {
  const [step, setStep] = useState<"credentials" | "otp">("credentials");
  const [email, setEmail] = useState(DEMO_EMAIL);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [credError, setCredError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Restricted operator (audit D #4): the locked account never reaches
  // the 2FA step — it lands on the account-locked screen instead.
  const [locked, setLocked] = useState(false);

  const [code, setCode] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resendIn, setResendIn] = useState(30);
  const inFlight = useRef(false);

  // Forgot password dialog state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState(DEMO_EMAIL);

  const superAdminUsers = mockUsers.filter((u) => u.application === "super-admin");
  const rolePersonas = getLoginRolePersonas(mockUsers);

  useEffect(() => {
    if (step !== "otp" || resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [step, resendIn]);

  const matchedUser = superAdminUsers.find(
    (u) => u.email.toLowerCase() === email.trim().toLowerCase(),
  );
  const matchedPersona = rolePersonas.find(
    (p) => p.email.toLowerCase() === email.trim().toLowerCase(),
  );

  const submitCredentials = () => {
    if (submitting) return;
    if (!email.trim() || !password.trim()) {
      setCredError("Enter both your email and password.");
      return;
    }
    setCredError(null);
    // Restricted account (audit D #4) — an operator whose account is
    // locked gets the dedicated state screen instead of a generic
    // failure. Deterministic: exact match on the demo address.
    if (email.trim().toLowerCase() === LOCKED_OPERATOR_EMAIL) {
      setLocked(true);
      return;
    }
    setSubmitting(true);
    // Mock round-trip, then the mandatory 2FA step.
    setTimeout(() => {
      setSubmitting(false);
      setStep("otp");
      setResendIn(30);
    }, 500);
  };

  const verifyOtp = async (overrideCode?: string) => {
    const candidate = overrideCode ?? code;
    if (candidate.length !== 6 || verifying || inFlight.current) return;
    inFlight.current = true;
    setVerifying(true);
    setOtpError(null);
    await new Promise((r) => setTimeout(r, 450));
    if (candidate === DEMO_FAILING_CODE) {
      setOtpError("Invalid code. Please try again.");
      setCode("");
      setVerifying(false);
      inFlight.current = false;
      return;
    }
    // Bind session to matched super-admin operator persona if entered email matches mock-data users[]
    if (typeof window !== "undefined") {
      try {
        const persona = matchedUser ?? superAdminUsers[0];
        if (persona) {
          window.localStorage.setItem("pfaas:demoUser", persona.id);
        }
      } catch {
        /* ignore storage errors */
      }
    }
    onLogin();
  };

  const handleResendCode = () => {
    setResendIn(30);
    toast({
      title: "Verification code resent",
      description: `A fresh 6-digit authenticator challenge was dispatched for ${email.trim() || DEMO_EMAIL}.`,
    });
  };

  const handleForgotSubmit = () => {
    const target = forgotEmail.trim();
    if (!target || !target.includes("@")) {
      toast({
        title: "Enter a valid operator email",
        description: "Provide your @pfaas.io console address to request password recovery.",
        variant: "destructive",
      });
      return;
    }
    setForgotOpen(false);
    toast({
      title: "Password recovery dispatched",
      description: `Hardware-key & password reset instructions queued for ${target} (Security Ops notified).`,
    });
  };

  // Restricted operator (audit D #4) — dedicated account-locked screen
  // with reason, duration, resolution steps and appeal path.
  if (locked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <AccountLockedPage
          onBack={() => {
            setLocked(false);
            setCredError(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-5">
        {/* Brand */}
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Building2 className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">PFaaS Platform Console</h1>
            <p className="text-xs text-muted-foreground">
              Platform Operations · Role-Based Access
            </p>
          </div>
        </div>

        {step === "credentials" ? (
          <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">Sign in</h2>
              <p className="text-xs text-muted-foreground">
                Choose a platform role below or enter your operator credentials. Two-factor verification follows next.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="login-email" className="text-xs">Operator email</Label>
              <Input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                autoFocus
              />
              {matchedPersona ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Signing in as <span className="font-medium">{matchedPersona.name}</span> · {matchedPersona.roleTitle} ({matchedPersona.badgeLabel})
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="login-password" className="text-xs">Password</Label>
                <button
                  type="button"
                  className="text-xs text-primary underline-offset-2 hover:underline"
                  onClick={() => {
                    setForgotEmail(email.trim() || DEMO_EMAIL);
                    setForgotOpen(true);
                  }}
                >
                  Forgot password?
                </button>
              </div>
              <Input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                onKeyDown={(e) => { if (e.key === "Enter") submitCredentials(); }}
              />
            </div>

            {credError ? (
              <div className="text-xs font-medium text-destructive" role="alert">
                {credError}
              </div>
            ) : null}

            <Button className="w-full" onClick={submitCredentials} disabled={submitting}>
              {submitting ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
              {submitting ? "Checking credentials…" : "Continue to 2FA"}
            </Button>

            <div className="space-y-2 border-t pt-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-foreground">
                  Quick switch platform role
                </p>
                <span className="text-[11px] text-muted-foreground">
                  {rolePersonas.length} personas
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {rolePersonas.map((persona) => {
                  const selected =
                    email.trim().toLowerCase() === persona.email.toLowerCase();
                  return (
                    <button
                      key={persona.id}
                      type="button"
                      onClick={() => {
                        setEmail(persona.email);
                        setPassword(DEMO_PASSWORD);
                        setCredError(null);
                      }}
                      className={
                        selected
                          ? "flex flex-col items-start gap-0.5 rounded-lg border border-primary bg-primary/5 px-2.5 py-2 text-start transition-colors"
                          : "flex flex-col items-start gap-0.5 rounded-lg border bg-muted/25 px-2.5 py-2 text-start transition-colors hover:border-primary/40 hover:bg-muted/50"
                      }
                    >
                      <span className="flex w-full items-center justify-between gap-1 text-xs font-medium text-foreground">
                        <span className="truncate">{persona.roleTitle}</span>
                        {selected ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                        ) : null}
                      </span>
                      <span className="w-full truncate text-[11px] text-muted-foreground">
                        {persona.name} · {persona.badgeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-center text-[11px] text-muted-foreground">
              Credentials are prefilled — press Continue to enter. Test a locked account with{" "}
              <button
                type="button"
                className="font-mono text-foreground underline-offset-2 hover:underline"
                onClick={() => {
                  setEmail(LOCKED_OPERATOR_EMAIL);
                  setPassword(DEMO_PASSWORD);
                  setCredError(null);
                }}
              >
                {LOCKED_OPERATOR_EMAIL}
              </button>
              .
            </p>
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
            <div className="space-y-1">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4" /> Two-factor authentication
              </h2>
              <p className="text-xs text-muted-foreground">
                Enter the 6-digit code from your authenticator app for{" "}
                <span className="font-mono text-foreground">{email.trim()}</span>. 2FA is mandatory for all
                platform roles — there is no exception path.
              </p>
            </div>

            <div className="flex flex-col items-center gap-2">
              <InputOTP
                maxLength={6}
                value={code}
                onChange={(v) => { setCode(v); setOtpError(null); }}
                onComplete={(val) => void verifyOtp(val)}
                autoFocus
                disabled={verifying}
                containerClassName="gap-2"
              >
                <InputOTPGroup>
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <InputOTPSlot key={i} index={i} className="h-11 w-10 text-lg" />
                  ))}
                </InputOTPGroup>
              </InputOTP>

              <div className="h-5 text-center text-xs font-medium text-destructive" role="alert">
                {otpError}
              </div>

              <Button className="w-full" disabled={code.length !== 6 || verifying} onClick={() => void verifyOtp()}>
                {verifying ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
                {verifying ? "Verifying…" : "Verify & enter console"}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full text-xs"
                disabled={verifying}
                onClick={() => {
                  setCode(DEMO_OTP_CODE);
                  setOtpError(null);
                  void verifyOtp(DEMO_OTP_CODE);
                }}
              >
                <Sparkles className="me-1.5 h-3.5 w-3.5" /> Fill Demo OTP ({DEMO_OTP_CODE})
              </Button>
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <button
                type="button"
                className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
                onClick={() => { setStep("credentials"); setCode(""); setOtpError(null); }}
              >
                <ArrowLeft className="h-3 w-3" /> Back
              </button>
              <button
                type="button"
                className={resendIn > 0 ? "cursor-not-allowed no-underline opacity-60" : "underline-offset-2 hover:underline"}
                disabled={resendIn > 0}
                onClick={handleResendCode}
              >
                {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
              </button>
            </div>

            <p className="flex items-center justify-center gap-1 text-center text-[11px] text-muted-foreground">
              <KeyRound className="h-3 w-3" /> Demo: any 6 digits pass · 000000 fails
            </p>
          </div>
        )}

        <div className="space-y-2 text-center">
          <Link
            href="/apply"
            className="inline-flex items-center justify-center rounded-lg border border-primary/30 bg-primary/5 px-3.5 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
          >
            New Prop Firm? Apply for Onboarding →
          </Link>
          <p className="text-[11px] text-muted-foreground">
            Sessions automatically time out after 15 minutes of inactivity.
          </p>
        </div>
      </div>

      {/* Forgot Password Dialog */}
      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Operator Password</DialogTitle>
            <DialogDescription>
              Platform console credential recovery requires an active @pfaas.io operator email and Security Ops approval.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="forgot-email" className="text-xs">Operator Email</Label>
            <Input
              id="forgot-email"
              type="email"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="alex@pfaas.io"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setForgotOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleForgotSubmit}>Send Recovery Instructions</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
