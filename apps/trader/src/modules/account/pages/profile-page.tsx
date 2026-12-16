"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Building2,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Monitor,
  Moon,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  User,
  UserCheck,
} from "lucide-react";
import {
  deriveInitials,
  validateAvatarFile,
  validatePasswordChange,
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, formatUsd } from "@/components/trader/shared";
import { useToast } from "@/hooks/use-toast";
import {
  changeTraderPassword,
  resetTraderDemoStore,
  revokeSession,
  toggleTraderDarkMode,
  updateNotificationPrefs,
  updateProfileSettings,
  useTraderStore,
} from "@/lib/trader-store";

const TIMEZONE_OPTIONS = [
  "America/New_York (UTC-5)",
  "Europe/London (UTC+0)",
  "Europe/Frankfurt (UTC+1)",
  "Asia/Dubai (UTC+4)",
  "Asia/Singapore (UTC+8)",
  "Asia/Tokyo (UTC+9)",
  "Australia/Sydney (UTC+10)",
  "UTC (Coordinated Universal Time)",
];

const CURRENCY_OPTIONS = ["USD", "EUR", "GBP"];
const LANGUAGE_OPTIONS = [
  "English (US)",
  "English (UK)",
  "العربية (Arabic · RTL)",
  "Spanish",
  "German",
];

function kycBadgeMeta(status: string): {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
} {
  switch (status) {
    case "verified":
      return { label: "KYC Verified", variant: "default" };
    case "in_review":
      return { label: "KYC In Review", variant: "secondary" };
    case "action_required":
      return { label: "KYC Action Required", variant: "destructive" };
    default:
      return { label: "KYC Not Started", variant: "outline" };
  }
}

