"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Expand,
  Info,
  ListChecks,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  USER_GUIDE_AUTH_FLOWS,
  USER_GUIDE_CHAPTERS,
  USER_GUIDE_HARDENING_RESOLVED,
  USER_GUIDE_INTERACTIVE_FLOWS,
  USER_GUIDE_META,
  USER_GUIDE_ONBOARDING_FLOWS,
  USER_GUIDE_SHELL_CONTROLS,
  USER_GUIDE_UPSTREAM_OBSERVATIONS,
  USER_GUIDE_VIEWS,
  type UserGuideGalleryItem,
  type UserGuideViewEntry,
} from "@/lib/platform/user-guide-data";
import {
  USER_FLOW_CATEGORIES,
  USER_FLOW_GUIDES,
  type UserFlowCategory,
  type UserFlowGuide,
} from "@/lib/platform/user-guide-flows";
import { Page, PageContent } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const GROUP_FILTERS = [
  "All",
  "Command Center",
  "Tenants & Channels",
  "Fleet Risk & Compliance",
  "Treasury, Billing & Payouts",
  "Trading Infra & Releases",
  "Platform Config & Ecosystem",
  "Analytics, Content & Docs",
  "Detail & Aliases",
] as const;

const DEMO_ACCOUNTS = [
  { email: "alex@pfaas.io", name: "Alex Morgan", role: "super-admin", scope: "Unrestricted wildcard (*)" },
  { email: "dana.w@pfaas.io", name: "Dana Whitfield", role: "super-admin", scope: "Unrestricted wildcard (*) — Maker-Checker 2nd operator" },
  { email: "rachel.billing@pfaas.io", name: "Rachel Ortiz", role: "billing-admin", scope: "Billing, tenants.read, payout.read/approve" },
  { email: "marcus.sec@pfaas.io", name: "Marcus Vance", role: "security-officer", scope: "Audit, health, incidents, approvals, SLA" },
  { email: "priya.ops@pfaas.io", name: "Priya Shah", role: "tenant-operator", scope: "Tenants, ops, queues, support-assist, providers" },
  { email: "hannah.audit@pfaas.io", name: "Hannah Lindqvist", role: "audit-reviewer", scope: "Audit.read, system-health.read, SLA.read" },
  { email: "devon.support@pfaas.io", name: "Devon Brooks", role: "platform-support-agent", scope: "Tenants.read, support-assist, queues, support.*" },
  { email: "locked@pfaas.io", name: "Locked fixture", role: "restricted", scope: "Triggers AccountLockedPage (CASE-2026-1142)" },
];

interface LightboxState {
  src: string;
  alt: string;
  subtitle?: string;
}

