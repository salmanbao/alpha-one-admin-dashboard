"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Globe, MailCheck, ShieldAlert } from "lucide-react";
import { checkCountryEligibility, checkGlobalSanctionsMatch } from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { completeTraderSignup } from "@/lib/trader-store";

const SIGNUP_COUNTRIES = [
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

export function SignupPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState("United States");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [eSignName, setESignName] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);

  const countryCheck = checkCountryEligibility(country);

  const handleSendOtp = () => {
    if (!email.trim().includes("@")) {
      toast({
        title: "Enter a valid email address",
        description: "We will send a 6-digit verification code to confirm your account.",
        variant: "destructive",
      });
      return;
    }
    setOtpSent(true);
    toast({
      title: "Verification code dispatched",
      description: `Demo code 482910 sent to ${email.trim()}.`,
    });
  };

  const handleVerifyOtp = () => {
    if (otpCode.trim().length < 6) {
      toast({
        title: "Invalid 6-digit code",
        description: "Enter the 6-digit verification code (demo: 482910).",
        variant: "destructive",
      });
      return;
    }
    setEmailVerified(true);
    toast({ title: "Email verified" });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!countryCheck.allowed) {
      toast({
        title: "Jurisdiction restricted",
        description: countryCheck.reason,
        variant: "destructive",
      });
      return;
    }
    const sanctions = checkGlobalSanctionsMatch({
      countryCode: country,
      email: email.trim(),
    });
    if (sanctions.blocked) {
      toast({
        title: "Blocked by Platform Sanctions Policy",
        description: sanctions.reason,
        variant: "destructive",
      });
      return;
    }
    if (password.length < 8) {
      toast({
        title: "Password too short",
        description: "Choose a password with at least 8 characters.",
        variant: "destructive",
      });
      return;
    }
    if (!emailVerified) {
      toast({
        title: "Email verification required",
        description: "Confirm your 6-digit email OTP before creating your account.",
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
      email: email.trim(),
      country,
      eSignedName: eSignName.trim(),
    });
    toast({
      title: "Apex Markets Trader Account Created",
      description: "Your profile and signed disclosure are saved. Proceed to KYC or marketplace.",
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
          <CardTitle className="text-2xl">Create Your Apex Markets Account</CardTitle>
          <CardDescription>
            Register your trader profile, verify email, confirm jurisdiction eligibility, and e-sign risk terms.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sp-name">Full Legal Name</Label>
                <Input
                  id="sp-name"
                  placeholder="Alex Rivera"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sp-country">Country of Residence</Label>
                <Select value={country} onValueChange={setCountry}>
                  <SelectTrigger id="sp-country" className="w-full truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SIGNUP_COUNTRIES.map((c) => (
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
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
                <Globe className="h-3.5 w-3.5 shrink-0" />
                <span>{country} is eligible for Apex Markets funded evaluations.</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="sp-email">Email Address</Label>
              <div className="flex gap-2">
                <Input
                  id="sp-email"
                  type="email"
                  placeholder="trader@apexmarkets.io"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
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
                  <Label htmlFor="sp-otp" className="text-xs">
                    6-Digit Email Code (demo: 482910)
                  </Label>
                  <Input
                    id="sp-otp"
                    maxLength={6}
                    placeholder="482910"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                  />
                </div>
                <Button type="button" size="sm" onClick={handleVerifyOtp}>
                  <MailCheck className="me-1.5 h-3.5 w-3.5" />
                  Verify
                </Button>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="sp-password">Workspace Password</Label>
              <Input
                id="sp-password"
                type="password"
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="text-xs font-semibold text-foreground">
                E-Signed Trader Agreement &amp; Risk Disclosure
              </div>
              <Input
                id="sp-esign"
                placeholder="Type full legal name to e-sign"
                value={eSignName}
                onChange={(e) => setESignName(e.target.value)}
              />
              <div className="flex items-start gap-2">
                <Checkbox
                  id="sp-terms"
                  checked={termsAccepted}
                  onCheckedChange={(v) => setTermsAccepted(Boolean(v))}
                />
                <Label htmlFor="sp-terms" className="text-xs leading-snug text-muted-foreground">
                  I agree to the Apex Markets Evaluation Rules, Risk Disclosure, and Electronic Signature Consent.
                </Label>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={!countryCheck.allowed || !emailVerified || !termsAccepted}
            >
              Create Verified Account
            </Button>

            <p className="text-center text-xs text-muted-foreground">
              Already have an account?{" "}
              <Link href="/login" className="font-medium text-primary hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
