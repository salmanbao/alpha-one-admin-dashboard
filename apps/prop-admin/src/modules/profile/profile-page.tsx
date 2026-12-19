"use client";

/**
 * Profile Page — user account, avatar, preferences, sessions.
 *
 * Spec section 11. Includes avatar upload & removal (client-side preview),
 * display name/email/contact/timezone editing, notification preferences,
 * quick links to security/password settings, and revocable active sessions.
 */

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePlatform } from "@/lib/platform/platform-context";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  getPropRoleWorkspaceProfile,
  summarizePermissionsByDomain,
} from "@/lib/platform/prop-role-workspace";
import { openPropRoleGuide } from "@/components/shell/role-guide-sheet";
import { isEmailVerified, setEmailVerified } from "@/lib/email-verification";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/platform/status";
import {
  BookOpen,
  User,
  Shield,
  Bell,
  Settings,
  Camera,
  Monitor,
  Smartphone,
  Tablet,
  Globe,
  Clock,
  Mail,
  MapPin,
  Check,
  Trash2,
  KeyRound,
  Lock,
  RotateCcw,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { toast } from "@/hooks/use-toast";
import {
  deriveInitials,
  validateAvatarFile,
  validatePasswordChange,
  validateProfileUpdate,
} from "@pfaas/platform-core";

interface ExtraProfileDetails {
  phone: string;
  timezone: string;
  jobTitle: string;
}

const DEFAULT_EXTRA: ExtraProfileDetails = {
  phone: "+1 (212) 555-0194",
  timezone: "America/New_York (UTC-5)",
  jobTitle: "Operations & Risk Administrator",
};

const SEED_SESSIONS = [
  {
    id: "s1",
    device: "Desktop",
    browser: "Chrome 131",
    location: "New York, US",
    ip: "192.168.1.1",
    current: true,
    icon: Monitor,
    lastActive: "Active now",
  },
  {
    id: "s2",
    device: "Mobile",
    browser: "Safari iOS",
    location: "New York, US",
    ip: "10.0.0.42",
    current: false,
    icon: Smartphone,
    lastActive: "2h ago",
  },
  {
    id: "s3",
    device: "Tablet",
    browser: "Chrome Android",
    location: "London, UK",
    ip: "203.0.113.5",
    current: false,
    icon: Tablet,
    lastActive: "1d ago",
  },
];

function readExtraDetails(
  userId: string,
  fallbackTz: string,
  fallbackJobTitle: string,
): ExtraProfileDetails {
  const base = {
    ...DEFAULT_EXTRA,
    timezone: fallbackTz || DEFAULT_EXTRA.timezone,
    jobTitle: fallbackJobTitle || DEFAULT_EXTRA.jobTitle,
  };
  if (typeof window === "undefined") return base;
  try {
    const raw = window.localStorage.getItem(`pfaas:propProfileDetails:${userId}`);
    if (raw) return { ...base, ...(JSON.parse(raw) as Partial<ExtraProfileDetails>) };
  } catch { /* ignore */ }
  return base;
}

function readRevokedSessions(userId: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`pfaas:propRevokedSessions:${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch { /* ignore */ }
  return [];
}

const DEFAULT_PREFS: Record<string, boolean> = {
  "Email notifications": true,
  "In-app notifications": true,
  "Desktop notifications": false,
  "Weekly digest": true,
  "AI insight alerts": true,
};

function readPropPrefs(userId: string): Record<string, boolean> {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const stored =
      window.localStorage.getItem(`pfaas:propProfilePrefs:${userId}`) ??
      window.localStorage.getItem("pfaas:profilePrefs");
    if (stored) {
      return {
        ...DEFAULT_PREFS,
        ...(JSON.parse(stored) as Record<string, boolean>),
      };
    }
  } catch { /* ignore */ }
  return DEFAULT_PREFS;
}

function readPasswordUpdatedAt(userId: string): string {
  if (typeof window === "undefined") return "2026-11-12";
  try {
    return (
      window.localStorage.getItem(`pfaas:propPasswordUpdatedAt:${userId}`) ??
      "2026-11-12"
    );
  } catch {
    return "2026-11-12";
  }
}

export function ProfilePage() {
  const { user, tenant, updateUser, navigate, themeMode, setThemeMode } =
    usePlatform();
  const roleProfile = getPropRoleWorkspaceProfile(user.roles[0]);
  const canManageSettings = hasPermission(user, "settings.manage");
  const canReadAi = hasPermission(user, "ai.read");
  const domainSummaries = summarizePermissionsByDomain(user.permissions);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl ?? null);
  const [displayName, setDisplayName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [extra, setExtra] = useState<ExtraProfileDetails>(() =>
    readExtraDetails(user.id, tenant.timezone, roleProfile.label),
  );
  const [revokedIds, setRevokedIds] = useState<string[]>(() =>
    readRevokedSessions(user.id),
  );
  const [passwordUpdatedAt, setPasswordUpdatedAt] = useState<string>(() =>
    readPasswordUpdatedAt(user.id),
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Email verification indicator (audit D #5)
  const [emailVerified, setEmailVerifiedState] = useState(false);
  useEffect(() => {
    setEmailVerifiedState(isEmailVerified());
  }, []);

  const [prefs, setPrefs] = useState<Record<string, boolean>>(() =>
    readPropPrefs(user.id),
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        `pfaas:propProfilePrefs:${user.id}`,
        JSON.stringify(prefs),
      );
    } catch { /* ignore quota errors */ }
  }, [prefs, user.id]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Resync local edits when the active user changes (user switcher).
  const [lastUserId, setLastUserId] = useState(user.id);
  if (lastUserId !== user.id) {
    setLastUserId(user.id);
    setAvatarUrl(user.avatarUrl ?? null);
    setDisplayName(user.name);
    setEmail(user.email);
    setExtra(readExtraDetails(user.id, tenant.timezone, roleProfile.label));
    setRevokedIds(readRevokedSessions(user.id));
    setPrefs(readPropPrefs(user.id));
    setPasswordUpdatedAt(readPasswordUpdatedAt(user.id));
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
      const url = ev.target?.result as string;
      setAvatarUrl(url);
      updateUser({ avatarUrl: url });
      toast({
        title: "Avatar updated",
        description: "Your profile photo has been updated.",
      });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemoveAvatar = () => {
    setAvatarUrl(null);
    updateUser({ avatarUrl: undefined });
    toast({
      title: "Avatar removed",
      description: "Reverted to initials badge.",
    });
  };

  const saveProfile = () => {
    const check = validateProfileUpdate({
      fullName: displayName,
      email,
      phone: extra.phone,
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
          `pfaas:propProfileDetails:${user.id}`,
          JSON.stringify(extra),
        );
      } catch { /* ignore */ }
    }
    if (check.email && check.email.toLowerCase() !== user.email.toLowerCase()) {
      setEmailVerified(false);
      setEmailVerifiedState(false);
    }
    toast({
      title: "Profile saved",
      description: "Your profile and user settings have been saved.",
    });
  };

  const handleRevokeSession = (sessionId: string, device: string) => {
    const next = Array.from(new Set([...revokedIds, sessionId]));
    setRevokedIds(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          `pfaas:propRevokedSessions:${user.id}`,
          JSON.stringify(next),
        );
      } catch { /* ignore */ }
    }
    toast({
      title: "Session revoked",
      description: `${device} has been signed out.`,
    });
  };

  const handleRestoreSessions = () => {
    setRevokedIds([]);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(`pfaas:propRevokedSessions:${user.id}`);
      } catch { /* ignore */ }
    }
    toast({ title: "Active sessions refreshed" });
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
        window.localStorage.setItem(`pfaas:propPasswordUpdatedAt:${user.id}`, today);
      } catch { /* ignore */ }
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    toast({
      title: "Password updated",
      description: "Your workspace credentials have been updated.",
    });
  };

  const sessions = SEED_SESSIONS.filter((s) => !revokedIds.includes(s.id));

  return (
    <Page>
      <PageHeader
        title="Profile"
        description="Your account, preferences, and security."
        icon={User}
      />
      <PageContent>
        {/* Profile header with avatar upload */}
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
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <h2 className="text-lg font-semibold text-foreground">{user.name}</h2>
                  <span className="text-xs font-medium text-primary">{roleProfile.label}</span>
                  <span className="text-xs text-muted-foreground">· {roleProfile.accessScope}</span>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                  <Mail className="h-3.5 w-3.5" /> {user.email}
                  {emailVerified ? (
                    <StatusBadge tone="success">Verified</StatusBadge>
                  ) : (
                    <>
                      <StatusBadge tone="warning">Unverified</StatusBadge>
                      <Link
                        href="/verify-email"
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Verify now →
                      </Link>
                    </>
                  )}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground/70">
                  <Clock className="h-3 w-3" /> {extra.jobTitle} · Last active:{" "}
                  {new Date(user.lastActiveAt).toLocaleString()}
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

        {/* Edit profile form */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-sm font-medium">Edit Profile &amp; Contact Settings</span>
            <div className="flex flex-wrap gap-2">
              {canManageSettings ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("settings", { tab: "general" })}
                >
                  <Settings className="mr-1.5 h-3.5 w-3.5" /> Firm Settings
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openPropRoleGuide()}
                >
                  <BookOpen className="mr-1.5 h-3.5 w-3.5" /> Role Guide
                </Button>
              )}
              <Button size="sm" variant="outline" asChild>
                <Link href="/forgot-password">
                  <KeyRound className="mr-1.5 h-3.5 w-3.5" /> Reset Password
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="display-name">Display Name</Label>
                <Input
                  id="display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {emailVerified ? (
                    <StatusBadge tone="success">Verified</StatusBadge>
                  ) : (
                    <>
                      <StatusBadge tone="warning">Unverified</StatusBadge>
                      <Link
                        href="/verify-email"
                        className="font-medium text-primary hover:underline"
                      >
                        Verify this address →
                      </Link>
                    </>
                  )}
                  <span>· changing the address requires re-verification.</span>
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="job-title">Role / Desk Title</Label>
                <Input
                  id="job-title"
                  value={extra.jobTitle}
                  onChange={(e) =>
                    setExtra((prev) => ({ ...prev, jobTitle: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone Number</Label>
                <Input
                  id="phone"
                  value={extra.phone}
                  onChange={(e) =>
                    setExtra((prev) => ({ ...prev, phone: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="timezone">Personal Timezone</Label>
                <Input
                  id="timezone"
                  value={extra.timezone}
                  onChange={(e) =>
                    setExtra((prev) => ({ ...prev, timezone: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Changes to your display name, email, and avatar appear immediately across the topbar and workspace.
              </p>
              <Button size="sm" onClick={saveProfile} className="gap-1.5">
                <Check className="h-4 w-4" /> Save Changes
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Roles & permissions */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">Role &amp; Workspace Access</span>
              </div>
              {canManageSettings ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => navigate("operator-security")}
                >
                  Security Policy →
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs text-primary"
                  onClick={() => openPropRoleGuide()}
                >
                  Role Guide →
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-foreground">{roleProfile.label}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {roleProfile.summary}
                </p>
              </div>
              <div className="divide-y rounded-md border">
                {domainSummaries.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-foreground">{item.domain}</span>
                    <span
                      className={
                        item.accessLevel === "View only"
                          ? "shrink-0 text-muted-foreground"
                          : "shrink-0 font-medium text-emerald-700 dark:text-emerald-400"
                      }
                    >
                      {item.accessLevel}
                    </span>
                  </div>
                ))}
              </div>
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none font-medium hover:text-foreground">
                  Technical permission keys ({user.permissions.length})
                </summary>
                <p className="mt-1.5 break-words font-mono text-[11px] leading-relaxed text-muted-foreground">
                  {user.permissions.join(", ")}
                </p>
              </details>
            </CardContent>
          </Card>

          {/* Tenant info */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4" />
                <span className="text-sm font-medium">Tenant</span>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-white"
                  style={{ background: tenant.branding.primaryColor }}
                >
                  {tenant.branding.initials}
                </span>
                <div>
                  <p className="text-sm font-medium">{tenant.branding.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {tenant.plan} plan · {tenant.currency} · {tenant.timezone}
                  </p>
                </div>
              </div>
              <Separator className="my-3" />
              <div className="space-y-1.5 text-xs">
                <p className="flex items-center gap-1.5 text-muted-foreground">
                  <MapPin className="h-3 w-3" /> Locale: {tenant.locale}
                </p>
                <p className="flex items-center gap-1.5 text-muted-foreground">
                  <Globe className="h-3 w-3" /> Timezone: {tenant.timezone}
                </p>
                <p className="flex items-center gap-1.5 text-muted-foreground">
                  <Settings className="h-3 w-3" /> {tenant.enabledModules.length} modules
                  enabled
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Quick preferences & appearance */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4" />
              <span className="text-sm font-medium">Preferences &amp; Workspace Theme</span>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium text-foreground">Dark Theme</p>
                <p className="text-xs text-muted-foreground">
                  Switch between light and high-contrast dark admin surfaces
                </p>
              </div>
              <Switch
                checked={themeMode === "dark"}
                onCheckedChange={(dark) => setThemeMode(dark ? "dark" : "light")}
                aria-label="Dark theme"
              />
            </div>
            {[
              {
                label: "Email notifications",
                desc: "Receive email alerts for critical events",
                defaultOn: true,
              },
              {
                label: "In-app notifications",
                desc: "Show notifications in the platform",
                defaultOn: true,
              },
              {
                label: "Desktop notifications",
                desc: "Browser push notifications",
                defaultOn: false,
              },
              {
                label: "Weekly digest",
                desc: "Summary of activity every Monday",
                defaultOn: true,
              },
              ...(canReadAi
                ? [
                    {
                      label: "AI insight alerts",
                      desc: "Notify when AI generates a critical insight",
                      defaultOn: true,
                    },
                  ]
                : []),
            ].map((p) => (
              <div
                key={p.label}
                className="flex items-center justify-between rounded-md border p-3"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">{p.label}</p>
                  <p className="text-xs text-muted-foreground">{p.desc}</p>
                </div>
                <Switch
                  checked={prefs[p.label] ?? p.defaultOn}
                  onCheckedChange={(v) => setPrefs((s) => ({ ...s, [p.label]: v }))}
                  aria-label={p.label}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Password & security credentials */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4" />
              <span className="text-sm font-medium">Password &amp; Credentials</span>
            </div>
            <span className="text-xs text-muted-foreground">
              Last updated {passwordUpdatedAt}
            </span>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="prop-pwd-current">Current Password</Label>
                  <Input
                    id="prop-pwd-current"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prop-pwd-new">New Password</Label>
                  <Input
                    id="prop-pwd-new"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars, upper & number"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prop-pwd-confirm">Confirm New Password</Label>
                  <Input
                    id="prop-pwd-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Enforces at least 8 characters, one uppercase letter, and one digit.
                </p>
                <Button type="submit" size="sm">
                  Update Password
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Active sessions */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4" />
                <span className="text-sm font-medium">Active Sessions</span>
              </div>
              <div className="flex items-center gap-2">
                {revokedIds.length > 0 ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={handleRestoreSessions}
                  >
                    <RotateCcw className="mr-1 h-3 w-3" /> Restore Sessions
                  </Button>
                ) : null}
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {sessions.length} {sessions.length === 1 ? "device" : "devices"}
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {sessions.map((s) => {
              const Icon = s.icon;
              return (
                <div
                  key={s.id}
                  className="flex items-center gap-3 rounded-md border p-3"
                >
                  <div className="rounded-md bg-muted p-2">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {s.device}
                      </span>
                      {s.current ? (
                        <StatusBadge tone="success">Current</StatusBadge>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {s.browser} · {s.location} · {s.ip}
                    </p>
                    <p className="text-[10px] text-muted-foreground/70">
                      {s.lastActive}
                    </p>
                  </div>
                  {!s.current ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-rose-600 hover:text-rose-700"
                      onClick={() => handleRevokeSession(s.id, s.device)}
                    >
                      Revoke
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
