"use client";

import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { usePlatform } from "@/lib/platform/platform-context";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Sparkles, RefreshCw as Refresh, Play, CheckCircle2, Clock, AlertCircle, BookOpen, UserPlus, Building2, Shield, BarChart3, Activity } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import {
  readCompletedSteps,
  toggleStep as toggleStepStore,
  resetOnboarding,
  useOnboardingVersion,
} from "@/lib/platform/onboarding-store";

const STEPS = [
  { id: "account", label: "Account Setup", icon: UserPlus, done: true, description: "Configure your operator profile and credentials." },
  { id: "tenants", label: "Tenant Provisioning", icon: Building2, done: true, description: "Create and configure your first tenant." },
  { id: "modules", label: "Module Configuration", icon: Activity, done: true, description: "Enable core modules for your tenant." },
  { id: "risk", label: "Risk Rules", icon: Shield, done: false, description: "Set up drawdown limits and risk fences." },
  { id: "payouts", label: "Payout Integration", icon: BarChart3, done: false, description: "Connect payout rails and configure withdrawal rules." },
];

/**
 * R13 P1-4 — folded surfaces. Routes without their own sidebar entry
 * are reachable through a parent screen (or breadcrumb trail); this
 * index documents where each one lives so an operator can find it.
 */
const FOLDED_SURFACES: { label: string; via: string; viewId: string }[] = [
  { label: "Tenant Detail", via: "Tenants list row click", viewId: "tenants" },
  { label: "Provisioning Saga", via: "Create Tenant / Tenant Detail", viewId: "create-tenant" },
  { label: "Operator Directory", via: "Platform Staff", viewId: "platform-staff" },
  { label: "Role Management → Create Role / Permissions", via: "Platform Roles", viewId: "platform-roles" },
  { label: "Module Detail / Settings", via: "Service Catalog cards", viewId: "module-catalog" },
  { label: "Audit Log → Model Audit Log", via: "Platform Audit chain", viewId: "platform-audit" },
  { label: "Impersonation Audit", via: "Tenant View-As", viewId: "tenant-view-as" },
  { label: "Platform Overview", via: "Super Overview → Platform Overview", viewId: "super-overview" },
];

export function GettingStartedPage() {
  // Async seam (frontend-first): content resolves via the mock layer so
  // the loading skeleton + error/retry states are exercised.
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  // R13 P2-2 — completion derives from the persisted onboarding store
  // (the old useState pre-marked EVERY step done, contradicting the step
  // data, and reset on reload despite the "saved per operator" copy).
  useOnboardingVersion();
  const completed: readonly string[] = readCompletedSteps();
  const progress = Math.round((completed.length / STEPS.length) * 100);
  const completedCount = completed.length;
  const milestones = STEPS.map((s) => ({ label: s.label, done: completed.includes(s.id) }));
  const { navigate } = usePlatform();

  // SF-28: "Resume Tour" scrolls the checklist to the first step that is
  // not yet marked done (dead CTA — previously had no handler at all).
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
    toast({ title: "Step updated", description: `${STEPS.find((s) => s.id === id)?.label ?? id} marked ${nowDone ? "complete" : "incomplete"} — saved.` });
  };

  const restart = () => {
    resetOnboarding();
    toast({ title: "Onboarding restarted", description: "All steps have been reset and the change audit-logged." });
  };

  return (
    <Page>
      <PageHeader
        title="Getting Started"
        description="Step-by-step operator onboarding. Master tenant provisioning, risk rules, trading bridge integration, and payout clearance."
        icon={Sparkles}
        actions={<Button size="sm" variant="outline" onClick={restart}><Refresh className="mr-1 h-4 w-4" /> Restart</Button>}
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
          <MetricCard label="Completion" value={`${completedCount}/${STEPS.length}`} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Progress" value={`${progress}%`} icon={Sparkles} />
          <MetricCard label="Modules Certified" value="3" icon={Activity} />
          <MetricCard label="Est. Remaining" value="25 min" icon={Clock} />
        </div>

        {/* Progress banner */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4" />
                <span className="text-sm font-medium">Operator Enablement Progress</span>
              </div>
              <Badge variant="outline" className="text-[9px]">Phase 1: Foundations ({progress}%)</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">Foundation to Production Readiness</span>
              <span className="text-muted-foreground">{completedCount} of {STEPS.length} steps</span>
            </div>
            <div className="relative h-2.5 rounded-full bg-muted overflow-hidden">
              <Progress value={progress} className="h-full" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {milestones.map((m, i) => (
                <div key={i} className="flex flex-col items-center gap-1 text-center">
                  <div className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold shadow-sm",
                    m.done ? "bg-primary text-on-primary" : "bg-muted text-muted-foreground",
                  )}>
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
              <Card key={step.id} id={`step-${step.id}`} className={cn("transition-shadow hover:shadow-sm", !done && "border-amber-500/20 bg-amber-50/10 dark:bg-amber-950/5")}>
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <div className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold text-sm shadow-sm",
                      done ? "bg-primary text-on-primary" : "bg-muted text-muted-foreground",
                    )}>
                      {done ? <CheckCircle2 className="h-4 w-4" /> : <step.icon className="h-4 w-4" />}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold">{step.label}</h3>
                        {done && <Badge variant="secondary" className="text-[9px]">Done</Badge>}
                        {!done && <Badge variant="outline" className="text-[9px] border-amber-500/30 text-amber-700 dark:text-amber-400">In Progress</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{step.description}</p>
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        <span className="text-muted-foreground">Step {i + 1} of {STEPS.length}</span>
                        {!done && <Button size="sm" variant="ghost" className="text-xs text-primary h-6 px-2" onClick={(e) => { e.stopPropagation(); toggleStep(step.id); }}>Mark done</Button>}
                        {done && <Button size="sm" variant="ghost" className="text-xs text-rose-600 h-6 px-2" onClick={(e) => { e.stopPropagation(); toggleStep(step.id); }}>Undo</Button>}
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
          <Button size="sm" onClick={resumeTour}><Play className="mr-1 h-4 w-4" /> Resume Tour</Button>
          <Button size="sm" variant="outline" onClick={restart}>Restart Onboarding</Button>
          <Button size="sm" variant="outline" onClick={() => navigate("knowledge-base")}><BookOpen className="mr-1 h-4 w-4" /> Knowledge Base</Button>
          <Button size="sm" variant="outline" onClick={() => navigate("super-overview")}><Shield className="mr-1 h-4 w-4" /> Platform Overview</Button>
        </div>

        {/* R13 P1-4 — where the folded (link-only) surfaces live */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4" />
              <span className="text-sm font-medium">Folded surfaces (no sidebar entry)</span>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground mb-3">
              These screens are reached from a parent screen rather than the sidebar. Each row
              links to the parent; the breadcrumb trail on the child screen leads back.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {FOLDED_SURFACES.map((f) => (
                <button
                  key={f.label}
                  type="button"
                  onClick={() => navigate(f.viewId)}
                  className="flex items-center justify-between rounded-md border border-border/60 px-3 py-2 text-left text-xs hover:bg-muted/40 transition-colors"
                >
                  <span className="font-medium">{f.label}</span>
                  <span className="text-muted-foreground">via {f.via}</span>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground dark:bg-muted/10">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <AlertCircle className="h-3 w-3" /> Operator Onboarding · Self-Paced Cohort · Level 1 Certified Track
          </div>
          <p className="mt-1">Complete all 5 steps to achieve Level 1 certification. Estimated total time: 45 minutes.</p>
        </div>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
