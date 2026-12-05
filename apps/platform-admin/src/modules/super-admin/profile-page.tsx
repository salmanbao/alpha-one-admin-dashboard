"use client";

/**
 * Platform Operator Profile Page — personal account, avatar, preferences,
 * role scope, and active console sessions.
 */

import { useRef, useState } from "react";
import {
  Bell,
  Camera,
  Check,
  Clock,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Monitor,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  User,
  Users,
} from "lucide-react";
import {
  deriveInitials,
  validateAvatarFile,
  validatePasswordChange,
  validateProfileUpdate,
} from "@pfaas/platform-core";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { useConsoleStore } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";

interface OperatorDetails {
  phone: string;
  timezone: string;
  deskNote: string;
}

const DEFAULT_DETAILS: OperatorDetails = {
  phone: "+1 (415) 702-8840",
  timezone: "UTC (Coordinated Universal Time)",
  deskNote: "Primary Risk, Payout Governance & Incident Escalation Operator",
};

function readOperatorDetails(userId: string): OperatorDetails {
  if (typeof window === "undefined") return DEFAULT_DETAILS;
  try {
    const raw = window.localStorage.getItem(
      `pfaas:platformProfileDetails:${userId}`,
    );
    if (raw) {
      return { ...DEFAULT_DETAILS, ...(JSON.parse(raw) as Partial<OperatorDetails>) };
    }
  } catch { /* ignore */ }
  return DEFAULT_DETAILS;
}

const PREF_DEFAULTS: Record<string, boolean> = {
  "Critical security alerts": true,
  "Approval queue notices": true,
  "Incident & kill-switch digests": true,
  "Audit export confirmations": false,
  "In-app notification sound": false,
};

function readOperatorPrefs(userId: string): Record<string, boolean> {
  if (typeof window === "undefined") return PREF_DEFAULTS;
  try {
    const raw = window.localStorage.getItem(
      `pfaas:platformProfilePrefs:${userId}`,
    );
    if (raw) {
      return { ...PREF_DEFAULTS, ...(JSON.parse(raw) as Record<string, boolean>) };
    }
  } catch { /* ignore */ }
  return PREF_DEFAULTS;
}

function readOperatorPasswordUpdatedAt(userId: string): string {
  if (typeof window === "undefined") return "2026-11-23";
  try {
    return (
      window.localStorage.getItem(`pfaas:platformPasswordUpdatedAt:${userId}`) ??
      "2026-11-23"
    );
  } catch {
    return "2026-11-23";
  }
}

