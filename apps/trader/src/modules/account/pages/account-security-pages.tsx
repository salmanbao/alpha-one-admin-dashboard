"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Ban,
  Bell,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Monitor,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
} from "lucide-react";
import {
  getSignedAgreementsVersion,
  readSignedAgreements,
  subscribeSignedAgreements,
  validateProfileUpdate,
} from "@pfaas/platform-core";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  createApiToken,
  getActiveAccount,
  markAllNotificationsRead,
  markNotificationRead,
  resetTraderDemoStore,
  revokeApiToken,
  revokeSession,
  rotateAccountPassword,
  updateNotificationPrefs,
  updateProfileSettings,
  useTraderStore,
  type NotificationItem,
  type TradingPlatformType,
} from "@/lib/trader-store";
import {
  filterNotifications,
  type NotificationFilter,
} from "@/lib/trader-flow-helpers";
import { AccountContextBar, PageHeader, formatUsd } from "@/components/trader/shared";
import { QrCodeSvg } from "@/components/trader/qr-code-svg";

const PLATFORM_DOWNLOADS: Partial<
  Record<
    TradingPlatformType,
    Array<{ os: string; label: string; url: string; note: string }>
  >
> = {
  "MetaTrader 4": [
    { os: "Windows", label: "MT4 Desktop (.exe)", url: "https://www.metatrader4.com/en/download", note: "Legacy EA compatible" },
    { os: "iOS", label: "App Store (MT4)", url: "https://apps.apple.com/app/metatrader-4/id496212596", note: "Standard FX/CFD" },
    { os: "Android", label: "Google Play (MT4)", url: "https://play.google.com/store/apps/details?id=net.metaquotes.metatrader4", note: "Instant login" },
  ],
  "MetaTrader 5": [
    { os: "Windows", label: "MT5 Desktop (.exe)", url: "https://www.metatrader5.com/en/download", note: "Build 4580 · 64-bit" },
    { os: "macOS", label: "MT5 for macOS (.dmg)", url: "https://www.metatrader5.com/en/download", note: "Apple Silicon & Intel" },
    { os: "iOS", label: "App Store (iPhone/iPad)", url: "https://apps.apple.com/app/metatrader-5/id413251709", note: "Search ApexMarkets-Live04" },
    { os: "Android", label: "Google Play APK", url: "https://play.google.com/store/apps/details?id=net.metaquotes.metatrader5", note: "One-tap QR login" },
  ],
  cTrader: [
    { os: "Windows", label: "cTrader Desktop", url: "https://ctrader.com/download/", note: "Native cBots & Level II" },
    { os: "macOS", label: "cTrader Mac Native", url: "https://ctrader.com/download/", note: "Apple Silicon optimized" },
    { os: "iOS", label: "cTrader Mobile iOS", url: "https://ctrader.com/download/", note: "Biometric execution" },
    { os: "Android", label: "cTrader Mobile Android", url: "https://ctrader.com/download/", note: "Instant price alerts" },
  ],
  TradeLocker: [
    { os: "Web", label: "TradeLocker Web App", url: "https://live.tradelocker.com", note: "TradingView charts built-in" },
    { os: "macOS / Win", label: "Desktop PWA", url: "https://tradelocker.com/download/", note: "Zero install footprint" },
    { os: "iOS", label: "TradeLocker iOS", url: "https://tradelocker.com/download/", note: "SL/TP drag on chart" },
    { os: "Android", label: "TradeLocker Android", url: "https://tradelocker.com/download/", note: "Risk calculator built-in" },
  ],
  Rithmic: [
    { os: "Windows", label: "R | Trader Pro", url: "https://www.rithmic.com/rtraderpro", note: "CME Globex low-latency feed" },
    { os: "Bridge", label: "NinjaTrader / Quantower Plugin", url: "https://www.rithmic.com", note: "Use Rithmic credentials" },
  ],
  Tradovate: [
    { os: "Web", label: "Tradovate Web", url: "https://trader.tradovate.com", note: "Cloud-hosted futures" },
    { os: "macOS / Win", label: "Tradovate Desktop", url: "https://www.tradovate.com/downloads/", note: "TradingView integration" },
  ],
  CQG: [
    { os: "Web", label: "CQG Desktop", url: "https://m.cqg.com", note: "Exchange futures & rates" },
    { os: "Windows", label: "CQG Integrated Client", url: "https://www.cqg.com", note: "Institutional DOM" },
  ],
  "DAS Trader": [
    { os: "Windows", label: "DAS Trader Pro", url: "https://dastrader.com", note: "Direct-access US equities" },
  ],
  "Sterling Trader": [
    { os: "Windows", label: "Sterling Trader Pro", url: "https://www.sterlingtradingtech.com", note: "Equities & options routing" },
  ],
  DXtrade: [
    { os: "Web", label: "DXtrade Web Terminal", url: "https://dx.trade", note: "Multi-asset & crypto perps" },
  ],
  "Bybit Institutional": [
    { os: "Web", label: "Bybit Unified Account", url: "https://www.bybit.com", note: "24/7 spot & perpetuals" },
  ],
};

const SERVER_LATENCY_NODES = [
  { region: "London LD4", code: "LD4", host: "ld4.bridge.apexmarkets.io", baseMs: 12, status: "Nominal" },
  { region: "New York NY4", code: "NY4", host: "ny4.bridge.apexmarkets.io", baseMs: 18, status: "Nominal" },
  { region: "Tokyo TY3", code: "TY3", host: "ty3.bridge.apexmarkets.io", baseMs: 64, status: "Nominal" },
];

const SECURITY_AUDIT_LOG = [
  { id: "AUD-912", at: "Today · 10:14 UTC", event: "TOTP Verified Login (Chrome · macOS)", ip: "198.51.100.24", status: "Success" },
  { id: "AUD-889", at: "2026-11-28 · 16:02 UTC", event: "Payout Method Verified (USDT TRC-20)", ip: "198.51.100.24", status: "Approved" },
  { id: "AUD-841", at: "2026-11-15 · 14:19 UTC", event: "Funded Payout Requested (PAY-4490)", ip: "198.51.100.24", status: "2FA Passed" },
  { id: "AUD-804", at: "2026-11-10 · 09:42 UTC", event: "Workspace Password Rotated", ip: "198.51.100.24", status: "Success" },
];