export function ProfilePage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fullName, setFullName] = useState(store.profile.fullName);
  const [email, setEmail] = useState(store.profile.email);
  const [phone, setPhone] = useState(store.profile.phone);
  const [country, setCountry] = useState(store.profile.country);
  const [timezone, setTimezone] = useState(store.profile.timezone);
  const [preferredCurrency, setPreferredCurrency] = useState(
    store.profile.preferredCurrency ?? "USD",
  );
  const [preferredLanguage, setPreferredLanguage] = useState(
    store.profile.preferredLanguage ?? "English (US)",
  );
  const [bio, setBio] = useState(store.profile.bio ?? "");
  const [billingAddress, setBillingAddress] = useState(
    store.profile.billingAddress ?? "548 Market St, Suite 41200, San Francisco, CA 94104",
  );
  const [publicHandle, setPublicHandle] = useState(
    store.profile.publicHandle ?? store.profile.fullName,
  );
  const [publicOptIn, setPublicOptIn] = useState(
    store.profile.publicLeaderboardOptIn ?? true,
  );

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const profileSignature = JSON.stringify({
    fullName: store.profile.fullName,
    email: store.profile.email,
    phone: store.profile.phone,
    country: store.profile.country,
    timezone: store.profile.timezone,
    preferredCurrency: store.profile.preferredCurrency ?? "USD",
    preferredLanguage: store.profile.preferredLanguage ?? "English (US)",
    bio: store.profile.bio ?? "",
    billingAddress: store.profile.billingAddress ?? "548 Market St, Suite 41200, San Francisco, CA 94104",
    publicHandle: store.profile.publicHandle ?? store.profile.fullName,
    publicLeaderboardOptIn: store.profile.publicLeaderboardOptIn ?? true,
  });

  // Resync controlled inputs if workspace is reset or updated externally.
  const [lastSyncedSig, setLastSyncedSig] = useState(profileSignature);
  if (lastSyncedSig !== profileSignature) {
    setLastSyncedSig(profileSignature);
    setFullName(store.profile.fullName);
    setEmail(store.profile.email);
    setPhone(store.profile.phone);
    setCountry(store.profile.country);
    setTimezone(store.profile.timezone);
    setPreferredCurrency(store.profile.preferredCurrency ?? "USD");
    setPreferredLanguage(store.profile.preferredLanguage ?? "English (US)");
    setBio(store.profile.bio ?? "");
    setBillingAddress(
      store.profile.billingAddress ?? "548 Market St, Suite 41200, San Francisco, CA 94104",
    );
    setPublicHandle(store.profile.publicHandle ?? store.profile.fullName);
    setPublicOptIn(store.profile.publicLeaderboardOptIn ?? true);
  }

  const kycLocked = store.kyc.status === "verified";
  const recordSlug =
    (store.profile.publicHandle || store.profile.fullName)
      .toLowerCase()
      .replace(/^@/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "trader";

  const initials = deriveInitials(store.profile.fullName);
  const kycBadge = kycBadgeMeta(store.kyc.status);
  const activeAccountsCount = store.accounts.filter(
    (a) => a.status === "active",
  ).length;
  const totalWithdrawn = store.accounts.reduce(
    (sum, acc) => sum + acc.totalWithdrawnUsd,
    0,
  );

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateAvatarFile({ type: file.type, size: file.size });
    if (!validation.ok) {
      toast({
        title: "Invalid avatar image",
        description: validation.error,
        variant: "destructive",
      });
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl === "string") {
        updateProfileSettings({ avatarUrl: dataUrl });
        toast({
          title: "Profile photo updated",
          description: "Your avatar has been updated across the trader workspace.",
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemoveAvatar = () => {
    updateProfileSettings({ avatarUrl: undefined });
    toast({ title: "Profile photo removed" });
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const checked = validateProfileUpdate({ fullName, email, phone });
    if (!checked.ok) {
      toast({
        title: "Could not save profile",
        description: checked.error,
        variant: "destructive",
      });
      return;
    }
    const nextRtl = preferredLanguage.includes("العربية");
    const effectiveFullName = kycLocked ? store.profile.fullName : checked.fullName;
    const effectiveCountry = kycLocked
      ? store.profile.country
      : country.trim() || store.profile.country;
    updateProfileSettings({
      fullName: effectiveFullName,
      email: checked.email ?? store.profile.email,
      phone: checked.phone ?? "",
      country: effectiveCountry,
      timezone,
      preferredCurrency,
      preferredLanguage,
      rtlEnabled: nextRtl,
      bio: bio.trim(),
      billingAddress: billingAddress.trim(),
      publicHandle: publicHandle.trim() || effectiveFullName,
      publicLeaderboardOptIn: publicOptIn,
    });
    setLastSyncedSig(
      JSON.stringify({
        fullName: effectiveFullName,
        email: checked.email ?? store.profile.email,
        phone: checked.phone ?? "",
        country: effectiveCountry,
        timezone,
        preferredCurrency,
        preferredLanguage,
        bio: bio.trim(),
        billingAddress: billingAddress.trim(),
        publicHandle: publicHandle.trim() || effectiveFullName,
        publicLeaderboardOptIn: publicOptIn,
      }),
    );
    toast({
      title: "Profile saved",
      description: "Personal details, billing address, and privacy preferences updated.",
    });
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePasswordChange({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!check.ok) {
      toast({
        title: "Password check failed",
        description: check.error,
        variant: "destructive",
      });
      return;
    }
    changeTraderPassword();
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    toast({
      title: "Password updated",
      description: "Your workspace credentials have been rotated.",
    });
  };

  const copyText = (label: string, val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: `${label} copied`, description: val });
  };

  const handleResetDemo = () => {
    resetTraderDemoStore();
    toast({
      title: "Demo workspace restored",
      description: "All accounts, profile defaults, and activity reset to baseline.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Profile & User Settings"
        description="Manage your trader identity, avatar, regional settings, notification channels, and security controls."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/trader-record/${recordSlug}`}>
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                Public Track Record
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/verification">
                <UserCheck className="mr-1.5 h-3.5 w-3.5" />
                KYC Status
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/profile-security">
                <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                Security Hub
              </Link>
            </Button>
          </div>
        }
      />

      {/* Profile Summary Hero */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative w-fit">
                <Avatar className="h-20 w-20 border-2 border-border">
                  {store.profile.avatarUrl ? (
                    <AvatarImage
                      src={store.profile.avatarUrl}
                      alt={store.profile.fullName}
                      className="object-cover"
                    />
                  ) : null}
                  <AvatarFallback className="bg-primary/10 text-xl font-semibold text-primary">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Upload profile photo"
                  title="Upload profile photo"
                  className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-sm transition-transform hover:scale-105"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                  aria-label="Select profile image"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-xl font-semibold text-foreground">
                    {store.profile.fullName}
                  </h2>
                  <Badge variant={kycBadge.variant}>{kycBadge.label}</Badge>
                  <Badge
                    variant={store.profile.twoFactorEnabled ? "secondary" : "outline"}
                  >
                    {store.profile.twoFactorEnabled ? "2FA Active" : "2FA Off"}
                  </Badge>
                  <Badge
                    variant={store.taxResidency.status === "signed" ? "secondary" : "outline"}
                    className={
                      store.taxResidency.status === "signed"
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-amber-700 dark:text-amber-400"
                    }
                  >
                    {store.taxResidency.formType}{" "}
                    {store.taxResidency.status === "signed" ? "Signed" : "Pending"}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" />
                    {store.profile.email}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5" />
                    {store.profile.tenantName}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    ID: {store.profile.traderId}
                  </span>
                </div>
                {store.profile.bio ? (
                  <p className="max-w-2xl text-xs text-muted-foreground">
                    {store.profile.bio}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {store.profile.avatarUrl ? (
                <Button variant="ghost" size="sm" onClick={handleRemoveAvatar}>
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Remove Photo
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyText("Referral Code", store.profile.referralCode)}
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                {store.profile.referralCode}
              </Button>
            </div>
          </div>

          <Separator className="my-5" />

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
              <div className="text-[11px] text-muted-foreground">Active Accounts</div>
              <div className="mt-1 text-lg font-semibold tabular-nums">
                {activeAccountsCount}
              </div>
            </div>
            <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
              <div className="text-[11px] text-muted-foreground">Total Withdrawn</div>
              <div className="mt-1 text-lg font-semibold tabular-nums">
                {formatUsd(totalWithdrawn)}
              </div>
            </div>
            <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
              <div className="text-[11px] text-muted-foreground">Timezone</div>
              <div className="mt-1 truncate text-xs font-semibold">
                {store.profile.timezone}
              </div>
            </div>
            <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
              <div className="text-[11px] text-muted-foreground">Active Sessions</div>
              <div className="mt-1 text-lg font-semibold tabular-nums">
                {store.sessions.length}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Profile & Settings Tabs */}
      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 sm:inline-flex sm:h-9 sm:w-fit">
          <TabsTrigger value="profile" className="gap-1.5 px-2 py-1.5 text-xs sm:px-3 sm:py-1 sm:text-sm">
            <User className="hidden h-3.5 w-3.5 sm:inline" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="preferences" className="gap-1.5 px-2 py-1.5 text-xs sm:px-3 sm:py-1 sm:text-sm">
            <SlidersHorizontal className="hidden h-3.5 w-3.5 sm:inline" />
            Preferences
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-1.5 px-2 py-1.5 text-xs sm:px-3 sm:py-1 sm:text-sm">
            <ShieldCheck className="hidden h-3.5 w-3.5 sm:inline" />
            Security
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Personal Details */}
        <TabsContent value="profile" className="space-y-4">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Personal &amp; Regional Details</CardTitle>
                <CardDescription>
                  Update your trader profile information, contact details, and regional formatting defaults.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="prof-name">Full Legal Name</Label>
                        {kycLocked ? (
                          <Badge variant="secondary" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                            <Lock className="mr-1 h-2.5 w-2.5" />
                            KYC Verified
                          </Badge>
                        ) : null}
                      </div>
                      <Input
                        id="prof-name"
                        value={fullName}
                        disabled={kycLocked}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                      {kycLocked ? (
                        <p className="text-[11px] text-muted-foreground">
                          Locked to verified government ID.{" "}
                          <Link href="/support" className="font-medium text-primary hover:underline">
                            Open support ticket for legal name change
                          </Link>
                        </p>
                      ) : null}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-email">Email Address</Label>
                      <Input
                        id="prof-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-phone">Phone Number</Label>
                      <Input
                        id="prof-phone"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="prof-country">Country / Jurisdiction</Label>
                        {kycLocked ? (
                          <Badge variant="secondary" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                            <Lock className="mr-1 h-2.5 w-2.5" />
                            KYC Verified
                          </Badge>
                        ) : null}
                      </div>
                      <Input
                        id="prof-country"
                        value={country}
                        disabled={kycLocked}
                        onChange={(e) => setCountry(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="prof-billing">Billing &amp; Invoice Address</Label>
                    <Input
                      id="prof-billing"
                      value={billingAddress}
                      onChange={(e) => setBillingAddress(e.target.value)}
                      placeholder="Street, City, State/Province, Postal Code"
                    />
                  </div>

                  <div className="grid gap-4 rounded-xl border border-border/80 bg-muted/20 p-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-handle">Public Leaderboard &amp; Track Record Handle</Label>
                      <Input
                        id="prof-handle"
                        value={publicHandle}
                        onChange={(e) => setPublicHandle(e.target.value)}
                        placeholder="e.g. AlexRiveraFX"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 pt-1 sm:pt-5">
                      <div className="text-xs">
                        <div className="font-medium text-foreground">Show on Public Leaderboard</div>
                        <div className="text-[11px] text-muted-foreground">
                          Turn off to mask your name in global standings
                        </div>
                      </div>
                      <Switch
                        checked={publicOptIn}
                        onCheckedChange={setPublicOptIn}
                        aria-label="Toggle public leaderboard visibility"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-tz">Timezone</Label>
                      <Select value={timezone} onValueChange={setTimezone}>
                        <SelectTrigger id="prof-tz" className="w-full">
                          <SelectValue placeholder="Select timezone" />
                        </SelectTrigger>
                        <SelectContent>
                          {Array.from(new Set([timezone, ...TIMEZONE_OPTIONS])).map(
                            (tz) => (
                              <SelectItem key={tz} value={tz}>
                                {tz}
                              </SelectItem>
                            ),
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-currency">Display Currency</Label>
                      <Select
                        value={preferredCurrency}
                        onValueChange={setPreferredCurrency}
                      >
                        <SelectTrigger id="prof-currency" className="w-full">
                          <SelectValue placeholder="Currency" />
                        </SelectTrigger>
                        <SelectContent>
                          {CURRENCY_OPTIONS.map((curr) => (
                            <SelectItem key={curr} value={curr}>
                              {curr}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-lang">Portal Language</Label>
                      <Select
                        value={preferredLanguage}
                        onValueChange={setPreferredLanguage}
                      >
                        <SelectTrigger id="prof-lang" className="w-full">
                          <SelectValue placeholder="Language" />
                        </SelectTrigger>
                        <SelectContent>
                          {LANGUAGE_OPTIONS.map((lang) => (
                            <SelectItem key={lang} value={lang}>
                              {lang}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="prof-bio">Trader Desk Bio &amp; Strategy Note</Label>
                    <Textarea
                      id="prof-bio"
                      rows={3}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Describe your primary trading sessions, setups, or risk rules..."
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Button type="submit">
                      <Check className="mr-1.5 h-4 w-4" />
                      Save Profile
                    </Button>
                    <Button variant="ghost" size="sm" asChild>
                      <Link href="/account-settings">Compact Account Settings</Link>
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <UserCheck className="h-4 w-4 text-primary" />
                    KYC &amp; Identity Record
                  </CardTitle>
                  <CardDescription>
                    Linked verification profile used for funded payouts.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Verification State</span>
                    <Badge variant={kycBadge.variant}>{kycBadge.label}</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Document</span>
                    <span className="font-medium">
                      {store.kyc.documentType} ••••{store.kyc.documentLast4}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Jurisdiction</span>
                    <span className="font-medium">{store.kyc.country}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Tax Residency ({store.taxResidency.formType})</span>
                    <Badge
                      variant={store.taxResidency.status === "signed" ? "secondary" : "outline"}
                      className="text-[10px]"
                    >
                      {store.taxResidency.status === "signed"
                        ? `Signed · TIN ••••${store.taxResidency.tinLast4}`
                        : "Signature Pending"}
                    </Badge>
                  </div>
                  <Separator />
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link href="/verification">Manage KYC</Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link href="/tax-residency">Tax Form</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Globe className="h-4 w-4 text-primary" />
                    Workspace Sandbox
                  </CardTitle>
                  <CardDescription>
                    Restore local seed accounts, trades, and profile defaults.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="sm" className="w-full">
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                        Reset Demo Workspace
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Reset all demo portal data?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This restores seed accounts, open positions, trade history, payouts, and default profile details.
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
        </TabsContent>

        {/* Tab 2: Preferences & Alerts */}
        <TabsContent value="preferences" className="space-y-4">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  {store.profile.darkMode ? (
                    <Moon className="h-4 w-4 text-primary" />
                  ) : (
                    <Sun className="h-4 w-4 text-primary" />
                  )}
                  Workspace Appearance
                </CardTitle>
                <CardDescription>
                  Switch between light and dark trading surfaces.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-border p-3.5">
                  <div>
                    <div className="text-sm font-medium">Dark Mode</div>
                    <div className="text-xs text-muted-foreground">
                      Reduces glare during overnight Asia/London sessions
                    </div>
                  </div>
                  <Switch
                    checked={store.profile.darkMode}
                    onCheckedChange={(checked) => toggleTraderDarkMode(checked)}
                    aria-label="Toggle dark mode"
                  />
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/withdrawal-methods">Withdrawal Methods</Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/comms-history">Communication History</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Bell className="h-4 w-4 text-primary" />
                  Notification Channels &amp; Alerts
                </CardTitle>
                <CardDescription>
                  Control drawdown, payout, and economic blackout notices.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y">
                {[
                  {
                    key: "drawdownAlerts" as const,
                    label: "Drawdown Buffer Warnings (75%+)",
                    desc: "Immediate warning when daily or max loss approaches threshold",
                  },
                  {
                    key: "payoutUpdates" as const,
                    label: "Payout Approval & Settlement Alerts",
                    desc: "Status changes across payout requests and settlements",
                  },
                  {
                    key: "highImpactNews" as const,
                    label: "High-Impact News Blackout Alerts",
                    desc: "Pre-event reminders for funded execution restrictions",
                  },
                  {
                    key: "emailChannel" as const,
                    label: "Email Notifications",
                    desc: "Deliver security and operational notices to your inbox",
                  },
                  {
                    key: "pushChannel" as const,
                    label: "In-App Push Alerts",
                    desc: "Real-time workspace banners and notification badges",
                  },
                ].map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-4 py-3"
                  >
                    <div>
                      <div className="text-sm font-medium">{item.label}</div>
                      <div className="text-xs text-muted-foreground">{item.desc}</div>
                    </div>
                    <Switch
                      checked={store.profile.notifPrefs[item.key]}
                      onCheckedChange={(val) =>
                        updateNotificationPrefs({ [item.key]: val })
                      }
                      aria-label={item.label}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 3: Security & Sessions */}
        <TabsContent value="security" className="space-y-4">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Lock className="h-4 w-4 text-primary" />
                  Password &amp; Credentials
                </CardTitle>
                <CardDescription>
                  Last updated {store.profile.passwordUpdatedAt ?? "2026-11-10"}. Use at least 8 characters with an uppercase letter and a number.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="pwd-current">Current Password</Label>
                    <Input
                      id="pwd-current"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="pwd-new">New Password</Label>
                      <Input
                        id="pwd-new"
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min 8 chars, 1 upper, 1 digit"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pwd-confirm">Confirm New Password</Label>
                      <Input
                        id="pwd-confirm"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                      />
                    </div>
                  </div>
                  <Button type="submit" size="sm">
                    Update Password
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Multi-Factor &amp; API Access
                </CardTitle>
                <CardDescription>
                  Protect withdrawals, account credentials, and read-only analytics tokens.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-border p-3.5">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-medium">
                      Authenticator 2FA (TOTP)
                      <Badge
                        variant={
                          store.profile.twoFactorEnabled ? "default" : "secondary"
                        }
                      >
                        {store.profile.twoFactorEnabled ? "Enabled" : "Off"}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Required before payout destination edits and withdrawal requests
                    </div>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/2fa-setup">Configure</Link>
                  </Button>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border p-3.5">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-medium">
                      Read-Only API Tokens
                      <Badge variant="outline">
                        {store.apiTokens.filter((t) => t.status === "active").length}{" "}
                        active
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Scoped journal &amp; trade analytics access keys
                    </div>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/api-tokens">Manage Keys</Link>
                  </Button>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border p-3.5">
                  <div>
                    <div className="text-sm font-medium">
                      MT5 / cTrader / TradeLocker Logins
                    </div>
                    <div className="text-xs text-muted-foreground">
                      View server endpoints and investor passwords
                    </div>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/trading-credentials">
                      <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                      Credentials
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Active Authenticated Sessions</CardTitle>
                <CardDescription>
                  Review signed-in browsers and revoke unfamiliar devices immediately.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/sessions">Full Sessions View</Link>
              </Button>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Device</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>IP Address</TableHead>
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
                      <TableCell className="text-xs text-muted-foreground">
                        {ses.location}
                      </TableCell>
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
        </TabsContent>
      </Tabs>
    </div>
  );
}
