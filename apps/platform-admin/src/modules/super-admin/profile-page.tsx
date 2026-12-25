"use client";

/**
 * Platform Operator Profile Page — Terra Operations Control Plane.
 *
 * Self-service operator identity, avatar, IANA timezone selector, dirty-state
 * save/reset bar, role workspace summary, 2FA-gated password rotation,
 * audited profile/avatar/preference edits, RBAC-gated cross-links, and
 * device-aware active sessions preview.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Bell,
  Camera,
  Check,
  Clock,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Monitor,
  RotateCcw,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import {
  deriveInitials,
  validateAvatarFile,
  validatePasswordChange,
  validateProfileUpdate,
} from "@pfaas/platform-core";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { toast } from "@/hooks/use-toast";
import { recordAudit, useConsoleStore } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { timeAgo } from "@/hooks/use-countdown";
import { cn } from "@/lib/utils";

interface OperatorDetails {
  phone: string;
  timezone: string;
  deskNote: string;
}

const DEFAULT_DETAILS: OperatorDetails = {
  phone: "+1 (415) 702-8840",
  timezone: "UTC",
  deskNote: "Primary Risk, Payout Governance & Incident Escalation Operator",
};

const IANA_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function readOperatorDetails(userId: string): OperatorDetails {
  if (typeof window === "undefined") return DEFAULT_DETAILS;
  try {
    const raw = window.localStorage.getItem(`pfaas:platformProfileDetails:${userId}`);
    if (raw) {
      return { ...DEFAULT_DETAILS, ...(JSON.parse(raw) as Partial<OperatorDetails>) };
    }
  } catch {
    /* ignore */
  }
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
    const raw = window.localStorage.getItem(`pfaas:platformProfilePrefs:${userId}`);
    if (raw) {
      return { ...PREF_DEFAULTS, ...(JSON.parse(raw) as Record<string, boolean>) };
    }
  } catch {
    /* ignore */
  }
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

const ANOMALY_IDLE_MS = 24 * 60 * 60 * 1000;

