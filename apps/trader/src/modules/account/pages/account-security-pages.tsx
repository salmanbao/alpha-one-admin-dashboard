"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Ban,
  Bell,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Monitor,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { validateProfileUpdate } from "@pfaas/platform-core";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  updateNotificationPrefs,
  updateProfileSettings,
  useTraderStore,
} from "@/lib/trader-store";
import {
  filterNotifications,
  type NotificationFilter,
} from "@/lib/trader-flow-helpers";
import { AccountContextBar, PageHeader } from "@/components/trader/shared";

export function AccountSettingsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [name, setName] = useState(store.profile.fullName);
  const [email, setEmail] = useState(store.profile.email);
  const [phone, setPhone] = useState(store.profile.phone);
  const [country, setCountry] = useState(store.profile.country);
  const [timezone, setTimezone] = useState(store.profile.timezone);
  const [language, setLanguage] = useState(store.profile.preferredLanguage ?? "English (US)");
  const [rtlEnabled, setRtlEnabled] = useState(Boolean(store.profile.rtlEnabled));
  const [bio, setBio] = useState(store.profile.bio ?? "");

  const profileSig = JSON.stringify({
    fullName: store.profile.fullName,
    email: store.profile.email,
    phone: store.profile.phone,
    country: store.profile.country,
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
      fullName: check.fullName,
      email: check.email ?? store.profile.email,
      phone: check.phone ?? "",
      country: country.trim() || store.profile.country,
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
        description="Manage personal details, regional timezone, demo sandbox state, and security controls."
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
            <CardTitle className="text-base">Trader Profile</CardTitle>
            <CardDescription>Trader ID {store.profile.traderId}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="set-name">Full Legal Name</Label>
                  <Input id="set-name" value={name} onChange={(e) => setName(e.target.value)} />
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
                  <Label htmlFor="set-country">Country</Label>
                  <Input id="set-country" value={country} onChange={(e) => setCountry(e.target.value)} />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="set-tz">Display Timezone</Label>
                  <Input id="set-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="set-lang">Interface Language</Label>
                  <select
                    id="set-lang"
                    value={language}
                    onChange={(e) => {
                      const nextLang = e.target.value;
                      setLanguage(nextLang);
                      setRtlEnabled(nextLang.includes("العربية"));
                    }}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="English (US)">English (US)</option>
                    <option value="العربية (Arabic · RTL)">العربية (Arabic · RTL)</option>
                    <option value="Español (ES)">Español (ES)</option>
                    <option value="Deutsch (DE)">Deutsch (DE)</option>
                    <option value="Français (FR)">Français (FR)</option>
                  </select>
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
  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile & Security Hub"
        description="Configure multi-factor authentication, active devices, and read-only API tokens."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/profile">Open My Profile</Link>
          </Button>
        }
      />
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
          <CardContent>
            <Button variant="outline" size="sm" asChild>
              <Link href="/2fa-setup">Manage 2FA</Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Active Sessions ({store.sessions.length})</CardTitle>
            <CardDescription>Monitor browser & mobile device sign-ins</CardDescription>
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
  const [code, setCode] = useState("482910");

  const toggle2FA = () => {
    const next = !store.profile.twoFactorEnabled;
    updateProfileSettings({ twoFactorEnabled: next });
    toast({
      title: next ? "Two-Factor Authentication Enabled" : "Two-Factor Authentication Disabled",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Two-Factor Authentication (2FA)"
        description="Protect payout requests, withdrawal address edits, and login sessions with TOTP."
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
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs">
            Secret Key: JBSW Y3DP EHPK 3PXP (Apex Markets TOTP)
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="totp-code">6-Digit Verification Code</Label>
            <Input
              id="totp-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={6}
            />
          </div>
          <Button onClick={toggle2FA}>
            {store.profile.twoFactorEnabled ? "Rotate / Disable 2FA" : "Verify & Enable 2FA"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function SessionsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Active Sessions"
        description="Inspect authenticated browsers and revoke untrusted sessions immediately."
      />
      <Card>
        <CardContent className="pt-4">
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
    </div>
  );
}

export function ApiTokensPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [name, setName] = useState("");

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createApiToken(name || "Portfolio Sync Key", ["accounts:read", "trades:read"]);
    setName("");
    toast({ title: `Token created: ${created.prefix}` });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Read-Only API Tokens"
        description="Generate scoped tokens for third-party trade journals and portfolio trackers."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Create New Token</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="flex gap-2">
            <Input
              placeholder="Token label (e.g. TradeZella Sync)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="max-w-sm"
            />
            <Button type="submit">
              <Plus className="mr-1.5 h-4 w-4" />
              Generate Key
            </Button>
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
                    <div className="font-mono text-[11px] text-muted-foreground">ID {t.id}</div>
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
    </div>
  );
}

export function TradingCredentialsPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const [showPasswords, setShowPasswords] = useState(false);
  const acc =
    store.accounts.find((a) => a.id === params.get("id")) ?? getActiveAccount(store);

  const copyText = (label: string, val: string, isSecret = false) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({
      title: `${label} copied`,
      description: isSecret ? "Copied securely to clipboard." : val,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Login Credentials"
        description="Server endpoints, MT5/cTrader/TradeLocker account numbers, and read-only investor passwords."
      />
      <AccountContextBar />

      <Card className="max-w-2xl">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-primary" />
            {acc.platform} Bridge Credentials — {acc.id}
          </CardTitle>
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
            { label: "Broker Server", val: acc.server, isSecret: false },
            { label: "Account Login ID", val: acc.loginId, isSecret: false },
            { label: "Trader Password", val: "ApX#9241!Trd", isSecret: true },
            { label: "Investor (Read-Only) Password", val: "Inv#4409!Obs", isSecret: true },
          ].map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-2.5"
            >
              <div>
                <div className="text-xs text-muted-foreground">{row.label}</div>
                <div className="font-mono font-semibold">
                  {row.isSecret && !showPasswords ? "••••••••••••" : row.val}
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyText(row.label, row.val, row.isSecret)}
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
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

  const handleSaveChannels = (e: React.FormEvent) => {
    e.preventDefault();
    updateNotificationPrefs({
      telegramHandle: telegramHandle.trim(),
      discordHandle: discordHandle.trim(),
      nearBreachThresholdPct: Number(thresholdPct) || 75,
    });
    toast({
      title: "Alert channels saved",
      description: `Near-breach trigger set to ${thresholdPct}% of daily drawdown limit.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Preferences"
        description="Configure near-breach drawdown alerts, phase transitions, and Telegram / Discord delivery channels."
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
              { key: "pushChannel" as const, label: "In-App Push Alerts" },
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
            <CardTitle className="text-base">Telegram, Discord &amp; Risk Thresholds</CardTitle>
            <CardDescription>
              Connect instant messenger handles for sub-second near-breach and phase-passed alerts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveChannels} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="notif-threshold">Near-Breach Alert Trigger (% of Daily Loss Limit)</Label>
                <select
                  id="notif-threshold"
                  value={thresholdPct}
                  onChange={(e) => setThresholdPct(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="65">65% (Conservative Early Warning)</option>
                  <option value="75">75% (Recommended Default)</option>
                  <option value="85">85% (Urgent Critical Warning)</option>
                </select>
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
              <Button type="submit">Save Delivery Settings</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function CommsHistoryPage() {
  const store = useTraderStore();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Communication History"
        description="Chronological log of system emails, risk advisories, and payout notices sent to your profile."
      />
      <Card>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Channel</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Sent</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {store.notifications.map((n) => (
                <TableRow key={n.id}>
                  <TableCell className="text-xs">Email + Portal</TableCell>
                  <TableCell className="font-medium text-sm">{n.title}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="uppercase text-[10px]">
                      {n.category}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground">{n.at}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