export function UserGuidePage({ params }: { params?: Record<string, string> }) {
  const { navigate, user } = usePlatform();
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const initialFlowParam = params?.flow?.trim() || "";
  const initialSectionParam = params?.section?.trim() || "";

  const [activeTab, setActiveTab] = useState<string>(() =>
    initialSectionParam && !initialFlowParam ? "views" : "flow-guides",
  );

  // Flow Guides tab state
  const [flowSearch, setFlowSearch] = useState("");
  const [flowCategory, setFlowCategory] = useState<UserFlowCategory>("All");
  const [selectedFlowId, setSelectedFlowId] = useState<string>(
    () =>
      (initialFlowParam && USER_FLOW_GUIDES.some((f) => f.id === initialFlowParam)
        ? initialFlowParam
        : USER_FLOW_GUIDES[0]?.id) ?? "",
  );

  // All Views tab state
  const [search, setSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<string>("All");
  const [onlyNew, setOnlyNew] = useState(false);
  const [onlyProtected, setOnlyProtected] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string>(initialSectionParam);

  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  // Deep-link to ?view=user-guide&flow=<flowId>
  useEffect(() => {
    const flowId = params?.flow?.trim();
    if (!flowId) return;
    if (!USER_FLOW_GUIDES.some((f) => f.id === flowId)) return;
    setActiveTab("flow-guides");
    setFlowCategory("All");
    setFlowSearch("");
    setSelectedFlowId(flowId);
    const timer = window.setTimeout(() => {
      document.getElementById("selected-flow-runbook")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [params?.flow]);

  // Deep-link to ?view=user-guide&section=<viewId>
  useEffect(() => {
    const sec = params?.section?.trim();
    if (!sec) return;
    setActiveTab("views");
    setSelectedGroup("All");
    setOnlyNew(false);
    setOnlyProtected(false);
    setSearch("");
    setHighlightedId(sec);

    const timer = window.setTimeout(() => {
      document.getElementById(`guide-view-${sec}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [params?.section]);

  const filteredFlows = useMemo(() => {
    const q = flowSearch.trim().toLowerCase();
    return USER_FLOW_GUIDES.filter((f) => {
      if (flowCategory !== "All" && f.category !== flowCategory) return false;
      if (!q) return true;
      const hay = [
        f.id,
        f.title,
        f.category,
        f.summary,
        f.outcome,
        f.requiredPermissions.join(" "),
        f.steps.map((s) => `${s.title} ${s.whereToClick} ${s.viewId} ${s.instructions.join(" ")}`).join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [flowSearch, flowCategory]);

  const activeFlow: UserFlowGuide | undefined = useMemo(
    () =>
      filteredFlows.find((f) => f.id === selectedFlowId) ??
      USER_FLOW_GUIDES.find((f) => f.id === selectedFlowId) ??
      filteredFlows[0] ??
      USER_FLOW_GUIDES[0],
    [filteredFlows, selectedFlowId],
  );

  const flowCategoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of USER_FLOW_GUIDES) {
      map.set(f.category, (map.get(f.category) ?? 0) + 1);
    }
    return map;
  }, []);

  const filteredViews = useMemo(() => {
    const q = search.trim().toLowerCase();
    return USER_GUIDE_VIEWS.filter((v) => {
      if (selectedGroup !== "All" && v.group !== selectedGroup) return false;
      if (onlyNew && !v.isNew) return false;
      if (onlyProtected && !v.hasTwoFactorOrMC) return false;
      if (!q) return true;
      const hay = [
        v.viewId,
        v.title,
        v.group,
        v.rbac,
        v.purpose,
        v.safety,
        v.storeNote,
        v.tabs.join(" "),
        v.actions.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [search, selectedGroup, onlyNew, onlyProtected]);

  const groupCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of USER_GUIDE_VIEWS) {
      map.set(v.group, (map.get(v.group) ?? 0) + 1);
    }
    return map;
  }, []);

  const hasFilters = Boolean(search.trim() || selectedGroup !== "All" || onlyNew || onlyProtected);

  const resetFilters = () => {
    setSearch("");
    setSelectedGroup("All");
    setOnlyNew(false);
    setOnlyProtected(false);
  };

  const renderGalleryCard = (item: UserGuideGalleryItem, showJump = false) => (
    <Card key={`${item.label}-${item.src}`} className="flex flex-col overflow-hidden">
      <button
        type="button"
        aria-label={`Zoom screenshot: ${item.alt}`}
        onClick={() => setLightbox({ src: item.src, alt: item.alt, subtitle: item.description || item.label })}
        className="group relative block aspect-[16/10] w-full overflow-hidden border-b border-border bg-muted/40 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.src}
          alt={item.alt}
          loading="lazy"
          className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
        />
        <span className="absolute end-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-background/90 px-2 py-1 text-[11px] font-medium text-foreground shadow-sm opacity-90 transition-opacity group-hover:opacity-100">
          <Expand className="h-3 w-3" />
          Zoom
        </span>
      </button>
      <CardContent className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-foreground">{item.label}</h3>
          {item.description ? (
            <p className="text-xs leading-relaxed text-muted-foreground">{item.description}</p>
          ) : null}
        </div>
        {showJump && item.targetViewId ? (
          <div className="flex justify-end pt-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate(item.targetViewId!, item.targetParams)}
            >
              Try this flow
              <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );

  const renderViewCard = (entry: UserGuideViewEntry) => {
    const isHighlighted = highlightedId === entry.viewId;
    const primaryShot = entry.screenshots[0];
    return (
      <Card
        key={entry.viewId}
        id={`guide-view-${entry.viewId}`}
        className={cn(
          "overflow-hidden transition-colors",
          isHighlighted && "border-primary ring-2 ring-primary/25",
        )}
      >
        <div className="grid gap-0 lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-4 p-5 lg:col-span-7">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-[11px] font-normal">
                  {entry.group}
                </Badge>
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                  {entry.viewId}
                </code>
                {entry.isNew ? (
                  <Badge className="bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">
                    New in {USER_GUIDE_META.baselineCommit}
                  </Badge>
                ) : null}
                {entry.hasTwoFactorOrMC ? (
                  <Badge variant="secondary" className="gap-1 text-[10px] text-amber-700 dark:text-amber-300">
                    <ShieldAlert className="h-3 w-3" />
                    2FA / Maker-Checker
                  </Badge>
                ) : null}
              </div>

              <div>
                <h3 className="text-base font-semibold tracking-tight text-foreground">
                  {entry.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {entry.purpose}
                </p>
              </div>

              {entry.safety ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-foreground">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    <strong className="font-semibold">Safety guardrail:</strong> {entry.safety}
                  </span>
                </div>
              ) : null}

              <div className="grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-md border border-border/70 bg-muted/30 px-2.5 py-1.5">
                  <span className="flex items-center gap-1 font-medium text-foreground">
                    <Lock className="h-3 w-3 text-muted-foreground" />
                    Route RBAC Guard
                  </span>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground" title={entry.rbac}>
                    {entry.rbac}
                  </p>
                </div>
                <div className="rounded-md border border-border/70 bg-muted/30 px-2.5 py-1.5">
                  <span className="flex items-center gap-1 font-medium text-foreground">
                    <Compass className="h-3 w-3 text-muted-foreground" />
                    Deep-Link URL
                  </span>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground" title={entry.url}>
                    {entry.url}
                  </p>
                </div>
              </div>

              {(entry.tabs.length > 0 || entry.actions.length > 0 || entry.storeNote) ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {entry.tabs.slice(0, 6).map((t) => (
                    <Badge key={t} variant="outline" className="text-[10px] font-normal">
                      Tab: {t}
                    </Badge>
                  ))}
                  {entry.actions.slice(0, 4).map((a) => (
                    <Badge key={a} variant="secondary" className="text-[10px] font-normal">
                      Action: {a}
                    </Badge>
                  ))}
                  {entry.storeNote ? (
                    <Badge variant="outline" className="text-[10px] font-normal text-muted-foreground">
                      {entry.storeNote}
                    </Badge>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
              <span className="text-[11px] text-muted-foreground">
                Chapter {USER_GUIDE_CHAPTERS.find((c) => c.id === entry.chapterId)?.number ?? "—"} ·{" "}
                {entry.screenshots.length} screenshot{entry.screenshots.length === 1 ? "" : "s"}
              </span>
              <Button
                size="sm"
                onClick={() => navigate(entry.viewId, entry.queryParams)}
              >
                Open View
                <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
              </Button>
            </div>
          </div>

          <div className="border-t border-border bg-muted/20 p-3 lg:col-span-5 lg:border-s lg:border-t-0">
            {primaryShot ? (
              <div className="space-y-2">
                <button
                  type="button"
                  aria-label={`Zoom screenshot: ${primaryShot.alt}`}
                  onClick={() =>
                    setLightbox({
                      src: primaryShot.src,
                      alt: primaryShot.alt,
                      subtitle: `${entry.title} (${entry.url})`,
                    })
                  }
                  className="group relative block aspect-[16/10] w-full overflow-hidden rounded-md border border-border bg-background text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={primaryShot.src}
                    alt={primaryShot.alt}
                    loading="lazy"
                    className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                  <span className="absolute end-2 top-2 inline-flex items-center gap-1 rounded bg-background/90 px-2 py-0.5 text-[10px] font-medium text-foreground shadow-sm">
                    <Expand className="h-3 w-3" />
                    Zoom
                  </span>
                </button>
                {entry.screenshots.length > 1 ? (
                  <div className="grid grid-cols-2 gap-2">
                    {entry.screenshots.slice(1).map((shot) => (
                      <button
                        key={shot.src}
                        type="button"
                        aria-label={`Zoom screenshot: ${shot.alt}`}
                        onClick={() =>
                          setLightbox({
                            src: shot.src,
                            alt: shot.alt,
                            subtitle: `${entry.title} — ${shot.alt}`,
                          })
                        }
                        className="group relative block aspect-[16/10] overflow-hidden rounded border border-border bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={shot.src}
                          alt={shot.alt}
                          loading="lazy"
                          className="h-full w-full object-cover object-top"
                        />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex h-full min-h-[160px] items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground">
                No screenshot available
              </div>
            )}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                {USER_GUIDE_META.totalViews} Views Documented · {USER_FLOW_GUIDES.length} Flow Guides
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Operator User Guide
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Step-by-step operational runbooks ({USER_FLOW_GUIDES.length} end-to-end user flows)
                plus complete screen reference for all {USER_GUIDE_META.totalViews} Platform
                Super-Admin views.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("getting-started")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Getting Started
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("knowledge-base")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              Knowledge Base
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="User guide metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">User Flow Guides</span>
              <ListChecks className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {USER_FLOW_GUIDES.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              147/147 views covered step-by-step
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Documented Views</span>
              <BookOpen className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {USER_GUIDE_META.totalViews}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              100% view-router coverage
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Live Screenshots</span>
              <Expand className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {USER_GUIDE_META.totalScreenshots}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Captured via headless Playwright
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                New in {USER_GUIDE_META.baselineCommit}
              </span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {USER_GUIDE_META.newViewsCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Hardened with route RBAC guards
            </p>
          </div>
        </section>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
          <TabsList className="grid w-full grid-cols-2 lg:w-auto lg:inline-grid lg:grid-cols-5">
            <TabsTrigger value="flow-guides">
              User Flow Guides ({USER_FLOW_GUIDES.length})
            </TabsTrigger>
            <TabsTrigger value="views">All {USER_GUIDE_META.totalViews} Views</TabsTrigger>
            <TabsTrigger value="onboarding">Auth, Onboarding &amp; Shell</TabsTrigger>
            <TabsTrigger value="flows">
              Critical Screens ({USER_GUIDE_INTERACTIVE_FLOWS.length})
            </TabsTrigger>
            <TabsTrigger value="hardening">Playbooks &amp; Hardening</TabsTrigger>
          </TabsList>

          {/* TAB 1 (DEFAULT): STEP-BY-STEP USER FLOW GUIDES */}
          <TabsContent value="flow-guides" className="space-y-5">
            <Card>
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={flowSearch}
                      onChange={(e) => setFlowSearch(e.target.value)}
                      placeholder="Search how-to guides (e.g. provision tenant, external integration, BYOK, Bynix Battles, Maker-Checker, View-As)…"
                      className="ps-9"
                      aria-label="Search user flow guides"
                    />
                  </div>
                  {(flowSearch || flowCategory !== "All") ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setFlowSearch("");
                        setFlowCategory("All");
                      }}
                    >
                      <X className="me-1 h-3.5 w-3.5" />
                      Reset
                    </Button>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {USER_FLOW_CATEGORIES.map((cat) => {
                    const active = flowCategory === cat;
                    const count =
                      cat === "All"
                        ? USER_FLOW_GUIDES.length
                        : (flowCategoryCounts.get(cat) ?? 0);
                    return (
                      <Button
                        key={cat}
                        size="sm"
                        variant={active ? "default" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setFlowCategory(cat)}
                      >
                        {cat}
                        <span
                          className={cn(
                            "ms-1.5 font-mono text-[10px]",
                            active ? "opacity-90" : "text-muted-foreground",
                          )}
                        >
                          {count}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-5 lg:grid-cols-12">
              {/* Left: Flow Navigator */}
              <div className="space-y-2 lg:col-span-4 lg:sticky lg:top-20 lg:self-start">
                <p className="px-1 text-xs font-medium text-muted-foreground">
                  {filteredFlows.length} Guide{filteredFlows.length === 1 ? "" : "s"}
                </p>
                {filteredFlows.length === 0 ? (
                  <Card>
                    <CardContent className="py-8 text-center text-xs text-muted-foreground">
                      No guides match your filter.
                    </CardContent>
                  </Card>
                ) : (
                  <div className="space-y-2 lg:max-h-[72vh] lg:overflow-y-auto lg:pe-1">
                    {filteredFlows.map((flow) => {
                      const isSelected = activeFlow?.id === flow.id;
                      return (
                        <button
                          key={flow.id}
                          type="button"
                          onClick={() => setSelectedFlowId(flow.id)}
                          className={cn(
                            "w-full rounded-lg border p-3.5 text-start transition-colors",
                            isSelected
                              ? "border-primary bg-primary/5 shadow-sm"
                              : "border-border bg-card hover:border-primary/40 hover:bg-muted/40",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="outline" className="text-[10px] font-normal">
                              {flow.category}
                            </Badge>
                            <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {flow.estimatedTime}
                            </span>
                          </div>
                          <p className="mt-2 text-sm font-semibold leading-snug text-foreground">
                            {flow.title}
                          </p>
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {flow.summary}
                          </p>
                          <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                            {flow.steps.length} steps
                            <ArrowRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right: Active Step-by-Step Runbook */}
              {activeFlow ? (
                <div id="selected-flow-runbook" className="space-y-5 lg:col-span-8">
                  <Card>
                    <CardHeader className="space-y-3 border-b border-border pb-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="text-[11px]">
                          {activeFlow.category}
                        </Badge>
                        <Badge variant="outline" className="gap-1 text-[11px] font-normal">
                          <Clock className="h-3 w-3" />
                          {activeFlow.estimatedTime}
                        </Badge>
                        <Badge variant="outline" className="gap-1 text-[11px] font-normal">
                          <ListChecks className="h-3 w-3" />
                          {activeFlow.steps.length} Steps
                        </Badge>
                      </div>
                      <div>
                        <h2 className="text-xl font-semibold tracking-tight text-foreground">
                          {activeFlow.title}
                        </h2>
                        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                          {activeFlow.summary}
                        </p>
                      </div>

                      <div className="grid gap-3 pt-1 sm:grid-cols-2">
                        <div className="rounded-md border border-border/70 bg-muted/30 px-3 py-2 text-xs">
                          <span className="flex items-center gap-1.5 font-medium text-foreground">
                            <Users className="h-3.5 w-3.5 text-muted-foreground" />
                            Required Roles
                          </span>
                          <p className="mt-1 text-muted-foreground">
                            {activeFlow.requiredRoles.join(" · ")}
                          </p>
                        </div>
                        <div className="rounded-md border border-border/70 bg-muted/30 px-3 py-2 text-xs">
                          <span className="flex items-center gap-1.5 font-medium text-foreground">
                            <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                            Required Permissions
                          </span>
                          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                            {activeFlow.requiredPermissions.join(", ")}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {activeFlow.guardrails.map((g) => (
                          <Badge
                            key={g}
                            variant="outline"
                            className="gap-1 border-amber-500/40 bg-amber-500/5 text-[10px] font-normal text-foreground"
                          >
                            <ShieldCheck className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                            {g}
                          </Badge>
                        ))}
                      </div>
                    </CardHeader>

                    <CardContent className="bg-emerald-500/5 px-5 py-3.5">
                      <p className="flex items-start gap-2 text-xs leading-relaxed text-foreground">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          <strong className="font-semibold">Expected Outcome:</strong>{" "}
                          {activeFlow.outcome}
                        </span>
                      </p>
                    </CardContent>
                  </Card>

                  {/* Numbered Step Cards */}
                  <div className="space-y-4">
                    {activeFlow.steps.map((step) => (
                      <Card key={`${activeFlow.id}-step-${step.stepNumber}`} className="overflow-hidden">
                        <div className="grid gap-0 xl:grid-cols-12">
                          <div
                            className={cn(
                              "flex flex-col justify-between gap-4 p-5",
                              step.screenshot ? "xl:col-span-7" : "xl:col-span-12",
                            )}
                          >
                            <div className="space-y-3">
                              <div className="flex items-start gap-3">
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                                  {step.stepNumber}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <h3 className="text-base font-semibold text-foreground">
                                    {step.title}
                                  </h3>
                                  <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-primary">
                                    <Compass className="h-3 w-3 shrink-0" />
                                    <span>{step.whereToClick}</span>
                                  </p>
                                </div>
                              </div>

                              <ol className="space-y-2 ps-2 text-sm text-foreground">
                                {step.instructions.map((line, i) => (
                                  <li key={i} className="flex items-start gap-2.5">
                                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-muted font-mono text-[10px] font-semibold text-muted-foreground">
                                      {i + 1}
                                    </span>
                                    <span className="leading-relaxed text-muted-foreground">
                                      {line}
                                    </span>
                                  </li>
                                ))}
                              </ol>

                              {step.guardrailNote ? (
                                <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-foreground">
                                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                                  <span>{step.guardrailNote}</span>
                                </div>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                                ?view={step.viewId}
                              </code>
                              <Button
                                size="sm"
                                onClick={() => navigate(step.viewId, step.queryParams)}
                              >
                                Open Step Screen
                                <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" />
                              </Button>
                            </div>
                          </div>

                          {step.screenshot ? (
                            <div className="border-t border-border bg-muted/20 p-3 xl:col-span-5 xl:border-s xl:border-t-0">
                              <button
                                type="button"
                                aria-label={`Zoom screenshot: ${step.screenshot.alt}`}
                                onClick={() =>
                                  setLightbox({
                                    src: step.screenshot!.src,
                                    alt: step.screenshot!.alt,
                                    subtitle: `Step ${step.stepNumber}: ${step.title} — ${step.whereToClick}`,
                                  })
                                }
                                className="group relative block aspect-[16/10] w-full overflow-hidden rounded-md border border-border bg-background text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={step.screenshot.src}
                                  alt={step.screenshot.alt}
                                  loading="lazy"
                                  className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
                                />
                                <span className="absolute end-2 top-2 inline-flex items-center gap-1 rounded bg-background/90 px-2 py-0.5 text-[10px] font-medium text-foreground shadow-sm">
                                  <Expand className="h-3 w-3" />
                                  Zoom
                                </span>
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </Card>
                    ))}
                  </div>

                  {/* Troubleshooting & Tips */}
                  <Card>
                    <CardHeader className="pb-2">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                        Verification &amp; Troubleshooting Tips
                      </h3>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {activeFlow.troubleshooting.map((tip, i) => (
                        <p key={i} className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                          <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                          <span>{tip}</span>
                        </p>
                      ))}
                    </CardContent>
                  </Card>
                </div>
              ) : null}
            </div>
          </TabsContent>

          {/* TAB 2: ALL 147 VIEWS */}
          <TabsContent value="views" className="space-y-5">
            <Card>
              <CardContent className="space-y-4 p-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search by view ID, title, RBAC permission, tab, or guardrail (e.g. battle-arena, payout, 2FA)…"
                      className="ps-9"
                      aria-label="Search user guide views"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant={onlyProtected ? "default" : "outline"}
                      onClick={() => setOnlyProtected((v) => !v)}
                    >
                      <ShieldAlert className="me-1.5 h-3.5 w-3.5" />
                      2FA / Maker-Checker
                    </Button>
                    <Button
                      size="sm"
                      variant={onlyNew ? "default" : "outline"}
                      onClick={() => setOnlyNew((v) => !v)}
                    >
                      <Sparkles className="me-1.5 h-3.5 w-3.5" />
                      New ({USER_GUIDE_META.newViewsCount})
                    </Button>
                    {hasFilters ? (
                      <Button size="sm" variant="ghost" onClick={resetFilters}>
                        <X className="me-1 h-3.5 w-3.5" />
                        Reset
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {GROUP_FILTERS.map((group) => {
                    const active = selectedGroup === group;
                    const count =
                      group === "All"
                        ? USER_GUIDE_VIEWS.length
                        : (groupCounts.get(group) ?? 0);
                    return (
                      <Button
                        key={group}
                        size="sm"
                        variant={active ? "default" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setSelectedGroup(group)}
                      >
                        {group}
                        <span className={cn("ms-1.5 font-mono text-[10px]", active ? "opacity-90" : "text-muted-foreground")}>
                          {count}
                        </span>
                      </Button>
                    );
                  })}
                </div>

                <p className="text-xs text-muted-foreground">
                  Showing <strong className="font-semibold text-foreground">{filteredViews.length}</strong> of{" "}
                  {USER_GUIDE_VIEWS.length} registered views. Tip: click the{" "}
                  <strong className="font-medium text-foreground">Page Guide</strong> icon in the topbar on any screen to see documentation and step-by-step flows for that page.
                </p>
              </CardContent>
            </Card>

            {filteredViews.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
                  <Search className="h-8 w-8 text-muted-foreground/60" />
                  <div>
                    <p className="text-sm font-medium text-foreground">No matching views found</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Try clearing a filter pill or searching by view ID, permission, or group name.
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={resetFilters}>
                    Reset filters
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {filteredViews.map(renderViewCard)}
              </div>
            )}
          </TabsContent>

          {/* TAB 3: AUTH, ONBOARDING & SHELL */}
          <TabsContent value="onboarding" className="space-y-8">
            <section className="space-y-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-foreground">
                  Authentication &amp; Account Restriction
                </h2>
                <p className="text-xs text-muted-foreground">
                  Credentials sign-in, forgot password recovery, mandatory 6-digit 2FA OTP, and the public{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
                    /account-locked
                  </code>{" "}
                  screen.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {USER_GUIDE_AUTH_FLOWS.map((item) => renderGalleryCard(item))}
              </div>
            </section>

            <section className="space-y-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-foreground">
                  Public Self-Serve Prop Firm Intake (
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm text-foreground">
                    /apply
                  </code>
                  )
                </h2>
                <p className="text-xs text-muted-foreground">
                  Unauthenticated 3-step firm intake wizard and KYB application tracker (
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
                    /apply?track=APP-BETA-2026
                  </code>
                  ).
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {USER_GUIDE_ONBOARDING_FLOWS.map((item) => renderGalleryCard(item))}
              </div>
            </section>

            <section className="space-y-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-foreground">
                  Global Shell Chrome &amp; Productivity Drawers
                </h2>
                <p className="text-xs text-muted-foreground">
                  Persistent topbar utilities available from every screen across all 7 sidebar groups.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {USER_GUIDE_SHELL_CONTROLS.map((item) => renderGalleryCard(item))}
              </div>
            </section>
          </TabsContent>

          {/* TAB 4: CRITICAL SCREENS */}
          <TabsContent value="flows" className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                Critical High-Risk &amp; Multi-Step Screen Snapshots
              </h2>
              <p className="text-xs text-muted-foreground">
                Live screenshots of dialogs, drawers, wizards, and 2FA / Maker-Checker gates. Click any screenshot to inspect full-size, or jump straight into the screen.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {USER_GUIDE_INTERACTIVE_FLOWS.map((item) => renderGalleryCard(item, true))}
            </div>
          </TabsContent>

          {/* TAB 5: PLAYBOOKS & HARDENING STATUS */}
          <TabsContent value="hardening" className="space-y-6">
            <div className="grid gap-4 md:grid-cols-3">
              <Card>
                <CardHeader className="pb-2">
                  <h3 className="text-sm font-semibold text-foreground">1. TwoFactorDialog (Step-Up OTP)</h3>
                </CardHeader>
                <CardContent className="text-xs leading-relaxed text-muted-foreground">
                  6-digit OTP verification required on protected actions. Entering <code className="rounded bg-muted px-1 font-mono text-foreground">000000</code> intentionally simulates a rejected code; <code className="rounded bg-muted px-1 font-mono text-foreground">123456</code> verifies cleanly.
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <h3 className="text-sm font-semibold text-foreground">2. Maker-Checker Approvals (10m TTL)</h3>
                </CardHeader>
                <CardContent className="text-xs leading-relaxed text-muted-foreground">
                  Destructive fleet actions route through <code className="rounded bg-muted px-1 font-mono text-foreground">SensitiveActionDialog</code> with diff preview, required reason, and confirm phrases (<code className="font-mono">HALT</code>, <code className="font-mono">PAUSE</code>, <code className="font-mono">RESTORE</code>). Self-approval is blocked — switch to Dana Whitfield to sign off.
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <h3 className="text-sm font-semibold text-foreground">3. Read-Only View-As Mode (15m TTL)</h3>
                </CardHeader>
                <CardContent className="text-xs leading-relaxed text-muted-foreground">
                  Impersonation locks mutation controls outside <code className="rounded bg-muted px-1 font-mono text-foreground">[data-readonly-allow]</code> and pins a sticky amber banner with countdown timer, Open Tenant Console, Renew, and End Session.
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Demo Operator Accounts (password: <code className="font-mono">demo-password</code> · OTP: <code className="font-mono">123456</code>)
                </h2>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 text-start font-medium">Email</th>
                      <th className="px-4 py-2.5 text-start font-medium">Operator</th>
                      <th className="px-4 py-2.5 text-start font-medium">Role</th>
                      <th className="px-4 py-2.5 text-start font-medium">Scope</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <tr key={acc.email}>
                        <td className="px-4 py-2.5 font-mono text-foreground">{acc.email}</td>
                        <td className="px-4 py-2.5 font-medium text-foreground">{acc.name}</td>
                        <td className="px-4 py-2.5">
                          <Badge variant="outline" className="text-[10px] font-normal">
                            {acc.role}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">{acc.scope}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Resolved Hardening Fixes (Applied on {USER_GUIDE_META.baselineCommit})
                </h2>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {USER_GUIDE_HARDENING_RESOLVED.map((item) => (
                  <div key={item.area} className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-0.5 pe-4">
                      <p className="text-sm font-medium text-foreground">{item.area}</p>
                      <p className="text-xs leading-relaxed text-muted-foreground">{item.detail}</p>
                    </div>
                    <Badge variant="secondary" className="w-fit shrink-0 text-[10px] text-emerald-700 dark:text-emerald-300">
                      {item.status}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Info className="h-4 w-4 text-primary" />
                  Upstream Observations (Backlog Notes)
                </h2>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {USER_GUIDE_UPSTREAM_OBSERVATIONS.map((obs) => (
                  <div key={obs.title} className="space-y-0.5 px-5 py-3.5">
                    <p className="text-sm font-medium text-foreground">{obs.title}</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">{obs.detail}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      <Dialog open={Boolean(lightbox)} onOpenChange={(o) => !o && setLightbox(null)}>
        <DialogContent
          className="max-w-5xl p-4 sm:p-5"
          onKeyDown={(e) => {
            if (e.key === "Escape") setLightbox(null);
          }}
        >
          <DialogHeader className="pe-8">
            <DialogTitle className="text-base">{lightbox?.alt}</DialogTitle>
            {lightbox?.subtitle ? (
              <DialogDescription className="text-xs">{lightbox.subtitle}</DialogDescription>
            ) : null}
          </DialogHeader>
          {lightbox ? (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lightbox.src}
                  alt={lightbox.alt}
                  className="max-h-[75vh] w-full object-contain"
                />
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="Close screenshot preview"
                  onClick={() => setLightbox(null)}
                >
                  <X className="me-1 h-3.5 w-3.5" /> Close
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
