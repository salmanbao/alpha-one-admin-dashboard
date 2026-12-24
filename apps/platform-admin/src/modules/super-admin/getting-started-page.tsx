"use client";

import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Sparkles,
  RefreshCw as Refresh,
  Play,
  CheckCircle2,
  Clock,
  BookOpen,
  UserPlus,
  Building2,
  Shield,
  BarChart3,
  Activity,
  ArrowRight,
  Compass,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import {
  readCompletedSteps,
  toggleStep as toggleStepStore,
  resetOnboarding,
  useOnboardingVersion,
} from "@/lib/platform/onboarding-store";

const STEPS = [
  { id: "account", label: "Account Setup", icon: UserPlus, done: true, description: "Verify your operator profile, MFA status, and role scope." },
  { id: "tenants", label: "Tenant Directory", icon: Building2, done: true, description: "Review active prop firms, plan tiers, and health indicators." },
  { id: "modules", label: "Service Catalog", icon: Activity, done: true, description: "Understand how core platform modules and entitlements map to tenants." },
  { id: "risk", label: "Risk & Approvals", icon: Shield, done: false, description: "Review Maker-Checker approvals, risk rules, and emergency guardrails." },
  { id: "payouts", label: "Billing & Payouts", icon: BarChart3, done: false, description: "Inspect cross-tenant payout queues, invoices, and settlement policies." },
];

interface QuickDirectoryEntry {
  label: string;
  via: string;
  viewId: string;
  permission?: string | string[];
}

const QUICK_DIRECTORY: QuickDirectoryEntry[] = [
  { label: "Tenant Detail", via: "Tenants list row click", viewId: "tenants", permission: "platform.tenants.read" },
  { label: "Provisioning Queue", via: "Create Tenant / Tenant Detail", viewId: "create-tenant", permission: "platform.tenants.manage" },
  { label: "Platform Staff & Directory", via: "Platform Staff", viewId: "platform-staff", permission: "platform.staff.manage" },
  { label: "Platform Roles & Permissions", via: "Platform Roles", viewId: "platform-roles", permission: "platform.roles.manage" },
  { label: "Module Settings", via: "Service Catalog cards", viewId: "module-catalog", permission: "platform.modules.manage" },
  { label: "Platform Audit Log", via: "Audit & Compliance", viewId: "platform-audit", permission: "platform.audit.read" },
  { label: "Tenant View-As", via: "Support & Diagnostics", viewId: "tenant-view-as", permission: "platform.tenants.read" },
  { label: "Role Workspace Overview", via: "Platform Overview", viewId: "super-overview" },
];