export function ProfilePage() {
  const { user, tenant, updateUser, navigate, themeMode, setThemeMode } = usePlatform();
  const { sessions } = useConsoleStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const roleProfile = getRoleWorkspaceProfile(user);
  const canGlobalDefaults = can(["*", "platform.config.manage"], user);
  const canOperatorDirectory = can(["*", "platform.governance.manage"], user);
  const canPlatformRoles = can(["*", "platform.governance.manage"], user);
  const canSecurityOverview = can(
    ["*", "platform.security.manage", "platform.audit.read", "platform.config.manage"],
    user,
  );

  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl ?? null);
  const [displayName, setDisplayName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [details, setDetails] = useState<OperatorDetails>(() => readOperatorDetails(user.id));
  const [savedDetails, setSavedDetails] = useState<OperatorDetails>(() =>
    readOperatorDetails(user.id),
  );
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => readOperatorPrefs(user.id));
  const [passwordUpdatedAt, setPasswordUpdatedAt] = useState<string>(() =>
    readOperatorPasswordUpdatedAt(user.id),
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdOtpOpen, setPwdOtpOpen] = useState(false);

  // Sync controlled state via useEffect when operator switcher changes user.id (no render-phase setState).
  useEffect(() => {
    const nextDetails = readOperatorDetails(user.id);
    setAvatarUrl(user.avatarUrl ?? null);
    setDisplayName(user.name);
    setEmail(user.email);
    setDetails(nextDetails);
    setSavedDetails(nextDetails);
    setPrefs(readOperatorPrefs(user.id));
    setPasswordUpdatedAt(readOperatorPasswordUpdatedAt(user.id));
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPwdOtpOpen(false);
  }, [user.id, user.name, user.email, user.avatarUrl]);

  const isDirty = useMemo(
    () =>
      displayName !== user.name ||
      email !== user.email ||
      details.phone !== savedDetails.phone ||
      details.timezone !== savedDetails.timezone ||
      details.deskNote !== savedDetails.deskNote,
    [displayName, email, details, savedDetails, user.name, user.email],
  );

  const resetProfileDraft = () => {
    setDisplayName(user.name);
    setEmail(user.email);
    setDetails(savedDetails);
  };

  const timezoneOptions = useMemo(() => {
    if (IANA_TIMEZONES.includes(details.timezone)) return IANA_TIMEZONES;
    return [details.timezone, ...IANA_TIMEZONES];
  }, [details.timezone]);

  const passwordAgeDays = useMemo(() => {
    const parsed = Date.parse(passwordUpdatedAt);
    if (Number.isNaN(parsed)) return null;
    return Math.max(0, Math.floor((Date.now() - parsed) / 86_400_000));
  }, [passwordUpdatedAt]);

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
        recordAudit({
          actor: user.name,
          action: "operator.avatar_updated",
          target: user.id,
          severity: "info",
          detail: `Updated profile avatar (${file.type}, ${Math.round(file.size / 1024)} KB).`,
        });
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
    recordAudit({
      actor: user.name,
      action: "operator.avatar_removed",
      target: user.id,
      severity: "info",
      detail: "Removed custom operator avatar and reverted to initials.",
    });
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
    setSavedDetails(details);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          `pfaas:platformProfileDetails:${user.id}`,
          JSON.stringify(details),
        );
      } catch {
        /* ignore */
      }
    }
    recordAudit({
      actor: check.fullName,
      action: "operator.profile_updated",
      target: user.id,
      severity: "info",
      detail: `Updated operator profile (timezone: ${details.timezone}, phone updated).`,
    });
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
      } catch {
        /* ignore */
      }
    }
    recordAudit({
      actor: user.name,
      action: "operator.preference_updated",
      target: user.id,
      severity: label === "Critical security alerts" ? "warning" : "info",
      detail: `${val ? "Enabled" : "Disabled"} "${label}" preference.`,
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
        title: "Password update failed",
        description: check.error,
        variant: "destructive",
      });
      return;
    }
    setPwdOtpOpen(true);
  };

  const commitPasswordRotation = () => {
    const today = new Date().toISOString().slice(0, 10);
    setPasswordUpdatedAt(today);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`pfaas:platformPasswordUpdatedAt:${user.id}`, today);
      } catch {
        /* ignore */
      }
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    recordAudit({
      actor: user.name,
      action: "operator.password_updated",
      target: user.id,
      severity: "warning",
      detail: `Rotated operator console password (2FA verified) on ${today}.`,
    });
    toast({
      title: "Password updated",
      description: "Your operator console credentials have been rotated and audited.",
    });
  };

  const mfaState = user.mfa ?? "enabled";
  const now = Date.now();

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  mfaState === "enabled"
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    mfaState === "enabled"
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {roleProfile.title} · MFA {mfaState}
              </span>
              {roleProfile.accessLevel === "Read-only review" ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
              {isDirty ? (
                <Badge variant="secondary" className="text-[10px]">
                  Unsaved changes
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                My Profile
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage your operator identity, avatar, IANA timezone, notification preferences, and 2FA-verified credential rotation.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("my-sessions")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5" /> My Sessions ({sessions.length})
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
            <Button
              size="sm"
              disabled={!isDirty}
              onClick={saveProfile}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" /> Save Profile
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Operator profile summary metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => navigate("my-sessions")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Sessions</span>
              <Activity className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {sessions.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Click to manage devices
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Granted Capabilities</span>
              <Shield className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {user.permissions.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {user.roles.length} assigned role{user.roles.length === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Password Age</span>
              <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {passwordAgeDays !== null ? `${passwordAgeDays}d` : "—"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Updated {passwordUpdatedAt}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Access Level</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 text-lg font-semibold tracking-tight text-foreground">
              {roleProfile.badgeLabel}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {roleProfile.accessLevel} · MFA {mfaState}
            </p>
          </div>
        </section>

        {/* Operator Header Card */}
        <Card>
          <CardContent className="p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative w-fit shrink-0">
                <Avatar className="h-20 w-20 border-2 border-border">
                  {avatarUrl ? (
                    <AvatarImage src={avatarUrl} alt={user.name} className="object-cover" />
                  ) : null}
                  <AvatarFallback className="bg-primary/10 text-xl font-bold text-primary">
                    {user.initials}
                  </AvatarFallback>
                </Avatar>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute -bottom-1 -end-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-sm transition-transform hover:scale-110"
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

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-foreground">{user.name}</h2>
                  <StatusBadge tone="info">{user.application}</StatusBadge>
                  <StatusBadge tone={mfaState === "enabled" ? "success" : "warning"}>
                    MFA {mfaState}
                  </StatusBadge>
                  {user.roles.map((r) => (
                    <Badge key={r} variant="outline" className="text-[10px]">
                      {r.replace(/-/g, " ")}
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
                <p className="mt-1 text-xs text-muted-foreground">{details.deskNote}</p>
              </div>

              {avatarUrl ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleRemoveAvatar}
                  className="gap-1.5 self-start sm:self-center"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove photo
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Edit Profile Details */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <span className="text-sm font-medium">Personal Details &amp; Console Settings</span>
            <div className="flex flex-wrap gap-2">
              {canGlobalDefaults ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("global-defaults")}
                >
                  <Settings className="me-1.5 h-3.5 w-3.5" /> Global Defaults
                </Button>
              ) : null}
              {canOperatorDirectory ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("operator-directory")}
                >
                  <Users className="me-1.5 h-3.5 w-3.5" /> Operator Directory
                </Button>
              ) : null}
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
                  onChange={(e) => setDetails((d) => ({ ...d, phone: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="op-tz">Operator Timezone (IANA)</Label>
                <Select
                  value={details.timezone}
                  onValueChange={(v) => setDetails((d) => ({ ...d, timezone: v }))}
                >
                  <SelectTrigger id="op-tz">
                    <SelectValue placeholder="Select timezone" />
                  </SelectTrigger>
                  <SelectContent>
                    {timezoneOptions.map((tz) => (
                      <SelectItem key={tz} value={tz}>
                        {tz}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="op-note">Role Summary / Desk Note</Label>
                <Input
                  id="op-note"
                  value={details.deskNote}
                  onChange={(e) => setDetails((d) => ({ ...d, deskNote: e.target.value }))}
                />
              </div>
            </div>

            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5",
                isDirty ? "border-amber-500/40 bg-amber-500/10" : "bg-muted/20",
              )}
            >
              <p className="text-xs text-muted-foreground">
                {isDirty
                  ? "You have unsaved profile changes. Save to apply immediately and record an audit entry."
                  : "All profile fields match your saved operator record."}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!isDirty}
                  onClick={resetProfileDraft}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </Button>
                <Button
                  size="sm"
                  disabled={!isDirty}
                  onClick={saveProfile}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Check className="h-3.5 w-3.5" /> Save Changes
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Roles & Workspace Summary */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4" />
                <span className="text-sm font-medium">Roles &amp; Workspace Posture</span>
              </div>
              {canPlatformRoles ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => navigate("platform-roles")}
                >
                  Platform Roles
                  <ArrowRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" />
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="rounded-lg border bg-muted/20 p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{roleProfile.title}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {roleProfile.accessLevel}
                  </Badge>
                </div>
                <p className="text-muted-foreground">{roleProfile.mission}</p>
              </div>

              <div>
                <p className="mb-1.5 font-medium text-foreground">Assigned roles</p>
                <div className="flex flex-wrap gap-1">
                  {user.roles.map((r) => (
                    <Badge key={r}>{r.replace(/-/g, " ")}</Badge>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 font-medium text-foreground">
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
              </div>

              {roleProfile.boundaries.length > 0 ? (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-2.5 text-[11px] text-muted-foreground">
                  <p className="font-medium text-foreground">Governance boundaries</p>
                  <ul className="mt-1 list-disc space-y-0.5 ps-4">
                    {roleProfile.boundaries.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Console Context & Appearance */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4" />
                <span className="text-sm font-medium">Console Context &amp; Appearance</span>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
                  style={{ background: tenant.branding.primaryColor }}
                >
                  {tenant.branding.initials}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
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
              <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">Dark Theme</p>
                  <p className="text-xs text-muted-foreground">
                    Toggle high-contrast dark console surface
                  </p>
                </div>
                <Switch
                  checked={themeMode === "dark"}
                  onCheckedChange={(dark) => setThemeMode(dark ? "dark" : "light")}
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
              <span className="text-sm font-medium">Operator Notification Preferences</span>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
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
                className="flex items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{item.label}</p>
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
              <span className="text-sm font-medium">Password &amp; Console Credentials</span>
            </div>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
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
                  Requires at least 8 characters, one uppercase letter, one digit, and 2FA step-up verification.
                </p>
                <Button type="submit" size="sm">
                  Update Password (2FA)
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
              <span className="text-sm font-medium">Security &amp; Active Console Sessions</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canSecurityOverview ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate("security-overview")}
                >
                  <Lock className="me-1.5 h-3.5 w-3.5" /> Security Overview
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("my-sessions")}
              >
                <KeyRound className="me-1.5 h-3.5 w-3.5" /> Manage Sessions ({sessions.length})
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {sessions.map((s) => {
              const isMobile = /iphone|ipad|android|ios/i.test(s.device + s.browser);
              const Icon = isMobile ? Smartphone : Monitor;
              const isStale = !s.current && now - s.lastSeenAt > ANOMALY_IDLE_MS;
              return (
                <div
                  key={s.id}
                  className={cn(
                    "flex flex-wrap items-center gap-3 rounded-lg border p-3",
                    isStale && "border-amber-500/30 bg-amber-50/30 dark:bg-amber-950/10",
                  )}
                >
                  <div className="rounded-md bg-muted p-2 shrink-0">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {s.device} · {s.browser}
                      </span>
                      {s.current ? <StatusBadge tone="success">Current</StatusBadge> : null}
                      {isStale ? (
                        <Badge
                          variant="outline"
                          className="border-amber-500/30 text-[10px] text-amber-700 dark:text-amber-400"
                        >
                          STALE
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {s.location} · <span className="font-mono">{s.ip}</span> · active{" "}
                      {timeAgo(s.lastSeenAt, now)}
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
              );
            })}
          </CardContent>
        </Card>
      </PageContent>

      <TwoFactorDialog
        open={pwdOtpOpen}
        onOpenChange={setPwdOtpOpen}
        title="Confirm password rotation"
        description="Enter your 6-digit authenticator code to rotate your operator console password."
        submitLabel="Verify & update password"
        onVerify={(code) => {
          if (code === "000000") return Promise.reject(new Error("Invalid code. Please try again."));
          commitPasswordRotation();
          setPwdOtpOpen(false);
          return undefined;
        }}
      />
    </Page>
  );
}