export function ProfilePage() {
  const { user, tenant, updateUser, navigate, themeMode, setThemeMode } =
    usePlatform();
  const { sessions } = useConsoleStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    user.avatarUrl ?? null,
  );
  const [displayName, setDisplayName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [details, setDetails] = useState<OperatorDetails>(() =>
    readOperatorDetails(user.id),
  );
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() =>
    readOperatorPrefs(user.id),
  );
  const [passwordUpdatedAt, setPasswordUpdatedAt] = useState<string>(() =>
    readOperatorPasswordUpdatedAt(user.id),
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Resync controlled state if user switcher selects another operator.
  const [lastUserId, setLastUserId] = useState(user.id);
  if (lastUserId !== user.id) {
    setLastUserId(user.id);
    setAvatarUrl(user.avatarUrl ?? null);
    setDisplayName(user.name);
    setEmail(user.email);
    setDetails(readOperatorDetails(user.id));
    setPrefs(readOperatorPrefs(user.id));
    setPasswordUpdatedAt(readOperatorPasswordUpdatedAt(user.id));
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateAvatarFile({ type: file.type, size: file.size });
    if (!validation.ok) {
      toast({
        title: "Invalid avatar file",
        description: validation.error,
        variant: "destructive",
      });
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const url = ev.target?.result;
      if (typeof url === "string") {
        setAvatarUrl(url);
        updateUser({ avatarUrl: url });
        toast({
          title: "Avatar updated",
          description: "Your operator profile photo has been updated.",
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemoveAvatar = () => {
    setAvatarUrl(null);
    updateUser({ avatarUrl: undefined });
    toast({
      title: "Avatar removed",
      description: "Reverted to operator initials.",
    });
  };

  const saveProfile = () => {
    const check = validateProfileUpdate({
      fullName: displayName,
      email,
      phone: details.phone,
    });
    if (!check.ok) {
      toast({
        title: "Validation error",
        description: check.error,
        variant: "destructive",
      });
      return;
    }
    updateUser({
      name: check.fullName,
      email: check.email ?? user.email,
      initials: deriveInitials(check.fullName),
    });
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          `pfaas:platformProfileDetails:${user.id}`,
          JSON.stringify(details),
        );
      } catch { /* ignore */ }
    }
    toast({
      title: "Profile saved",
      description: "Your operator identity and preferences have been updated.",
    });
  };

  const togglePref = (label: string, val: boolean) => {
    const next = { ...prefs, [label]: val };
    setPrefs(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          `pfaas:platformProfilePrefs:${user.id}`,
          JSON.stringify(next),
        );
      } catch { /* ignore */ }
    }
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
        title: "Password update failed",
        description: check.error,
        variant: "destructive",
      });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    setPasswordUpdatedAt(today);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          `pfaas:platformPasswordUpdatedAt:${user.id}`,
          today,
        );
      } catch { /* ignore */ }
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    toast({
      title: "Password updated",
      description: "Your operator console credentials have been rotated.",
    });
  };

  const mfaState = user.mfa ?? "enabled";

  return (
    <Page>
      <PageHeader
        title="My Profile"
        description="Manage your operator identity, avatar, console preferences, and security settings."
        icon={User}
      />
      <PageContent>
        {/* Operator Header Card */}
        <Card>
          <CardContent className="p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative w-fit">
                <Avatar className="h-20 w-20 border-2 border-border">
                  {avatarUrl ? (
                    <AvatarImage
                      src={avatarUrl}
                      alt={user.name}
                      className="object-cover"
                    />
                  ) : null}
                  <AvatarFallback className="bg-primary/10 text-xl font-bold text-primary">
                    {user.initials}
                  </AvatarFallback>
                </Avatar>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-sm transition-transform hover:scale-110"
                  aria-label="Upload avatar"
                  title="Upload avatar"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                  aria-label="Choose avatar file"
                />
              </div>

              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-foreground">
                    {user.name}
                  </h2>
                  <StatusBadge tone="info">{user.application}</StatusBadge>
                  <StatusBadge
                    tone={mfaState === "enabled" ? "success" : "warning"}
                  >
                    MFA {mfaState}
                  </StatusBadge>
                  {user.roles.map((r) => (
                    <Badge key={r} variant="outline" className="text-[10px]">
                      {r.replace("-", " ")}
                    </Badge>
                  ))}
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5" /> {user.email}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" /> Last active:{" "}
                    {new Date(user.lastActiveAt).toLocaleString()}
                  </span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {details.deskNote}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {avatarUrl ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleRemoveAvatar}
                    className="gap-1.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove photo
                  </Button>
                ) : null}
                <Button size="sm" onClick={saveProfile} className="gap-1.5">
                  <Check className="h-4 w-4" /> Save
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Edit Profile Details */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <span className="text-sm font-medium">
              Personal Details &amp; Console Settings
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("global-defaults")}
              >
                <Settings className="mr-1.5 h-3.5 w-3.5" /> Global Defaults
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("operator-directory")}
              >
                <Users className="mr-1.5 h-3.5 w-3.5" /> Operator Directory
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="op-name">Display Name</Label>
                <Input
                  id="op-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="op-email">Email</Label>
                <Input
                  id="op-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="op-phone">Direct Escalation Phone</Label>
                <Input
                  id="op-phone"
                  value={details.phone}
                  onChange={(e) =>
                    setDetails((d) => ({ ...d, phone: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="op-tz">Operator Timezone</Label>
                <Input
                  id="op-tz"
                  value={details.timezone}
                  onChange={(e) =>
                    setDetails((d) => ({ ...d, timezone: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="op-note">Role Summary / Desk Note</Label>
                <Input
                  id="op-note"
                  value={details.deskNote}
                  onChange={(e) =>
                    setDetails((d) => ({ ...d, deskNote: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Saved operator identity changes apply immediately across the topbar and console navigation.
              </p>
              <Button size="sm" onClick={saveProfile} className="gap-1.5">
                <Check className="h-4 w-4" /> Save Changes
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Roles & Permissions */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4" />
                <span className="text-sm font-medium">
                  Roles &amp; Capabilities
                </span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={() => navigate("platform-roles")}
              >
                Platform Roles →
              </Button>
            </CardHeader>
            <CardContent>
              <p className="mb-2 text-xs text-muted-foreground">
                Assigned roles:
              </p>
              <div className="mb-3 flex flex-wrap gap-1">
                {user.roles.map((r) => (
                  <Badge key={r}>{r}</Badge>
                ))}
              </div>
              <p className="mb-2 text-xs text-muted-foreground">
                {user.permissions.length} platform capabilities granted
              </p>
              <div className="flex flex-wrap gap-1">
                {user.permissions.slice(0, 12).map((p) => (
                  <Badge key={p} variant="outline" className="text-[10px]">
                    {p}
                  </Badge>
                ))}
                {user.permissions.length > 12 ? (
                  <Badge variant="outline" className="text-[10px]">
                    +{user.permissions.length - 12} more
                  </Badge>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Console Context & Appearance */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4" />
                <span className="text-sm font-medium">
                  Console Context &amp; Appearance
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-white"
                  style={{ background: tenant.branding.primaryColor }}
                >
                  {tenant.branding.initials}
                </span>
                <div>
                  <p className="text-sm font-medium">
                    {tenant.id === "platform"
                      ? "Platform (Super Admin Realm)"
                      : tenant.branding.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {tenant.currency} · {tenant.timezone} · {tenant.locale}
                  </p>
                </div>
              </div>
              <Separator />
              <div className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Dark Theme</p>
                  <p className="text-xs text-muted-foreground">
                    Toggle high-contrast dark console surface
                  </p>
                </div>
                <Switch
                  checked={themeMode === "dark"}
                  onCheckedChange={(dark) =>
                    setThemeMode(dark ? "dark" : "light")
                  }
                  aria-label="Dark theme"
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* User Preferences */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4" />
              <span className="text-sm font-medium">
                Operator Notification Preferences
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              {
                label: "Critical security alerts",
                desc: "Immediate alerts on anomalous operator logins and bridge errors",
              },
              {
                label: "Approval queue notices",
                desc: "Notify when two-operator approvals await second sign-off",
              },
              {
                label: "Incident & kill-switch digests",
                desc: "Operational summaries when emergency controls or halts trigger",
              },
              {
                label: "Audit export confirmations",
                desc: "Email confirmation when sealed eDiscovery or compliance exports finish",
              },
              {
                label: "In-app notification sound",
                desc: "Audible ping for urgent payout exceptions and SLA warnings",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-md border p-3"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {item.label}
                  </p>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                </div>
                <Switch
                  checked={prefs[item.label] ?? false}
                  onCheckedChange={(v) => togglePref(item.label, v)}
                  aria-label={item.label}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Password & Credentials */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4" />
              <span className="text-sm font-medium">
                Password &amp; Console Credentials
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              Last updated {passwordUpdatedAt}
            </span>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="op-pwd-current">Current Password</Label>
                  <Input
                    id="op-pwd-current"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="op-pwd-new">New Password</Label>
                  <Input
                    id="op-pwd-new"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars, upper & number"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="op-pwd-confirm">Confirm New Password</Label>
                  <Input
                    id="op-pwd-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Requires at least 8 characters, one uppercase letter, and one digit.
                </p>
                <Button type="submit" size="sm">
                  Update Password
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Security & Active Console Sessions */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" />
              <span className="text-sm font-medium">
                Security &amp; Active Console Sessions
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("security-overview")}
              >
                <Lock className="mr-1.5 h-3.5 w-3.5" /> Security Overview
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("my-sessions")}
              >
                <KeyRound className="mr-1.5 h-3.5 w-3.5" /> Manage Sessions (
                {sessions.length})
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-3 rounded-md border p-3"
              >
                <div className="rounded-md bg-muted p-2">
                  <Monitor className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {s.device} · {s.browser}
                    </span>
                    {s.current ? (
                      <StatusBadge tone="success">Current</StatusBadge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {s.location} · {s.ip}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigate("my-sessions")}
                >
                  Inspect
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