export function GettingStartedPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  useOnboardingVersion();
  const completed: readonly string[] = readCompletedSteps();
  const progress = Math.round((completed.length / STEPS.length) * 100);
  const completedCount = completed.length;
  const remainingMinutes = Math.max(0, (STEPS.length - completedCount) * 8);
  const milestones = STEPS.map((s) => ({ label: s.label, done: completed.includes(s.id) }));
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);

  const accessibleDirectory = QUICK_DIRECTORY.filter(
    (entry) => !entry.permission || can(entry.permission, user),
  );

  const resumeTour = () => {
    const next = STEPS.find((s) => !completed.includes(s.id));
    if (!next) {
      toast({ title: "All steps complete", description: "Every onboarding step is marked done." });
      return;
    }
    document.getElementById(`step-${next.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    toast({ title: "Resumed", description: `Next up: ${next.label}.` });
  };

  const toggleStep = (id: string) => {
    const next = toggleStepStore(id);
    const nowDone = next.includes(id as (typeof next)[number]);
    toast({
      title: "Step updated",
      description: `${STEPS.find((s) => s.id === id)?.label ?? id} marked ${nowDone ? "complete" : "incomplete"} — saved.`,
    });
  };

  const restart = () => {
    resetOnboarding();
    toast({ title: "Onboarding restarted", description: "All steps have been reset for your checklist." });
  };

  return (
    <Page>
      <PageHeader
        title="Getting Started"
        description="Role orientation, operator onboarding checklist, and quick shortcuts tailored to your active permissions."
        icon={Sparkles}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => navigate("user-guide")}>
              <BookOpen className="me-1.5 h-4 w-4" />
              Operator User Guide (147 Views)
            </Button>
            <Button size="sm" variant="outline" onClick={restart}>
              <Refresh className="me-1 h-4 w-4" /> Restart
            </Button>
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading checklist…"
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              label="Checklist Completed"
              value={`${completedCount}/${STEPS.length}`}
              icon={CheckCircle2}
              tone={completedCount === STEPS.length ? "positive" : "default"}
            />
            <MetricCard label="Progress" value={`${progress}%`} icon={Sparkles} />
            <MetricCard
              label="Active Role"
              value={roleProfile.shortTitle}
              deltaLabel={roleProfile.accessLevel}
              icon={Shield}
            />
            <MetricCard
              label="Est. Remaining"
              value={remainingMinutes === 0 ? "Done" : `${remainingMinutes} min`}
              icon={Clock}
              tone={remainingMinutes === 0 ? "positive" : "default"}
            />
          </div>

          {/* Role Orientation Card */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-primary" />
                  <span className="text-sm font-semibold">Your Role Orientation — {roleProfile.title}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="secondary" className="text-[11px]">{roleProfile.badgeLabel}</Badge>
                  <Badge variant="outline" className="text-[11px]">{roleProfile.accessLevel}</Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">{roleProfile.mission}</p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {roleProfile.shortcuts.map((shortcut) => (
                  <button
                    key={shortcut.viewId}
                    type="button"
                    onClick={() => navigate(shortcut.viewId)}
                    className="group flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-card p-3 text-start transition-colors hover:bg-muted/40"
                  >
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-foreground">{shortcut.label}</p>
                      <p className="text-[11px] text-muted-foreground">{shortcut.description}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-primary">
                      {shortcut.ctaLabel}
                      <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Progress banner */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" />
                  <span className="text-sm font-medium">Operator Readiness Progress</span>
                </div>
                <Badge variant="outline" className="text-[11px] tabular-nums">
                  {completedCount === STEPS.length ? "Complete (100%)" : `${progress}% complete`}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">Console Walkthrough Checklist</span>
                <span className="text-muted-foreground tabular-nums">{completedCount} of {STEPS.length} steps</span>
              </div>
              <div className="relative h-2.5 rounded-full bg-muted overflow-hidden">
                <Progress value={progress} className="h-full" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {milestones.map((m, i) => (
                  <div key={m.label} className="flex flex-col items-center gap-1 text-center">
                    <div
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold",
                        m.done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {m.done ? <CheckCircle2 className="h-4 w-4" /> : <span className="text-[10px]">{i + 1}</span>}
                    </div>
                    <span className="text-[10px] text-muted-foreground truncate max-w-full">{m.label}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Steps */}
          <div className="grid gap-4 lg:grid-cols-2">
            {STEPS.map((step, i) => {
              const done = completed.includes(step.id);
              return (
                <Card
                  key={step.id}
                  id={`step-${step.id}`}
                  className={cn("transition-colors", !done && "border-amber-500/20 bg-amber-50/10 dark:bg-amber-950/5")}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold text-sm",
                          done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {done ? <CheckCircle2 className="h-4 w-4" /> : <step.icon className="h-4 w-4" />}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold">{step.label}</h3>
                          {done ? (
                            <Badge variant="secondary" className="text-[10px]">Done</Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] border-amber-500/30 text-amber-700 dark:text-amber-400">
                              Remaining
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{step.description}</p>
                        <div className="mt-2 flex items-center gap-2 text-xs">
                          <span className="text-muted-foreground tabular-nums">Step {i + 1} of {STEPS.length}</span>
                          {!done ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-xs text-primary h-6 px-2"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleStep(step.id);
                              }}
                            >
                              Mark done
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-xs text-rose-600 h-6 px-2"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleStep(step.id);
                              }}
                            >
                              Undo
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Quick actions */}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={resumeTour}>
              <Play className="me-1 h-4 w-4" /> Resume Checklist
            </Button>
            <Button size="sm" variant="outline" onClick={restart}>Restart</Button>
            <Button size="sm" variant="outline" onClick={() => navigate("knowledge-base")}>
              <BookOpen className="me-1 h-4 w-4" /> Knowledge Base
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("super-overview")}>
              <Shield className="me-1 h-4 w-4" /> {roleProfile.headline}
            </Button>
          </div>

          {/* Quick Screen Directory — filtered strictly to screens permitted for the active role */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4" />
                  <span className="text-sm font-medium">Quick Screen Directory</span>
                </div>
                <Badge variant="outline" className="text-[11px] tabular-nums">
                  {accessibleDirectory.length} available for {roleProfile.shortTitle}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground mb-3">
                Jump directly to secondary workspaces available to your role, or follow the parent screen path noted on the right.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {accessibleDirectory.map((entry) => (
                  <button
                    key={entry.label}
                    type="button"
                    onClick={() => navigate(entry.viewId)}
                    className="flex items-center justify-between rounded-md border border-border/60 px-3 py-2 text-start text-xs hover:bg-muted/40 transition-colors"
                  >
                    <span className="font-medium">{entry.label}</span>
                    <span className="text-muted-foreground">via {entry.via}</span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
