"use client";

/**
 * White-Label Mobile App Release Pipeline — Terra Operations Control Plane.
 * Wired to `mobile-releases-store.ts` + live `useTenants()`.
 * Supports Onboarding apps, Dispatching Fastlane builds, forward stage
 * progression (`building -> testflight -> in_review -> live`), Halt/Rollback,
 * two-operator Force-Update floor policy, APNs/FCM cert rotation,
 * signing/push credential inspector Sheet, DataTable, and audited CSV export.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  MoreHorizontal,
  OctagonX,
  Plus,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  useMobileReleases,
  registerMobileApp,
  dispatchMobileBuild,
  advanceMobileStage,
  renewMobileCert,
  type MobileReleaseRow,
  type MobileReleaseStage,
} from "@/lib/platform/mobile-releases-store";
import { cn } from "@/lib/utils";

const STAGE_LABEL: Record<MobileReleaseStage, string> = {
  building: "Building",
  testflight: "TestFlight",
  in_review: "In Review",
  live: "Live",
  halted: "Halted",
};

const STAGE_TONE: Record<MobileReleaseStage, "success" | "info" | "warning" | "danger" | "muted"> = {
  building: "muted",
  testflight: "info",
  in_review: "warning",
  live: "success",
  halted: "danger",
};

const NEXT_STAGE_MAP: Partial<Record<MobileReleaseStage, MobileReleaseStage>> = {
  building: "testflight",
  testflight: "in_review",
  in_review: "live",
  halted: "testflight",
};

const PLAY_TRACK_OPTIONS = [
  "Internal Testing",
  "Closed Beta",
  "Staged Rollout (10%)",
  "Staged Rollout (25%)",
  "Staged Rollout (50%)",
  "Production (100%)",
];

function formatRelative(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const diffMins = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.floor(diffHours / 24)}d ago`;
}

export function MobileReleasesPage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const releases = useMobileReleases();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const [stageFilter, setStageFilter] = useState<"all" | MobileReleaseStage>("all");
  const [certFilter, setCertFilter] = useState<"all" | "expiring" | "healthy">("all");
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  // Onboard App modal
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [newTenantId, setNewTenantId] = useState<string>("");
  const [newAppName, setNewAppName] = useState("");
  const [newBundleId, setNewBundleId] = useState("");

  // Dispatch Build modal
  const [dispatchTargetId, setDispatchTargetId] = useState<string | null>(null);
  const [buildVersion, setBuildVersion] = useState("3.15.0");
  const [buildNumber, setBuildNumber] = useState("425");
  const [buildTrack, setBuildTrack] = useState("Internal Testing");
  const [buildRolloutPct, setBuildRolloutPct] = useState("10");
  const [buildNotes, setBuildNotes] = useState("");

  // Force-Update configuration dialog -> transitions to SensitiveActionDialog
  const [forceConfigTarget, setForceConfigTarget] = useState<MobileReleaseRow | null>(null);
  const [forceMinVersion, setForceMinVersion] = useState("");
  const [forceEnabled, setForceEnabled] = useState(true);

  // SensitiveActionDialog targets (never nested inside another dialog/sheet)
  const [pendingForceUpdate, setPendingForceUpdate] = useState<{
    row: MobileReleaseRow;
    minSupportedVersion: string;
    enabled: boolean;
  } | null>(null);
  const [pendingStageChange, setPendingStageChange] = useState<{
    row: MobileReleaseRow;
    nextStage: MobileReleaseStage;
  } | null>(null);
  const [pendingCertRenew, setPendingCertRenew] = useState<MobileReleaseRow | null>(null);

  const inspectedRelease = useMemo(
    () => (inspectedId ? releases.find((r) => r.id === inspectedId) ?? null : null),
    [inspectedId, releases],
  );
  const dispatchTarget = useMemo(
    () => (dispatchTargetId ? releases.find((r) => r.id === dispatchTargetId) ?? null : null),
    [dispatchTargetId, releases],
  );

  const filteredReleases = useMemo(() => {
    return releases.filter((r) => {
      if (stageFilter !== "all" && r.stage !== stageFilter) return false;
      if (certFilter === "expiring" && r.apnsCertDaysLeft > 30 && r.fcmStatus !== "expiring" && r.fcmStatus !== "invalid") {
        return false;
      }
      if (certFilter === "healthy" && (r.apnsCertDaysLeft <= 30 || r.fcmStatus !== "valid")) {
        return false;
      }
      return true;
    });
  }, [releases, stageFilter, certFilter]);

  const metrics = useMemo(() => {
    const total = releases.length;
    const live = releases.filter((r) => r.stage === "live").length;
    const inFlight = releases.filter((r) => r.stage === "building" || r.stage === "testflight" || r.stage === "in_review").length;
    const halted = releases.filter((r) => r.stage === "halted").length;
    const expiringCerts = releases.filter(
      (r) => r.apnsCertDaysLeft <= 30 || r.fcmStatus === "expiring" || r.fcmStatus === "invalid",
    ).length;
    const forceUpdateCount = releases.filter((r) => r.forceUpdateEnabled).length;
    const avgCrashFree =
      total > 0 ? releases.reduce((sum, r) => sum + r.crashFreePct, 0) / total : 0;
    const minCertDays =
      total > 0 ? Math.min(...releases.map((r) => r.apnsCertDaysLeft)) : 0;
    return { total, live, inFlight, halted, expiringCerts, forceUpdateCount, avgCrashFree, minCertDays };
  }, [releases]);

  const stageCounts: Record<"all" | MobileReleaseStage, number> = useMemo(
    () => ({
      all: releases.length,
      building: releases.filter((r) => r.stage === "building").length,
      testflight: releases.filter((r) => r.stage === "testflight").length,
      in_review: releases.filter((r) => r.stage === "in_review").length,
      live: releases.filter((r) => r.stage === "live").length,
      halted: releases.filter((r) => r.stage === "halted").length,
    }),
    [releases],
  );

  const handleExportCsv = () => {
    const filename = `mobile-releases-${new Date().toISOString().slice(0, 10)}.csv`;
    recordAudit({
      actor: user.name,
      action: "mobile.export_csv",
      target: "mobile-releases",
      severity: "info",
      detail: `Exported ${filteredReleases.length} white-label mobile release records to ${filename}.`,
    });
    exportToCsv(
      filteredReleases,
      [
        { key: "id", header: "Release ID", value: (r) => r.id },
        { key: "tenant", header: "Tenant", value: (r) => r.tenantName },
        { key: "appName", header: "App Name", value: (r) => r.appName },
        { key: "bundleId", header: "Bundle ID", value: (r) => r.bundleId },
        { key: "stage", header: "Stage", value: (r) => STAGE_LABEL[r.stage] },
        { key: "iosVersion", header: "iOS Version", value: (r) => r.iosVersion },
        { key: "androidVersion", header: "Android Version", value: (r) => r.androidVersion },
        { key: "minSupportedVersion", header: "Min Supported", value: (r) => r.minSupportedVersion },
        { key: "forceUpdate", header: "Force Update", value: (r) => (r.forceUpdateEnabled ? "Enabled" : "Disabled") },
        { key: "rolloutPct", header: "Rollout %", value: (r) => r.rolloutPct },
        { key: "crashFreePct", header: "Crash-Free %", value: (r) => r.crashFreePct.toFixed(2) },
        { key: "apnsKeyId", header: "APNs Key ID", value: (r) => r.apnsKeyId },
        { key: "apnsCertDaysLeft", header: "APNs Days Left", value: (r) => r.apnsCertDaysLeft },
        { key: "fcmStatus", header: "FCM Status", value: (r) => r.fcmStatus },
      ],
      filename,
    );
  };

  const openOnboardModal = () => {
    const defaultTenant = tenants[0];
    setNewTenantId(defaultTenant?.id ?? "");
    setNewAppName(defaultTenant ? `${defaultTenant.name} Mobile` : "");
    setNewBundleId(defaultTenant ? `io.${defaultTenant.slug.replace(/[^a-z0-9]/gi, "").toLowerCase()}.trader` : "");
    setOnboardOpen(true);
  };

  const handleConfirmOnboard = (e: React.FormEvent) => {
    e.preventDefault();
    const tenant = tenants.find((t) => t.id === newTenantId);
    if (!tenant || !newAppName.trim() || !newBundleId.trim()) {
      toast({
        title: "Missing required fields",
        description: "Select a tenant and enter both an app name and reverse-DNS bundle ID.",
        variant: "destructive",
      });
      return;
    }
    const created = registerMobileApp(
      {
        tenantId: tenant.id,
        tenantName: tenant.name,
        appName: newAppName.trim(),
        bundleId: newBundleId.trim(),
      },
      user.name,
    );
    toast({
      title: `Onboarded ${created.appName}`,
      description: `Provisioned APNs key ${created.apnsKeyId} and Fastlane Match profile for ${created.bundleId}.`,
    });
    setOnboardOpen(false);
    setInspectedId(created.id);
  };

  const openDispatchModal = (row: MobileReleaseRow) => {
    const versionCore = row.iosVersion.split(" ")[0] || "3.14.0";
    const matchBuild = row.iosVersion.match(/\((\d+)\)/);
    const nextBuildNum = matchBuild ? String(Number(matchBuild[1]) + 1) : "100";
    const parts = versionCore.split(".").map((n) => Number(n));
    const nextVer =
      parts.length === 3 && parts.every(Number.isFinite)
        ? `${parts[0]}.${parts[1]}.${parts[2] + 1}`
        : versionCore;
    setInspectedId(null);
    setBuildVersion(nextVer);
    setBuildNumber(nextBuildNum);
    setBuildTrack("Internal Testing");
    setBuildRolloutPct("10");
    setBuildNotes("");
    setDispatchTargetId(row.id);
  };

  const handleConfirmDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchTarget) return;
    if (!buildVersion.trim() || !buildNumber.trim()) {
      toast({
        title: "Invalid build metadata",
        description: "Provide both a semantic version and numeric build number.",
        variant: "destructive",
      });
      return;
    }
    const pct = Math.max(0, Math.min(100, Number(buildRolloutPct) || 0));
    dispatchMobileBuild(
      dispatchTarget.id,
      {
        version: buildVersion.trim(),
        buildNumber: buildNumber.trim(),
        rolloutPct: pct,
        track: buildTrack,
        notes: buildNotes.trim() || "Automated Fastlane white-label build.",
      },
      user.name,
    );
    toast({
      title: `Build ${buildVersion.trim()} (${buildNumber.trim()}) dispatched`,
      description: `${dispatchTarget.appName} pushed to TestFlight (${buildTrack}, ${pct}% rollout).`,
    });
    setDispatchTargetId(null);
  };

  const handleAdvanceAction = (row: MobileReleaseRow, nextStage: MobileReleaseStage) => {
    if (!canManage) return;
    setInspectedId(null);
    if (nextStage === "live" || nextStage === "halted") {
      setPendingStageChange({ row, nextStage });
      return;
    }
    advanceMobileStage(row.id, nextStage, user.name, `Promoted to ${STAGE_LABEL[nextStage]} from Mobile Releases console`);
    toast({
      title: `${row.appName} moved to ${STAGE_LABEL[nextStage]}`,
      description: `Store pipeline transitioned cleanly from ${STAGE_LABEL[row.stage]}.`,
    });
  };

  const openForceUpdateConfig = (row: MobileReleaseRow) => {
    setInspectedId(null);
    setForceConfigTarget(row);
    setForceMinVersion(row.minSupportedVersion);
    setForceEnabled(!row.forceUpdateEnabled);
  };

  const handleProceedForceUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!forceConfigTarget) return;
    const trimmed = forceMinVersion.trim();
    if (!trimmed) {
      toast({
        title: "Version required",
        description: "Enter a minimum supported version (e.g. 3.12.0).",
        variant: "destructive",
      });
      return;
    }
    const target = forceConfigTarget;
    setForceConfigTarget(null);
    setPendingForceUpdate({
      row: target,
      minSupportedVersion: trimmed,
      enabled: forceEnabled,
    });
  };

  const openCertRenew = (row: MobileReleaseRow) => {
    setInspectedId(null);
    setPendingCertRenew(row);
  };

  const columns: Column<MobileReleaseRow>[] = [
    {
      key: "app",
      header: "Tenant & App",
      sortValue: (r) => r.appName,
      cell: (r) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold text-foreground">{r.appName}</span>
            {r.forceUpdateEnabled ? (
              <Badge
                variant="outline"
                className="shrink-0 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-800 dark:text-amber-300"
              >
                Min v{r.minSupportedVersion}
              </Badge>
            ) : null}
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {r.tenantName} · <span className="font-mono text-[11px]">{r.bundleId}</span>
          </div>
        </div>
      ),
    },
    {
      key: "versions",
      header: "iOS / Android",
      sortValue: (r) => r.iosVersion,
      cell: (r) => (
        <div className="font-mono text-xs tabular-nums">
          <div className="text-foreground">iOS {r.iosVersion}</div>
          <div className="text-[11px] text-muted-foreground">And {r.androidVersion}</div>
        </div>
      ),
    },
    {
      key: "stage",
      header: "Stage & Track",
      sortValue: (r) => r.stage,
      cell: (r) => (
        <div className="space-y-1">
          <StatusBadge tone={STAGE_TONE[r.stage]}>{STAGE_LABEL[r.stage]}</StatusBadge>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            {r.googlePlayTrack} · {r.rolloutPct}%
          </div>
        </div>
      ),
    },
    {
      key: "certs",
      header: "APNs / FCM Health",
      sortValue: (r) => r.apnsCertDaysLeft,
      cell: (r) => {
        const expiring = r.apnsCertDaysLeft <= 30 || r.fcmStatus !== "valid";
        return (
          <div className="space-y-1">
            <Badge
              variant="outline"
              className={cn(
                "font-mono text-[10px] tabular-nums",
                expiring
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
              )}
            >
              APNs {r.apnsCertDaysLeft}d · FCM {r.fcmStatus}
            </Badge>
            <div className="font-mono text-[10px] text-muted-foreground">{r.apnsKeyId}</div>
          </div>
        );
      },
    },
    {
      key: "crashFree",
      header: "Crash-Free",
      numeric: true,
      sortValue: (r) => r.crashFreePct,
      cell: (r) => (
        <div className="text-end font-mono text-xs tabular-nums">
          <span
            className={cn(
              "font-semibold",
              r.crashFreePct >= 99.95
                ? "text-emerald-700 dark:text-emerald-400"
                : r.crashFreePct >= 99.9
                  ? "text-foreground"
                  : "text-amber-700 dark:text-amber-400",
            )}
          >
            {r.crashFreePct.toFixed(2)}%
          </span>
          <div className="text-[10px] text-muted-foreground">{formatRelative(r.lastBuildAt)}</div>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (r) => {
        const nextStage = NEXT_STAGE_MAP[r.stage];
        return (
          <div
            className="flex items-center justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {canManage && nextStage ? (
              <Button
                size="sm"
                variant={nextStage === "live" ? "default" : "outline"}
                className="h-7 gap-1 px-2 text-[11px] whitespace-nowrap"
                onClick={() => handleAdvanceAction(r, nextStage)}
              >
                <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                {nextStage === "live" ? "Ship Live" : STAGE_LABEL[nextStage]}
              </Button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 w-7 p-0"
                  aria-label={`More actions for ${r.appName}`}
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={() => setInspectedId(r.id)}>
                  <ExternalLink className="me-2 h-3.5 w-3.5" /> Inspect Credentials
                </DropdownMenuItem>
                {canManage ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => openDispatchModal(r)}>
                      <Rocket className="me-2 h-3.5 w-3.5" /> Dispatch Build
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => openCertRenew(r)}>
                      <KeyRound className="me-2 h-3.5 w-3.5" /> Renew APNs / FCM
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => openForceUpdateConfig(r)}>
                      <ShieldAlert className="me-2 h-3.5 w-3.5" />
                      {r.forceUpdateEnabled ? "Edit Force-Update" : "Enable Force-Update"}
                    </DropdownMenuItem>
                    {r.stage !== "halted" ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => handleAdvanceAction(r, "halted")}
                        >
                          <OctagonX className="me-2 h-3.5 w-3.5" /> Halt / Rollback Release
                        </DropdownMenuItem>
                      </>
                    ) : null}
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  metrics.expiringCerts > 0 || metrics.halted > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : metrics.inFlight > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    metrics.expiringCerts > 0 || metrics.halted > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : metrics.inFlight > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {metrics.expiringCerts > 0
                  ? `${metrics.expiringCerts} cert${metrics.expiringCerts === 1 ? "" : "s"} expiring soon`
                  : metrics.halted > 0
                    ? `${metrics.halted} halted release${metrics.halted === 1 ? "" : "s"}`
                    : `${metrics.live}/${metrics.total} apps live`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                White-Label Mobile Releases
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Branded iOS App Store and Google Play release pipeline, phased rollouts, minimum-version force updates, and APNs/FCM push credentials.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
            {canManage ? (
              <Button
                size="sm"
                onClick={openOnboardModal}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" /> Onboard App
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Mobile release metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Managed White-Label Apps</span>
              <Smartphone className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">{metrics.total}</p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {metrics.live} live · {metrics.inFlight} in pipeline · {metrics.halted} halted
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Fleet Crash-Free Rate</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {metrics.avgCrashFree.toFixed(2)}%
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Weighted mean across {metrics.total} tenant binaries
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Expiring Push Certs</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  metrics.expiringCerts > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <div className="mt-2">
              <p
                className={cn(
                  "text-2xl font-semibold tabular-nums",
                  metrics.expiringCerts > 0 ? "text-rose-700 dark:text-rose-400" : "text-foreground",
                )}
              >
                {metrics.expiringCerts}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                Shortest TTL: {metrics.minCertDays}d (threshold 30d)
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Force-Update Policies</span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {metrics.forceUpdateCount}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Two-operator gated version floors active
              </p>
            </div>
          </div>
        </section>

        {/* ══ Main Release Matrix DataTable ══ */}
        <Card className="border-border/80">
          <CardContent className="pt-5">
            <DataTable
              columns={columns}
              data={filteredReleases}
              rowKey={(r) => r.id}
              onRowClick={(r) => setInspectedId(r.id)}
              searchPlaceholder="Search tenant, app name, bundle ID, or APNs key…"
              searchableText={(r) =>
                `${r.id} ${r.tenantName} ${r.appName} ${r.bundleId} ${r.apnsKeyId} ${r.fcmSenderId} ${r.iosVersion} ${r.stage}`
              }
              pageSize={10}
              emptyTitle="No mobile releases match filter"
              emptyDescription="Adjust the pipeline stage or certificate health filter to inspect apps."
              toolbar={
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["all", "building", "testflight", "in_review", "live", "halted"] as const).map((s) => (
                    <Button
                      key={s}
                      size="sm"
                      variant={stageFilter === s ? "default" : "outline"}
                      onClick={() => setStageFilter(s)}
                      className="h-7 px-2.5 text-xs"
                    >
                      {s === "all" ? "All" : STAGE_LABEL[s]}
                      <span className="ms-1 text-[11px] tabular-nums opacity-75">
                        ({stageCounts[s]})
                      </span>
                    </Button>
                  ))}
                  <Select
                    value={certFilter}
                    onValueChange={(v) => setCertFilter(v as "all" | "expiring" | "healthy")}
                  >
                    <SelectTrigger className="h-7 w-[150px] text-xs">
                      <SelectValue placeholder="Cert health" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All certs</SelectItem>
                      <SelectItem value="expiring">Expiring (≤30d)</SelectItem>
                      <SelectItem value="healthy">Healthy certs</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              }
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* ══ Onboard White-Label App Modal ══ */}
      <Dialog open={onboardOpen} onOpenChange={setOnboardOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Onboard White-Label Mobile App</DialogTitle>
            <DialogDescription>
              Provision a branded iOS/Android release track, APNs .p8 signing key slot, and FCM sender configuration for a tenant.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmOnboard} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Tenant</Label>
              <Select
                value={newTenantId}
                onValueChange={(val) => {
                  setNewTenantId(val);
                  const t = tenants.find((item) => item.id === val);
                  if (t) {
                    setNewAppName(`${t.name} Mobile`);
                    setNewBundleId(`io.${t.slug.replace(/[^a-z0-9]/gi, "").toLowerCase()}.trader`);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select tenant…" />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.plan})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="onboard-app-name" className="text-xs">App Display Name</Label>
              <Input
                id="onboard-app-name"
                value={newAppName}
                onChange={(e) => setNewAppName(e.target.value)}
                placeholder="e.g. Horizon Trader Mobile"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="onboard-bundle-id" className="text-xs">Bundle / Application ID</Label>
              <Input
                id="onboard-bundle-id"
                value={newBundleId}
                onChange={(e) => setNewBundleId(e.target.value)}
                placeholder="io.firmname.trader"
                className="font-mono text-xs"
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOnboardOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">
                <Plus className="me-1.5 h-3.5 w-3.5" /> Provision App
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ══ Dispatch Build Modal ══ */}
      <Dialog open={dispatchTarget !== null} onOpenChange={(o) => !o && setDispatchTargetId(null)}>
        <DialogContent className="sm:max-w-lg">
          {dispatchTarget ? (
            <form onSubmit={handleConfirmDispatch} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Dispatch Build — {dispatchTarget.appName}</DialogTitle>
                <DialogDescription>
                  Push a new signed Fastlane build for <span className="font-mono">{dispatchTarget.bundleId}</span> to TestFlight and Google Play.
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="build-version" className="text-xs">Version (SemVer)</Label>
                  <Input
                    id="build-version"
                    value={buildVersion}
                    onChange={(e) => setBuildVersion(e.target.value)}
                    className="font-mono text-xs"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="build-number" className="text-xs">Build Number</Label>
                  <Input
                    id="build-number"
                    type="number"
                    min={1}
                    value={buildNumber}
                    onChange={(e) => setBuildNumber(e.target.value)}
                    className="font-mono text-xs"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Distribution Track</Label>
                  <Select value={buildTrack} onValueChange={setBuildTrack}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PLAY_TRACK_OPTIONS.map((track) => (
                        <SelectItem key={track} value={track}>
                          {track}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="build-rollout" className="text-xs">Rollout %</Label>
                  <Input
                    id="build-rollout"
                    type="number"
                    min={0}
                    max={100}
                    value={buildRolloutPct}
                    onChange={(e) => setBuildRolloutPct(e.target.value)}
                    className="tabular-nums text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="build-notes" className="text-xs">Release Notes</Label>
                <Textarea
                  id="build-notes"
                  rows={3}
                  value={buildNotes}
                  onChange={(e) => setBuildNotes(e.target.value)}
                  placeholder="Summarize trader-facing changes or hotfixes…"
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDispatchTargetId(null)}>
                  Cancel
                </Button>
                <Button type="submit">
                  <Rocket className="me-1.5 h-3.5 w-3.5" /> Dispatch Build
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* ══ Force-Update Configuration Dialog (hands off to SensitiveActionDialog) ══ */}
      <Dialog open={forceConfigTarget !== null} onOpenChange={(o) => !o && setForceConfigTarget(null)}>
        <DialogContent className="sm:max-w-md">
          {forceConfigTarget ? (
            <form onSubmit={handleProceedForceUpdate} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Force-Update Policy — {forceConfigTarget.appName}</DialogTitle>
                <DialogDescription>
                  Configure the minimum supported app version. Changes require 2FA step-up and second-operator approval.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="force-min-ver" className="text-xs">Minimum Supported Version</Label>
                <Input
                  id="force-min-ver"
                  value={forceMinVersion}
                  onChange={(e) => setForceMinVersion(e.target.value)}
                  placeholder="e.g. 3.12.0"
                  className="font-mono text-xs"
                  required
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/80 bg-muted/30 p-3">
                <div>
                  <p className="text-xs font-medium text-foreground">Enforce Blocking Prompt</p>
                  <p className="text-[11px] text-muted-foreground">
                    Blocks clients below v{forceMinVersion || "—"} until updated from the store.
                  </p>
                </div>
                <Switch checked={forceEnabled} onCheckedChange={setForceEnabled} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setForceConfigTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit">Continue to 2FA Approval</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* ══ Signing & Push Credential Inspector Sheet ══ */}
      <Sheet open={inspectedRelease !== null} onOpenChange={(open) => !open && setInspectedId(null)}>
        <SheetContent size="lg">
          {inspectedRelease ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2 font-serif">
                  {inspectedRelease.appName}
                  <StatusBadge tone={STAGE_TONE[inspectedRelease.stage]}>
                    {STAGE_LABEL[inspectedRelease.stage]}
                  </StatusBadge>
                </SheetTitle>
                <SheetDescription className="flex flex-wrap items-center gap-1.5">
                  <span>
                    {inspectedRelease.tenantName} · <span className="font-mono">{inspectedRelease.bundleId}</span>
                  </span>
                  <DrawerCopyButton
                    value={inspectedRelease.bundleId}
                    label="Copy bundle ID"
                    toastTitle="Bundle ID copied"
                    variant="ghost"
                    className="h-5 px-1.5 text-[10px]"
                  />
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border/80 bg-card p-3">
                    <p className="text-[11px] text-muted-foreground">Crash-Free Rate</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                      {inspectedRelease.crashFreePct.toFixed(2)}%
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/80 bg-card p-3">
                    <p className="text-[11px] text-muted-foreground">Store Rollout</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                      {inspectedRelease.rolloutPct}%
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-lg border border-border/80 bg-card p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Signing &amp; Push Credentials
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">APNs Key ID (.p8)</span>
                    <span className="font-mono font-medium text-foreground">{inspectedRelease.apnsKeyId}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">APNs Certificate TTL</span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "font-mono text-[10px] tabular-nums",
                        inspectedRelease.apnsCertDaysLeft <= 30
                          ? "border-rose-500/40 text-rose-700 dark:text-rose-400"
                          : "border-emerald-500/30 text-emerald-700 dark:text-emerald-400",
                      )}
                    >
                      {inspectedRelease.apnsCertDaysLeft} days remaining
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">FCM Sender ID</span>
                    <span className="font-mono font-medium text-foreground">{inspectedRelease.fcmSenderId}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">FCM Status</span>
                    <span className="capitalize font-medium text-foreground">{inspectedRelease.fcmStatus}</span>
                  </div>
                </div>

                <div className="space-y-2 rounded-lg border border-border/80 bg-card p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Version &amp; Rollout Policy
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">iOS Build</span>
                    <span className="font-mono tabular-nums text-foreground">{inspectedRelease.iosVersion}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Android Build</span>
                    <span className="font-mono tabular-nums text-foreground">{inspectedRelease.androidVersion}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Google Play Track</span>
                    <span className="text-foreground">{inspectedRelease.googlePlayTrack}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Min Supported Version</span>
                    <span className="font-mono text-foreground">v{inspectedRelease.minSupportedVersion}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Force-Update Gate</span>
                    <Badge variant={inspectedRelease.forceUpdateEnabled ? "default" : "outline"} className="text-[10px]">
                      {inspectedRelease.forceUpdateEnabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Last Build</span>
                    <span className="tabular-nums text-foreground">{formatRelative(inspectedRelease.lastBuildAt)}</span>
                  </div>
                </div>

                {inspectedRelease.releaseNotes ? (
                  <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Release Notes
                    </p>
                    <p className="mt-1 leading-relaxed text-foreground">{inspectedRelease.releaseNotes}</p>
                  </div>
                ) : null}
              </SheetBody>
              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setInspectedId(null)}>
                  Close
                </Button>
                {canManage ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => openCertRenew(inspectedRelease)}>
                      <KeyRound className="me-1.5 h-3.5 w-3.5" /> Renew Certs
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openForceUpdateConfig(inspectedRelease)}>
                      <ShieldAlert className="me-1.5 h-3.5 w-3.5" /> Force-Update
                    </Button>
                    <Button size="sm" onClick={() => openDispatchModal(inspectedRelease)}>
                      <Rocket className="me-1.5 h-3.5 w-3.5" /> Dispatch Build
                    </Button>
                  </div>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ══ Two-Operator Force-Update SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={pendingForceUpdate !== null}
        onOpenChange={(open) => !open && setPendingForceUpdate(null)}
        actionKey="mobile_release.force_update"
        title={`${pendingForceUpdate?.enabled ? "Enable" : "Disable"} force-update on ${pendingForceUpdate?.row.appName ?? "app"}`}
        consequence={
          pendingForceUpdate?.enabled
            ? `Clients running older than v${pendingForceUpdate.minSupportedVersion} will be blocked until updated via App Store or Google Play.`
            : `Blocking version floor enforcement will be disabled for ${pendingForceUpdate?.row.appName ?? "this app"}.`
        }
        blastRadius={[
          `Tenant: ${pendingForceUpdate?.row.tenantName ?? "—"}`,
          `Bundle: ${pendingForceUpdate?.row.bundleId ?? "—"}`,
          "Requires 2FA step-up and second-operator approval",
        ]}
        tenantId={pendingForceUpdate?.row.tenantId}
        beforeState={
          pendingForceUpdate
            ? {
                forceUpdateEnabled: pendingForceUpdate.row.forceUpdateEnabled,
                minSupportedVersion: pendingForceUpdate.row.minSupportedVersion,
              }
            : undefined
        }
        afterState={
          pendingForceUpdate
            ? {
                forceUpdateEnabled: pendingForceUpdate.enabled,
                minSupportedVersion: pendingForceUpdate.minSupportedVersion,
              }
            : undefined
        }
        approvalPayload={
          pendingForceUpdate
            ? {
                id: pendingForceUpdate.row.id,
                minSupportedVersion: pendingForceUpdate.minSupportedVersion,
                enabled: pendingForceUpdate.enabled,
              }
            : undefined
        }
        requireReason
        twoOperator
        onExecute={() => setPendingForceUpdate(null)}
        onApprovalInitiated={(req) => {
          setPendingForceUpdate(null);
          toast({
            title: "Force-update approval requested",
            description: `${req.actionLabel} — awaiting second operator sign-off.`,
          });
        }}
      />

      {/* ══ Two-Operator Stage Change (Live / Halted) SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={pendingStageChange !== null}
        onOpenChange={(open) => !open && setPendingStageChange(null)}
        actionKey="mobile_release.stage"
        title={`${pendingStageChange?.nextStage === "halted" ? "Halt release" : "Promote to Live"} — ${pendingStageChange?.row.appName ?? "app"}`}
        consequence={
          pendingStageChange?.nextStage === "halted"
            ? "Halting stops phased rollout and flags the current store binary as rolled back."
            : "Promotes the binary to 100% production traffic across Apple App Store and Google Play."
        }
        blastRadius={[
          `Tenant: ${pendingStageChange?.row.tenantName ?? "—"}`,
          `Version: ${pendingStageChange?.row.iosVersion ?? "—"}`,
          "Requires 2FA step-up and second-operator approval",
        ]}
        tenantId={pendingStageChange?.row.tenantId}
        beforeState={
          pendingStageChange
            ? { stage: pendingStageChange.row.stage, rolloutPct: pendingStageChange.row.rolloutPct }
            : undefined
        }
        afterState={
          pendingStageChange
            ? {
                stage: pendingStageChange.nextStage,
                rolloutPct: pendingStageChange.nextStage === "live" ? 100 : 0,
              }
            : undefined
        }
        approvalPayload={
          pendingStageChange
            ? { id: pendingStageChange.row.id, nextStage: pendingStageChange.nextStage }
            : undefined
        }
        requireReason
        twoOperator
        onExecute={() => setPendingStageChange(null)}
        onApprovalInitiated={(req) => {
          setPendingStageChange(null);
          toast({
            title: "Release stage approval requested",
            description: `${req.actionLabel} — awaiting second operator sign-off.`,
          });
        }}
      />

      {/* ══ Cert Renewal SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={pendingCertRenew !== null}
        onOpenChange={(open) => !open && setPendingCertRenew(null)}
        actionKey="mobile_release.cert_renew"
        title={`Renew APNs / FCM credentials — ${pendingCertRenew?.appName ?? "app"}`}
        consequence="Rotates the tenant's Apple Push Notification (.p8) key TTL and FCM service account credentials for 365 days."
        blastRadius={[
          `Bundle: ${pendingCertRenew?.bundleId ?? "—"}`,
          `APNs Key: ${pendingCertRenew?.apnsKeyId ?? "—"}`,
        ]}
        tenantId={pendingCertRenew?.tenantId}
        beforeState={
          pendingCertRenew
            ? { apnsCertDaysLeft: pendingCertRenew.apnsCertDaysLeft, fcmStatus: pendingCertRenew.fcmStatus }
            : undefined
        }
        afterState={{ apnsCertDaysLeft: 365, fcmStatus: "valid" }}
        requireReason
        onExecute={(reason) => {
          if (!pendingCertRenew) return;
          renewMobileCert(pendingCertRenew.id, user.name, reason);
          toast({
            title: `Push credentials renewed (${pendingCertRenew.appName})`,
            description: `APNs & FCM rotated for ${pendingCertRenew.bundleId} (365 days valid).`,
          });
          setPendingCertRenew(null);
        }}
      />
    </Page>
  );
}