const AVAILABLE_API_SCOPES = [
  { id: "accounts:read", label: "accounts:read", desc: "Balances, equity & drawdown floors" },
  { id: "trades:read", label: "trades:read", desc: "Closed trade fills & execution logs" },
  { id: "payouts:read", label: "payouts:read", desc: "Payout ledger & settlement receipts" },
  { id: "journal:read", label: "journal:read", desc: "Trade journal notes & setup tags" },
];

export function AccountSettingsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const kycLocked = store.kyc.status === "verified";

  const [name, setName] = useState(store.profile.fullName);
  const [email, setEmail] = useState(store.profile.email);
  const [phone, setPhone] = useState(store.profile.phone);
  const [country, setCountry] = useState(store.profile.country);
  const [billingAddress, setBillingAddress] = useState(
    store.profile.billingAddress ?? "548 Market St, Suite 41200, San Francisco, CA 94104",
  );
  const [publicHandle, setPublicHandle] = useState(
    store.profile.publicHandle ?? store.profile.fullName,
  );
  const [timezone, setTimezone] = useState(store.profile.timezone);
  const [language, setLanguage] = useState(store.profile.preferredLanguage ?? "English (US)");
  const [rtlEnabled, setRtlEnabled] = useState(Boolean(store.profile.rtlEnabled));
  const [bio, setBio] = useState(store.profile.bio ?? "");

  const profileSig = JSON.stringify({
    fullName: store.profile.fullName,
    email: store.profile.email,
    phone: store.profile.phone,
    country: store.profile.country,
    billingAddress: store.profile.billingAddress ?? "548 Market St, Suite 41200, San Francisco, CA 94104",
    publicHandle: store.profile.publicHandle ?? store.profile.fullName,
    timezone: store.profile.timezone,
    preferredLanguage: store.profile.preferredLanguage ?? "English (US)",
    rtlEnabled: Boolean(store.profile.rtlEnabled),
    bio: store.profile.bio ?? "",
  });
  const [lastSig, setLastSig] = useState(profileSig);
  if (lastSig !== profileSig) {
    setLastSig(profileSig);
    setName(store.profile.fullName);
    setEmail(store.profile.email);
    setPhone(store.profile.phone);
    setCountry(store.profile.country);
    setBillingAddress(
      store.profile.billingAddress ?? "548 Market St, Suite 41200, San Francisco, CA 94104",
    );
    setPublicHandle(store.profile.publicHandle ?? store.profile.fullName);
    setTimezone(store.profile.timezone);
    setLanguage(store.profile.preferredLanguage ?? "English (US)");
    setRtlEnabled(Boolean(store.profile.rtlEnabled));
    setBio(store.profile.bio ?? "");
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateProfileUpdate({ fullName: name, email, phone });
    if (!check.ok) {
      toast({
        title: "Could not save profile",
        description: check.error,
        variant: "destructive",
      });
      return;
    }
    const nextRtl = language.includes("العربية") ? true : rtlEnabled;
    updateProfileSettings({
      fullName: kycLocked ? store.profile.fullName : check.fullName,
      email: check.email ?? store.profile.email,
      phone: check.phone ?? "",
      country: kycLocked ? store.profile.country : country.trim() || store.profile.country,
      billingAddress: billingAddress.trim(),
      publicHandle: publicHandle.trim() || store.profile.fullName,
      timezone: timezone.trim() || store.profile.timezone,
      preferredLanguage: language,
      rtlEnabled: nextRtl,
      bio: bio.trim(),
    });
    toast({
      title: "Profile & localization updated",
      description: nextRtl ? "RTL layout enabled for Arabic workspace." : `Language set to ${language}.`,
    });
  };

  const handleResetDemo = () => {
    resetTraderDemoStore();
    toast({
      title: "Demo workspace restored",
      description: "All seed accounts, trades, journal entries, and payouts reset to default.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account & Profile Settings"
        description="Manage personal details, billing address, regional timezone, localization, and security controls."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/profile">Full Profile Hub</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/profile-security">Security &amp; 2FA</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Trader Profile</CardTitle>
                <CardDescription>Trader ID {store.profile.traderId}</CardDescription>
              </div>
              <Badge
                variant={store.taxResidency.status === "signed" ? "secondary" : "outline"}
                className="text-[11px]"
              >
                {store.taxResidency.formType}{" "}
                {store.taxResidency.status === "signed" ? "On File" : "Pending"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="set-name">Full Legal Name</Label>
                    {kycLocked ? (
                      <Badge variant="secondary" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                        <Lock className="mr-1 h-2.5 w-2.5" />
                        KYC Verified
                      </Badge>
                    ) : null}
                  </div>
                  <Input
                    id="set-name"
                    value={name}
                    disabled={kycLocked}
                    onChange={(e) => setName(e.target.value)}
                  />
                  {kycLocked ? (
                    <p className="text-[11px] text-muted-foreground">
                      <Link href="/support" className="text-primary hover:underline">
                        Contact Support
                      </Link>{" "}
                      to request a verified legal name amendment.
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="set-email">Email</Label>
                  <Input id="set-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="set-phone">Phone</Label>
                  <Input id="set-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="set-country">Country</Label>
                    {kycLocked ? (
                      <Badge variant="secondary" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                        <Lock className="mr-1 h-2.5 w-2.5" />
                        KYC Locked
                      </Badge>
                    ) : null}
                  </div>
                  <Input
                    id="set-country"
                    value={country}
                    disabled={kycLocked}
                    onChange={(e) => setCountry(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="set-billing">Billing Address</Label>
                  <Input
                    id="set-billing"
                    value={billingAddress}
                    onChange={(e) => setBillingAddress(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="set-handle">Public Leaderboard Alias</Label>
                  <Input
                    id="set-handle"
                    value={publicHandle}
                    onChange={(e) => setPublicHandle(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="set-tz">Display Timezone</Label>
                  <Input id="set-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="set-lang">Interface Language</Label>
                  <Select
                    value={language}
                    onValueChange={(nextLang) => {
                      setLanguage(nextLang);
                      setRtlEnabled(nextLang.includes("العربية"));
                    }}
                  >
                    <SelectTrigger id="set-lang" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="English (US)">English (US)</SelectItem>
                      <SelectItem value="العربية (Arabic · RTL)">العربية (Arabic · RTL)</SelectItem>
                      <SelectItem value="Español (ES)">Español (ES)</SelectItem>
                      <SelectItem value="Deutsch (DE)">Deutsch (DE)</SelectItem>
                      <SelectItem value="Français (FR)">Français (FR)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-xs">
                <div>
                  <div className="font-medium text-foreground">Right-to-Left (RTL) Workspace Direction</div>
                  <div className="text-muted-foreground">Automatically mirrors layout for Arabic MENA traders.</div>
                </div>
                <Switch
                  checked={rtlEnabled}
                  onCheckedChange={(checked) => {
                    setRtlEnabled(checked);
                    updateProfileSettings({ rtlEnabled: checked });
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="set-bio">Profile Bio</Label>
                <Input id="set-bio" value={bio} onChange={(e) => setBio(e.target.value)} />
              </div>
              <Button type="submit">Save Changes</Button>
            </form>
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Demo Workspace State</CardTitle>
            <CardDescription>
              Restore default accounts, positions, calendar trades, and payouts stored in your browser.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="w-full">
                  <RotateCcw className="mr-1.5 h-4 w-4" />
                  Reset Demo Workspace Data
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Reset all demo portal data?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This restores seed accounts (ACC-90210, ACC-88412, ACC-77105), open positions, closed trade history, payouts, and journal entries back to clean baseline values.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleResetDemo}>
                    Restore Baseline Data
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ProfileSecurityPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const whitelistLock = Boolean(store.profile.withdrawalWhitelistLock ?? true);

  const readinessItems = [
    { label: "Authenticator 2FA (TOTP)", passed: store.profile.twoFactorEnabled, weight: 30 },
    { label: "Payout Whitelist / 24h Cooling-Off Lock", passed: whitelistLock, weight: 25 },
    { label: "KYC Identity Verified", passed: store.kyc.status === "verified", weight: 25 },
    { label: "8 Recovery Codes Provisioned", passed: store.recoveryCodes.length >= 8, weight: 10 },
    { label: "Email Address Verified", passed: Boolean(store.profile.emailVerified), weight: 10 },
  ];
  const readinessScore = readinessItems.reduce(
    (sum, item) => (item.passed ? sum + item.weight : sum),
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile & Security Hub"
        description="Institutional security posture, multi-factor authentication, payout address lock, active devices, and read-only API tokens."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/profile">Open My Profile</Link>
          </Button>
        }
      />

      {/* Security Readiness Score + Payout Whitelist Lock */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Security Readiness Score
              </CardTitle>
              <Badge
                variant={readinessScore >= 85 ? "default" : "secondary"}
                className="font-mono text-xs"
              >
                {readinessScore} / 100
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Institutional protection posture covering funded payouts, bridge logins, and API access.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Progress value={readinessScore} className="h-2" />
            <div className="grid gap-2 sm:grid-cols-2">
              {readinessItems.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-xs"
                >
                  <span className="flex items-center gap-2 text-foreground">
                    {item.passed ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    )}
                    {item.label}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">+{item.weight}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between border-primary/30 bg-primary/[0.02] lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-primary" />
              Payout Address Whitelist &amp; 24h Cooling-Off Lock
            </CardTitle>
            <CardDescription className="text-xs">
              Enforces a mandatory 24-hour security hold whenever a new crypto wallet or bank rail is added before payouts can settle.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-border bg-card p-3.5">
              <div className="text-xs">
                <div className="font-semibold text-foreground">
                  {whitelistLock ? "24h Cooling-Off Lock Active" : "Whitelist Lock Disabled"}
                </div>
                <div className="text-muted-foreground">
                  {whitelistLock
                    ? "New payout destinations require 24h cooldown + 2FA"
                    : "Recommended for all Funded Live traders"}
                </div>
              </div>
              <Switch
                checked={whitelistLock}
                aria-label="Toggle payout address whitelist lock"
                onCheckedChange={(checked) => {
                  updateProfileSettings({ withdrawalWhitelistLock: checked });
                  toast({
                    title: checked
                      ? "Payout Whitelist Lock enabled"
                      : "Payout Whitelist Lock disabled",
                    description: checked
                      ? "Any new withdrawal destination will enter a 24-hour cooling-off hold."
                      : "Warning: Payout address cooling-off protection is turned off.",
                  });
                }}
              />
            </div>
            <Button variant="outline" size="sm" className="w-full" asChild>
              <Link href="/withdrawal-methods">Inspect Whitelisted Payout Rails</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span>Two-Factor Auth</span>
              <Badge variant={store.profile.twoFactorEnabled ? "default" : "secondary"}>
                {store.profile.twoFactorEnabled ? "Enabled" : "Off"}
              </Badge>
            </CardTitle>
            <CardDescription>Authenticator app protection on payouts and login</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/2fa-setup">Manage 2FA</Link>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/recovery-codes">Recovery Codes</Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Active Sessions ({store.sessions.length})</CardTitle>
            <CardDescription>Monitor browser &amp; mobile device sign-ins</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" asChild>
              <Link href="/sessions">Manage Sessions</Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">API Tokens ({store.apiTokens.length})</CardTitle>
            <CardDescription>Read-only analytics keys for third-party journals</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" asChild>
              <Link href="/api-tokens">Manage Tokens</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function TwoFactorSetupPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);
  const rawSecret = "JBSWY3DPEHPK3PXP";
  const otpUri = `otpauth://totp/ApexMarkets:${encodeURIComponent(store.profile.email)}?secret=${rawSecret}&issuer=ApexMarkets`;

  const copySecret = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(rawSecret).catch(() => {});
    }
    toast({
      title: "TOTP Secret Key copied",
      description: "Paste directly into Google Authenticator, Authy, or 1Password.",
    });
  };

  const toggle2FA = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      toast({
        title: "Invalid 6-digit TOTP code",
        description: "Enter a valid 6-digit numeric authenticator code (e.g. 482910) to confirm.",
        variant: "destructive",
      });
      return;
    }
    if (!store.profile.twoFactorEnabled && !recoveryConfirmed) {
      toast({
        title: "Confirm recovery backup codes first",
        description: "Check the recovery-code acknowledgment box before enabling TOTP.",
        variant: "destructive",
      });
      return;
    }
    const next = !store.profile.twoFactorEnabled;
    updateProfileSettings({ twoFactorEnabled: next });
    setCode("");
    setRecoveryConfirmed(false);
    toast({
      title: next ? "Two-Factor Authentication Enabled" : "Two-Factor Authentication Disabled",
      description: next
        ? "Save your recovery backup codes offline before leaving."
        : "TOTP requirement removed from your workspace.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Two-Factor Authentication (2FA)"
        description="Protect payout requests, withdrawal address edits, and login sessions with TOTP."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/recovery-codes">
              <KeyRound className="mr-1.5 h-3.5 w-3.5" />
              Recovery Codes
            </Link>
          </Button>
        }
      />
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center justify-between text-base">
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Authenticator TOTP Status
            </span>
            <Badge variant={store.profile.twoFactorEnabled ? "default" : "secondary"}>
              {store.profile.twoFactorEnabled ? "Active" : "Inactive"}
            </Badge>
          </CardTitle>
          <CardDescription>
            Scan the QR code below with Google Authenticator, Authy, or 1Password.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col items-center gap-4 rounded-xl border border-border bg-muted/25 p-4 sm:flex-row">
            <div className="shrink-0 overflow-hidden rounded-lg border border-border bg-white p-2">
              <QrCodeSvg value={otpUri} size={120} label="Apex Markets 2FA TOTP QR Code" />
            </div>
            <div className="flex-1 space-y-2 text-xs">
              <div className="font-semibold text-foreground">Manual Setup Secret Key</div>
              <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5">
                <code className="font-mono text-xs font-semibold">JBSW Y3DP EHPK 3PXP</code>
                <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={copySecret}>
                  <Copy className="mr-1 h-3 w-3" />
                  Copy Key
                </Button>
              </div>
              <p className="text-muted-foreground">
                Account: <span className="font-mono">{store.profile.email}</span>
              </p>
            </div>
          </div>

          <form onSubmit={toggle2FA} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="totp-code">6-Digit Verification Code</Label>
              <Input
                id="totp-code"
                inputMode="numeric"
                placeholder="Enter 6-digit code (e.g. 482910)"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                maxLength={6}
                className="font-mono"
              />
            </div>

            {!store.profile.twoFactorEnabled ? (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/80 bg-muted/20 p-3 text-xs">
                <input
                  type="checkbox"
                  checked={recoveryConfirmed}
                  onChange={(e) => setRecoveryConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                />
                <span className="text-muted-foreground">
                  I have saved or will download my 8 single-use{" "}
                  <Link href="/recovery-codes" className="font-medium text-primary hover:underline">
                    Recovery Backup Codes
                  </Link>{" "}
                  offline in case I lose access to my authenticator app.
                </span>
              </label>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit">
                {store.profile.twoFactorEnabled ? "Verify & Disable 2FA" : "Verify & Enable 2FA"}
              </Button>
              <Button variant="outline" asChild>
                <Link href="/recovery-codes">View Recovery Backup Codes</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function SessionsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const otherSessions = store.sessions.filter((s) => !s.current);

  const handleRevokeAllOthers = () => {
    for (const s of otherSessions) {
      revokeSession(s.id);
    }
    toast({
      title: `Revoked ${otherSessions.length} other ${otherSessions.length === 1 ? "session" : "sessions"}`,
      description: "Only your current device remains authenticated.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Active Sessions & Security Audit Log"
        description="Inspect authenticated browsers, revoke untrusted sessions immediately, and audit security events."
        actions={
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="destructive"
                size="sm"
                disabled={otherSessions.length === 0}
              >
                <Ban className="mr-1.5 h-3.5 w-3.5" />
                Revoke All Other Sessions ({otherSessions.length})
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Sign out all other devices?</AlertDialogTitle>
                <AlertDialogDescription>
                  This immediately ends {otherSessions.length} active{" "}
                  {otherSessions.length === 1 ? "session" : "sessions"} across other
                  browsers and mobile apps. Your current device stays logged in.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleRevokeAllOthers}>
                  Revoke All Other Sessions
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        }
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Authenticated Devices ({store.sessions.length})</CardTitle>
          <CardDescription className="text-xs">
            Real-time session tokens issued to your trader account.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Device</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>IP</TableHead>
                <TableHead>Last Active</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {store.sessions.map((ses) => (
                <TableRow key={ses.id}>
                  <TableCell className="flex items-center gap-2 font-medium">
                    <Monitor className="h-4 w-4 text-muted-foreground" />
                    {ses.device}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{ses.location}</TableCell>
                  <TableCell className="font-mono text-xs">{ses.ip}</TableCell>
                  <TableCell className="text-xs">{ses.lastActive}</TableCell>
                  <TableCell className="text-right">
                    {ses.current ? (
                      <Badge>Current Device</Badge>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          revokeSession(ses.id);
                          toast({ title: "Session revoked" });
                        }}
                      >
                        Revoke
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Security Activity Audit Log */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-primary" />
            Security Activity Audit Log
          </CardTitle>
          <CardDescription className="text-xs">
            Immutable security events recorded for {store.profile.email}.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Source IP</TableHead>
                <TableHead className="text-right">Outcome</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {SECURITY_AUDIT_LOG.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-mono text-xs text-muted-foreground">{row.at}</TableCell>
                  <TableCell className="text-xs font-medium text-foreground">{row.event}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{row.ip}</TableCell>
                  <TableCell className="text-right">
                    <Badge variant="secondary" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                      {row.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export function ApiTokensPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    "accounts:read",
    "trades:read",
  ]);
  const [expiry, setExpiry] = useState("90d");
  const [revealedToken, setRevealedToken] = useState<{
    name: string;
    secret: string;
    expiryLabel: string;
    scopes: string[];
  } | null>(null);

  const toggleScope = (scopeId: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scopeId)
        ? prev.length > 1
          ? prev.filter((s) => s !== scopeId)
          : prev
        : [...prev, scopeId],
    );
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const label = name.trim() || "Portfolio Sync Key";
    const created = createApiToken(label, selectedScopes);
    const fullSecret = `${created.prefix}${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
    const expiryLabel =
      expiry === "30d"
        ? "Expires in 30 days"
        : expiry === "90d"
          ? "Expires in 90 days"
          : expiry === "365d"
            ? "Expires in 1 year"
            : "No automatic expiration";
    setName("");
    setRevealedToken({
      name: created.name,
      secret: fullSecret,
      expiryLabel,
      scopes: created.scopes,
    });
    toast({ title: `Token created: ${created.prefix}` });
  };

  const copySecret = (val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: "API secret copied", description: "Store securely — this token will not be shown again." });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Read-Only API Tokens"
        description="Generate scoped tokens with configurable expiration for third-party trade journals and portfolio trackers."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Create Scoped Read-Only Token</CardTitle>
          <CardDescription className="text-xs">
            Tokens are strictly read-only and cannot place orders or initiate payouts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-6">
                <Label htmlFor="tok-name" className="text-xs">Token Label</Label>
                <Input
                  id="tok-name"
                  placeholder="e.g. TradeZella Auto-Sync"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="tok-exp" className="text-xs">Expiration</Label>
                <Select value={expiry} onValueChange={setExpiry}>
                  <SelectTrigger id="tok-exp" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="30d">30 Days</SelectItem>
                    <SelectItem value="90d">90 Days (Recommended)</SelectItem>
                    <SelectItem value="365d">1 Year</SelectItem>
                    <SelectItem value="never">Never Expires</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end sm:col-span-3">
                <Button type="submit" className="w-full">
                  <Plus className="mr-1.5 h-4 w-4" />
                  Generate Key
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Authorized Scopes (at least one required)</Label>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {AVAILABLE_API_SCOPES.map((sc) => {
                  const checked = selectedScopes.includes(sc.id);
                  return (
                    <label
                      key={sc.id}
                      className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-xs transition-colors ${
                        checked ? "border-primary bg-primary/5" : "border-border hover:bg-muted/30"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleScope(sc.id)}
                        className="mt-0.5 h-3.5 w-3.5 accent-primary"
                      />
                      <div>
                        <div className="font-mono font-semibold text-foreground">{sc.label}</div>
                        <div className="text-[11px] text-muted-foreground">{sc.desc}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs">
        <CardHeader className="flex flex-col gap-2 border-b border-border/65 bg-gradient-to-br from-emerald-500/[0.06] via-card to-card px-6 pt-5 pb-4 sm:flex-row sm:items-end sm:justify-between [.border-b]:pb-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
              <KeyRound className="h-4 w-4 text-primary" />
              Issued API Keys
            </CardTitle>
            <CardDescription className="text-xs">
              Read-only credentials scoped to account telemetry and realized execution logs.
            </CardDescription>
          </div>
          <div className="text-xs font-medium text-muted-foreground tabular-nums shrink-0">
            {store.apiTokens.filter((t) => t.status === "active").length} active ·{" "}
            {store.apiTokens.length} total
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-border/70 bg-muted/35 hover:bg-muted/35">
                <TableHead className="pl-6 text-[11px] font-semibold tracking-tight text-muted-foreground">
                  Token Label
                </TableHead>
                <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                  Key Prefix
                </TableHead>
                <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                  Authorized Scopes
                </TableHead>
                <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                  Status
                </TableHead>
                <TableHead className="pr-6 text-right text-[11px] font-semibold tracking-tight text-muted-foreground">
                  Access
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {store.apiTokens.map((t) => (
                <TableRow key={t.id} className="transition-colors hover:bg-muted/35">
                  <TableCell className="pl-6 py-3.5 align-middle">
                    <div className="text-sm font-medium text-foreground">{t.name}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      ID {t.id} · Last used {t.lastUsed}
                    </div>
                  </TableCell>
                  <TableCell className="py-3.5 align-middle">
                    <span className="font-mono text-xs font-semibold text-foreground/90">
                      {t.prefix}
                    </span>
                  </TableCell>
                  <TableCell className="py-3.5 align-middle">
                    <span className="font-mono text-xs text-muted-foreground">
                      {t.scopes.join(" · ")}
                    </span>
                  </TableCell>
                  <TableCell className="py-3.5 align-middle">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold capitalize ${
                        t.status === "active"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-muted-foreground"
                      }`}
                    >
                      {t.status === "active" ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <Ban className="h-3.5 w-3.5" />
                      )}
                      {t.status}
                    </span>
                  </TableCell>
                  <TableCell className="pr-6 py-3.5 text-right align-middle">
                    {t.status === "active" ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => {
                          revokeApiToken(t.id);
                          toast({ title: `Revoked ${t.name}` });
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revoke
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">Revoked</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* One-Time Secret Token Reveal Modal */}
      <Dialog
        open={revealedToken !== null}
        onOpenChange={(open) => {
          if (!open) setRevealedToken(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {revealedToken ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-emerald-600" />
                  Copy Your New API Secret Key
                </DialogTitle>
                <DialogDescription>
                  For security, this secret token for{" "}
                  <strong className="text-foreground">{revealedToken.name}</strong> is displayed
                  only once. Store it immediately in your journal or password manager.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-1 text-xs">
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">
                  Once you close this dialog, the full token cannot be retrieved again.
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/35 p-3">
                  <code className="break-all font-mono text-xs font-semibold text-foreground">
                    {revealedToken.secret}
                  </code>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    onClick={() => copySecret(revealedToken.secret)}
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    Copy
                  </Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>Scopes: {revealedToken.scopes.join(", ")}</span>
                  <span className="font-mono">{revealedToken.expiryLabel}</span>
                </div>
              </div>
              <DialogFooter>
                <Button size="sm" onClick={() => setRevealedToken(null)}>
                  I Have Saved This Token
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function TradingCredentialsPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const [showPasswords, setShowPasswords] = useState(false);
  const [pingOffset, setPingOffset] = useState(0);

  const acc =
    store.accounts.find((a) => a.id === params.get("id")) ?? getActiveAccount(store);
  const agreementsVersion = useSyncExternalStore(
    subscribeSignedAgreements,
    getSignedAgreementsVersion,
    () => 0,
  );
  const signedContract = useMemo(() => {
    void agreementsVersion;
    return readSignedAgreements()[acc.id];
  }, [acc.id, agreementsVersion]);
  const masterPwd = acc.credentials?.masterPassword ?? `ApX#${acc.loginId.slice(-4)}!Trd`;
  const investorPwd = acc.credentials?.investorPassword ?? `Inv#${acc.loginId.slice(-4)}!Obs`;
  const downloads = PLATFORM_DOWNLOADS[acc.platform] ?? PLATFORM_DOWNLOADS["MetaTrader 5"] ?? [];

  const copyText = (label: string, val: string, isSecret = false) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({
      title: `${label} copied`,
      description: isSecret ? "Copied securely to clipboard." : val,
    });
  };

  const copyInvestorBundle = () => {
    const bundle = [
      `Platform: ${acc.platform}`,
      `Server: ${acc.server}`,
      `Login ID: ${acc.loginId}`,
      `Investor (Read-Only) Password: ${investorPwd}`,
    ].join("\n");
    copyText("Investor Sync Bundle", bundle, true);
  };

  const handleRotate = (kind: "master" | "investor") => {
    const next = rotateAccountPassword(acc.id, kind);
    if (!next) return;
    setShowPasswords(true);
    toast({
      title: `${kind === "master" ? "Master" : "Investor"} password rotated`,
      description: `Synced to ${acc.platform} bridge (${acc.server}) and logged on lifecycle bus.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Login Credentials"
        description="Institutional bridge logins, 1-click Web Terminal launch, desktop/mobile installers, and read-only analytics sync."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={copyInvestorBundle}>
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Copy Investor Bundle
            </Button>
            <Button size="sm" asChild>
              <Link href={`/web-terminal?accountId=${encodeURIComponent(acc.id)}`}>
                <Terminal className="mr-1.5 h-3.5 w-3.5" />
                Launch Web Terminal
              </Link>
            </Button>
          </div>
        }
      />

      <AccountContextBar />

      {acc.phase === "funded" ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            signedContract
              ? "border-emerald-500/35 bg-emerald-500/5"
              : "border-amber-500/40 bg-amber-500/10"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {signedContract ? (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div>
              <div className="font-semibold text-foreground">
                {signedContract
                  ? `Funded Agreement & ${signedContract.taxFormType} Verified`
                  : "Pre-Funding Contract E-Sign & Tax Form Recommended Before First Payout"}
              </div>
              <p className="text-muted-foreground">
                {signedContract
                  ? `Signed by ${signedContract.signerFullName} · Audit hash ${signedContract.auditHash.slice(0, 14)}…`
                  : `Complete the Funded Trader Agreement and W-9/W-8BEN tax attestation for ${acc.id} to seal your credentials and unlock payouts.`}
              </p>
            </div>
          </div>
          <Button size="sm" variant={signedContract ? "outline" : "default"} asChild>
            <Link href="/funded-agreement">
              {signedContract ? "View Signed Contract" : "Complete Contract & Tax Gate"}
            </Link>
          </Button>
        </div>
      ) : null}

      {/* Account Spec Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Execution Feed", value: "Raw ECN Spread", note: "$3.50 / lot RT" },
          { label: "Max Leverage", value: `1:${acc.leverage}`, note: `${acc.platform} Bridge` },
          { label: "Daily Rollover", value: "22:00 UTC", note: "Daily loss resets at close" },
          { label: "Account Allocation", value: formatUsd(acc.startingBalance), note: `${acc.programName}` },
        ].map((spec) => (
          <Card key={spec.label} className="border-border/80">
            <CardContent className="p-3.5">
              <div className="text-[11px] text-muted-foreground">{spec.label}</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-foreground">
                {spec.value}
              </div>
              <div className="text-[11px] text-muted-foreground truncate">{spec.note}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Credentials Card */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <KeyRound className="h-4 w-4 text-primary" />
                {acc.platform} Bridge Credentials — {acc.id}
              </CardTitle>
              <CardDescription className="text-xs">
                Use Master Password for execution; use Investor Password for Myfxbook / TradeZella read-only sync.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowPasswords((prev) => !prev)}
            >
              {showPasswords ? (
                <>
                  <EyeOff className="mr-1.5 h-3.5 w-3.5" />
                  Hide Passwords
                </>
              ) : (
                <>
                  <Eye className="mr-1.5 h-3.5 w-3.5" />
                  Show Passwords
                </>
              )}
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {[
              { label: "Broker Server", val: acc.server, isSecret: false, rotateKind: null },
              { label: "Account Login ID", val: acc.loginId, isSecret: false, rotateKind: null },
              { label: "Master (Trading) Password", val: masterPwd, isSecret: true, rotateKind: "master" as const },
              { label: "Investor (Read-Only) Password", val: investorPwd, isSecret: true, rotateKind: "investor" as const },
            ].map((row) => (
              <div
                key={row.label}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-4 py-2.5"
              >
                <div>
                  <div className="text-xs text-muted-foreground">{row.label}</div>
                  <div className="font-mono font-semibold">
                    {row.isSecret && !showPasswords ? "••••••••••••" : row.val}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {row.rotateKind === "master" ? (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button type="button" variant="ghost" size="sm">
                          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                          Rotate Master
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-amber-600" />
                            Rotate Master Trading Password?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            Rotating the Master Password on <strong className="font-mono">{acc.id}</strong> immediately
                            disconnects active desktop terminals, VPS Expert Advisors (EAs), and mobile sessions.
                            Open positions remain on the server with existing SL/TP orders intact, but EAs will stop
                            managing trades until updated.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleRotate("master")}>
                            Confirm Master Rotation
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  ) : row.rotateKind === "investor" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRotate("investor")}
                    >
                      <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                      Rotate Investor
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => copyText(row.label, row.val, row.isSecret)}
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    Copy
                  </Button>
                </div>
              </div>
            ))}

            {/* Myfxbook / TradeZella Read-Only Guide */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Myfxbook &amp; TradeZella Read-Only Auto-Sync
                </span>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={copyInvestorBundle}>
                  <Copy className="mr-1 h-3 w-3" />
                  Copy Bundle
                </Button>
              </div>
              <p className="text-muted-foreground leading-relaxed">
                Select <strong>{acc.platform}</strong> in TradeZella or Myfxbook, enter server{" "}
                <code className="font-mono text-foreground">{acc.server}</code> and login{" "}
                <code className="font-mono text-foreground">{acc.loginId}</code>, then paste your{" "}
                <strong>Investor Password</strong> (never share your Master Password with third-party trackers).
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Live Server Health & Platform Downloads */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Globe className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Live Bridge Health &amp; Latency
                </CardTitle>
                <CardDescription className="text-xs">
                  Equinix cross-connect telemetry across global hubs.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setPingOffset((v) => (v + 1) % 3);
                  toast({ title: "Latency diagnostics refreshed", description: "LD4, NY4 & TY3 bridge nodes online." });
                }}
              >
                <Radio className="mr-1 h-3 w-3" />
                Re-ping
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-border/60 pt-0 text-xs">
              {SERVER_LATENCY_NODES.map((node, idx) => {
                const ms = node.baseMs + ((pingOffset + idx) % 3) - 1;
                return (
                  <div key={node.code} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <div className="font-semibold text-foreground">{node.region}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">{node.host}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {node.code} {ms}ms
                      </span>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Download className="h-4 w-4 text-primary" />
                {acc.platform} Desktop &amp; Mobile Apps
              </CardTitle>
              <CardDescription className="text-xs">
                Official installers verified for {acc.server}.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 pt-0">
              {downloads.map((dl) => (
                <a
                  key={dl.os}
                  href={dl.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col justify-between rounded-lg border border-border/80 bg-muted/20 p-2.5 text-xs transition-colors hover:border-primary/40 hover:bg-muted/40"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-foreground">{dl.os}</span>
                    {dl.os === "iOS" || dl.os === "Android" ? (
                      <Smartphone className="h-3.5 w-3.5 text-muted-foreground" />
                    ) : (
                      <Monitor className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="mt-1 font-medium text-primary">{dl.label}</div>
                  <div className="text-[10px] text-muted-foreground">{dl.note}</div>
                </a>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export function NotificationCenterPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [query, setQuery] = useState("");

  const unreadCount = store.notifications.filter((n) => !n.read).length;
  const visible = filterNotifications(store.notifications, filter, query);

  const filterTabs: { id: NotificationFilter; label: string }[] = [
    { id: "all", label: `All (${store.notifications.length})` },
    { id: "unread", label: `Unread (${unreadCount})` },
    { id: "risk", label: "Risk" },
    { id: "payout", label: "Payout" },
    { id: "account", label: "Account" },
    { id: "news", label: "News" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Center"
        description="Real-time risk warnings, payout settlement notices, and evaluation milestone alerts."
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={unreadCount === 0}
              onClick={() => {
                markAllNotificationsRead();
                toast({ title: "All notifications marked as read" });
              }}
            >
              Mark All Read
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/notification-preferences">Preferences</Link>
            </Button>
          </div>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
            {filterTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  filter === t.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-64">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search alerts..."
              className="h-9 pl-8 text-xs"
            />
          </div>
        </CardContent>
      </Card>

      {visible.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <p className="text-sm font-medium text-foreground">
              {filter === "unread" && !query.trim()
                ? "You are all caught up — zero unread notifications."
                : "No notifications match your current filter."}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Show All Notifications
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => (
            <Card key={n.id} className={n.read ? "opacity-80" : "border-primary/40"}>
              <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <Bell className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      <span>{n.title}</span>
                      {!n.read ? <Badge>New</Badge> : null}
                      <span className="font-mono text-[10px] uppercase text-muted-foreground">
                        {n.category}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{n.body}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{n.at}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => markNotificationRead(n.id, !n.read)}
                  >
                    {n.read ? "Mark Unread" : "Mark Read"}
                  </Button>
                  {n.href ? (
                    <Button
                      variant="outline"
                      size="sm"
                      asChild
                      onClick={() => {
                        if (!n.read) markNotificationRead(n.id, true);
                      }}
                    >
                      <Link href={n.href}>Open</Link>
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function NotificationPreferencesPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const prefs = store.profile.notifPrefs;
  const [telegramHandle, setTelegramHandle] = useState(prefs.telegramHandle ?? "@alexrivera_fx");
  const [discordHandle, setDiscordHandle] = useState(prefs.discordHandle ?? "alexrivera#4082");
  const [thresholdPct, setThresholdPct] = useState(String(prefs.nearBreachThresholdPct ?? 75));
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(true);
  const [quietStart, setQuietStart] = useState("23:00");
  const [quietEnd, setQuietEnd] = useState("06:00");

  const handleSaveChannels = (e: React.FormEvent) => {
    e.preventDefault();
    updateNotificationPrefs({
      telegramHandle: telegramHandle.trim(),
      discordHandle: discordHandle.trim(),
      nearBreachThresholdPct: Number(thresholdPct) || 75,
    });
    toast({
      title: "Alert channels saved",
      description: `Near-breach trigger set to ${thresholdPct}% of daily drawdown limit.${quietHoursEnabled ? ` Quiet hours ${quietStart}–${quietEnd} UTC active for non-critical alerts.` : ""}`,
    });
  };

  const handleSendTestAlert = () => {
    const activeChannels: string[] = [];
    if (prefs.emailChannel) activeChannels.push("Email");
    if (prefs.pushChannel) activeChannels.push("In-App Push");
    if (prefs.telegramChannel) activeChannels.push(`Telegram (${telegramHandle || "linked"})`);
    if (prefs.discordChannel) activeChannels.push(`Discord (${discordHandle || "linked"})`);
    toast({
      title: "Test Alert Dispatched",
      description:
        activeChannels.length > 0
          ? `Delivered test risk ping across: ${activeChannels.join(", ")}.`
          : "Enable at least one delivery channel to receive test alerts.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Preferences"
        description="Configure near-breach drawdown alerts, quiet hours, phase transitions, and Telegram / Discord delivery channels."
        actions={
          <Button variant="outline" size="sm" onClick={handleSendTestAlert}>
            <Send className="mr-1.5 h-3.5 w-3.5" />
            Send Test Alert
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Event Subscriptions</CardTitle>
            <CardDescription>Toggle operational triggers across risk, phase, and payout workflows.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y pt-0">
            {[
              { key: "drawdownAlerts" as const, label: `Near-Breach Drawdown Warnings (${thresholdPct}%+)` },
              { key: "payoutUpdates" as const, label: "Payout Approval & Settlement Status Alerts" },
              { key: "highImpactNews" as const, label: "High-Impact Economic News Blackout Alerts" },
              { key: "emailChannel" as const, label: "Email Notifications" },
              { key: "pushChannel" as const, label: "In-App Push & Browser Alerts" },
              { key: "telegramChannel" as const, label: "Telegram Bot Instant Alerts" },
              { key: "discordChannel" as const, label: "Discord DM / Webhook Alerts" },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between py-3.5 text-sm">
                <span>{item.label}</span>
                <Switch
                  checked={Boolean(prefs[item.key])}
                  onCheckedChange={(val) => updateNotificationPrefs({ [item.key]: val })}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Telegram, Discord, Quiet Hours &amp; Risk Thresholds</CardTitle>
            <CardDescription>
              Connect instant messenger handles for sub-second near-breach and phase-passed alerts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveChannels} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="notif-threshold">Near-Breach Alert Trigger (% of Daily Loss Limit)</Label>
                <Select value={thresholdPct} onValueChange={setThresholdPct}>
                  <SelectTrigger id="notif-threshold" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="65">65% (Conservative Early Warning)</SelectItem>
                    <SelectItem value="75">75% (Recommended Default)</SelectItem>
                    <SelectItem value="85">85% (Urgent Critical Warning)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="notif-tg">Telegram Username / Chat ID</Label>
                <Input
                  id="notif-tg"
                  value={telegramHandle}
                  onChange={(e) => setTelegramHandle(e.target.value)}
                  placeholder="@your_telegram"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="notif-dc">Discord Handle or Webhook URL</Label>
                <Input
                  id="notif-dc"
                  value={discordHandle}
                  onChange={(e) => setDiscordHandle(e.target.value)}
                  placeholder="username#1234 or https://discord.com/api/webhooks/..."
                />
              </div>

              {/* Quiet Hours */}
              <div className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Moon className="h-4 w-4 text-primary" />
                    <div>
                      <div className="font-semibold text-foreground">Quiet Hours (UTC)</div>
                      <div className="text-[11px] text-muted-foreground">
                        Mutes marketing &amp; news pings; critical breach warnings always bypass.
                      </div>
                    </div>
                  </div>
                  <Switch
                    checked={quietHoursEnabled}
                    onCheckedChange={setQuietHoursEnabled}
                    aria-label="Enable quiet hours"
                  />
                </div>
                {quietHoursEnabled ? (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="space-y-1">
                      <Label htmlFor="qh-start" className="text-[11px]">Start (UTC)</Label>
                      <Input
                        id="qh-start"
                        type="time"
                        value={quietStart}
                        onChange={(e) => setQuietStart(e.target.value)}
                        className="h-8 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="qh-end" className="text-[11px]">End (UTC)</Label>
                      <Input
                        id="qh-end"
                        type="time"
                        value={quietEnd}
                        onChange={(e) => setQuietEnd(e.target.value)}
                        className="h-8 font-mono text-xs"
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="submit">Save Delivery Settings</Button>
                <Button type="button" variant="outline" onClick={handleSendTestAlert}>
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  Send Test Alert
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function CommsHistoryPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [channelFilter, setChannelFilter] = useState<"all" | "email" | "portal" | "telegram">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "delivered" | "opened">("all");
  const [previewItem, setPreviewItem] = useState<(NotificationItem & { channelLabel: string; deliveryStatus: "Delivered" | "Opened" }) | null>(null);

  const enriched = useMemo(
    () =>
      store.notifications.map((n, idx) => ({
        ...n,
        channelType: (n.category === "risk" ? "telegram" : idx % 2 === 0 ? "email" : "portal") as
          | "email"
          | "portal"
          | "telegram",
        channelLabel:
          n.category === "risk"
            ? "Email + Telegram"
            : idx % 2 === 0
              ? "Email + Portal"
              : "Portal Push",
        deliveryStatus: (n.read ? "Opened" : "Delivered") as "Delivered" | "Opened",
      })),
    [store.notifications],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enriched.filter((item) => {
      if (channelFilter !== "all" && item.channelType !== channelFilter) return false;
      if (statusFilter !== "all" && item.deliveryStatus.toLowerCase() !== statusFilter) return false;
      if (q && !`${item.title} ${item.body} ${item.category} ${item.channelLabel}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [enriched, query, channelFilter, statusFilter]);

  const handleResend = (title: string) => {
    toast({
      title: "Receipt re-dispatched",
      description: `Sent fresh copy of "${title}" to ${store.profile.email}.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Communication History"
        description={`Audited delivery log of system emails, risk advisories, and payout receipts sent to ${store.profile.email}.`}
      />

      <Card>
        <CardContent className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:w-72">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search subject, body, or category..."
              className="pl-8 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={channelFilter}
              onValueChange={(v) => setChannelFilter(v as typeof channelFilter)}
            >
              <SelectTrigger className="h-9 w-40 text-xs" aria-label="Filter by channel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Channels</SelectItem>
                <SelectItem value="email">Email + Portal</SelectItem>
                <SelectItem value="telegram">Telegram Risk</SelectItem>
                <SelectItem value="portal">Portal Push</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
            >
              <SelectTrigger className="h-9 w-36 text-xs" aria-label="Filter by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="delivered">Delivered</SelectItem>
                <SelectItem value="opened">Opened</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No communication records match your current search or channel filters.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Channel &amp; Recipient</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((n) => (
                  <TableRow
                    key={n.id}
                    className="cursor-pointer hover:bg-muted/35"
                    onClick={() => setPreviewItem(n)}
                  >
                    <TableCell className="text-xs">
                      <div className="font-medium text-foreground">{n.channelLabel}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {store.profile.email}
                      </div>
                    </TableCell>
                    <TableCell className="font-medium text-sm">{n.title}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="uppercase text-[10px]">
                        {n.category}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={n.deliveryStatus === "Opened" ? "secondary" : "outline"}
                        className={
                          n.deliveryStatus === "Opened"
                            ? "text-[10px] text-emerald-700 dark:text-emerald-400"
                            : "text-[10px]"
                        }
                      >
                        {n.deliveryStatus}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{n.at}</TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => setPreviewItem(n)}
                        >
                          Preview
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => handleResend(n.title)}
                        >
                          Resend
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Expandable Email Preview Dialog */}
      <Dialog
        open={previewItem !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewItem(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {previewItem ? (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2 text-xs">
                  <Badge variant="outline" className="uppercase text-[10px]">
                    {previewItem.category}
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {previewItem.deliveryStatus}
                  </Badge>
                </div>
                <DialogTitle className="mt-1 flex items-center gap-2 text-base">
                  <Mail className="h-4 w-4 text-primary" />
                  {previewItem.title}
                </DialogTitle>
                <DialogDescription className="font-mono text-[11px]">
                  To: {store.profile.email} · Via: {previewItem.channelLabel} · Sent: {previewItem.at}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-4 text-xs leading-relaxed">
                <p className="text-foreground">Hello {store.profile.fullName},</p>
                <p className="text-muted-foreground">{previewItem.body}</p>
                <div className="flex items-center gap-1.5 border-t border-border/60 pt-2.5 font-mono text-[11px] text-muted-foreground">
                  <Clock className="h-3 w-3" />
                  Message ID: {previewItem.id} · Signed DKIM/SPF · Apex Markets Operations
                </div>
              </div>
              <DialogFooter className="gap-2 sm:justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleResend(previewItem.title)}
                >
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  Resend Receipt
                </Button>
                <Button size="sm" onClick={() => setPreviewItem(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
