"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Cpu,
  Megaphone,
  Pin,
  RotateCcw,
  Search,
  ShieldAlert,
  Terminal,
  Wallet,
} from "lucide-react";
import {
  countAnnouncementsByTag,
  filterAnnouncementsFeed,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";
import { useToast } from "@/hooks/use-toast";
import { ANNOUNCEMENTS_FEED } from "@/lib/trader-store";

const TAG_LINKS: Record<string, { label: string; href: string }> = {
  "Platform Upgrade": { label: "Open Web Terminal", href: "/web-terminal" },
  "Payout Operations": { label: "Review Payout Rails", href: "/withdrawal-methods" },
  "Risk Policy": { label: "Inspect Economic Calendar", href: "/economic-calendar" },
};

const TAG_IMPACTS: Record<string, string> = {
  "Platform Upgrade": "Applies to cTrader, TradeLocker & MT5 bridges",
  "Payout Operations": "Available for funded accounts with 2+ prior payouts",
  "Risk Policy": "Active across Evaluation & Funded Live accounts",
};

function tagHeaderAccent(tag: string): string {
  if (tag === "Platform Upgrade") {
    return "border-b border-emerald-500/20 bg-gradient-to-br from-emerald-500/[0.08] via-card to-card";
  }
  if (tag === "Payout Operations") {
    return "border-b border-sky-500/20 bg-gradient-to-br from-sky-500/[0.07] via-card to-card";
  }
  return "border-b border-amber-500/20 bg-gradient-to-br from-amber-500/[0.08] via-card to-card";
}

function tagTextClass(tag: string): string {
  if (tag === "Platform Upgrade") return "text-emerald-700 dark:text-emerald-400";
  if (tag === "Payout Operations") return "text-sky-700 dark:text-sky-400";
  return "text-amber-700 dark:text-amber-400";
}

export function AnnouncementsPage() {
  const { toast } = useToast();
  const [filter, setFilter] = useState<string>("ALL");
  const [query, setQuery] = useState<string>("");
  const [pinnedOnly, setPinnedOnly] = useState<boolean>(false);
  const [acknowledgedIds, setAcknowledgedIds] = useState<string[]>([]);

  const categories = ["ALL", "Platform Upgrade", "Payout Operations", "Risk Policy"];
  const counts = useMemo(() => countAnnouncementsByTag(ANNOUNCEMENTS_FEED), []);

  const pinnedNotice = useMemo(
    () => ANNOUNCEMENTS_FEED.find((item) => item.pinned) ?? ANNOUNCEMENTS_FEED[0],
    [],
  );

  const visible = useMemo(
    () =>
      filterAnnouncementsFeed(ANNOUNCEMENTS_FEED, {
        tagFilter: filter,
        query,
        pinnedOnly,
      }),
    [filter, query, pinnedOnly],
  );

  const toggleAck = (id: string, title: string) => {
    setAcknowledgedIds((prev) => {
      const exists = prev.includes(id);
      if (!exists) {
        toast({
          title: "Advisory acknowledged",
          description: title,
        });
        return [...prev, id];
      }
      return prev.filter((x) => x !== id);
    });
  };

  const resetFilters = () => {
    setFilter("ALL");
    setQuery("");
    setPinnedOnly(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Firm Announcements & Release Notes"
        description="Official execution bridge upgrades, instant settlement SLA improvements, and risk desk operational advisories."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/economic-calendar" className="whitespace-nowrap">
                <CalendarClock className="mr-1.5 h-4 w-4" />
                Economic Calendar
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/rules" className="whitespace-nowrap">
                Trading Rules
                <ArrowUpRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </div>
        }
      />

      {/* Full-width 4-column KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiMetricCard
          label="Active Advisories"
          value={String(counts.total)}
          hint={`${counts.pinned} pinned release · ${acknowledgedIds.length} acknowledged`}
          icon={<Megaphone className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Execution Bridge SLA"
          value="-18 ms"
          hint="LD4 London & NY4 New York hubs upgraded"
          tone="positive"
          icon={<Cpu className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="USDC Settlement SLA"
          value="< 2 hrs"
          hint="Automated TRC-20 up to $25,000"
          tone="positive"
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Desk Operational State"
          value="Nominal"
          hint="All bridges, risk feeds & rails online"
          tone="positive"
          icon={<Activity className="h-4 w-4" />}
        />
      </div>

      {/* Single Dark Forest-Emerald Pinned Release Spotlight */}
      {pinnedNotice ? (
        <Card className="relative overflow-hidden border-[#2c4736]/75 bg-gradient-to-br from-[#13221a] via-[#17291f] to-[#0f1914] py-0 text-white shadow-sm">
          <CardContent className="p-6">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
              <div className="space-y-4 lg:col-span-8">
                <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#96dfb0]">
                    <Pin className="h-3.5 w-3.5" />
                    Pinned Operational Bulletin
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{pinnedNotice.tag}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{pinnedNotice.date}</span>
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl text-balance">
                    {pinnedNotice.title}
                  </h2>
                  <p className="max-w-2xl text-sm text-white/80">
                    {pinnedNotice.summary}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-4 border-t border-white/15 pt-4 text-xs">
                  <div>
                    <div className="text-white/65">Latency Delta</div>
                    <div className="mt-0.5 font-mono text-base font-semibold text-[#8ee0aa] tabular-nums">
                      -18.0 ms
                    </div>
                  </div>
                  <div>
                    <div className="text-white/65">Liquidity Hubs</div>
                    <div className="mt-0.5 font-mono text-base font-semibold text-white">
                      LD4 / NY4
                    </div>
                  </div>
                  <div>
                    <div className="text-white/65">Commission Impact</div>
                    <div className="mt-0.5 font-mono text-base font-semibold text-white">
                      $0.00 Change
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 lg:col-span-4 lg:border-l lg:border-white/15 lg:pl-6">
                <div className="text-xs text-white/70">
                  Direct System Action
                </div>
                <Button
                  size="sm"
                  className="bg-white text-[#102018] hover:bg-white/90 whitespace-nowrap"
                  asChild
                >
                  <Link href="/web-terminal">
                    <Terminal className="mr-1.5 h-3.5 w-3.5" />
                    Open Web Terminal
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => toggleAck(pinnedNotice.id, pinnedNotice.title)}
                  className="border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white whitespace-nowrap"
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                  {acknowledgedIds.includes(pinnedNotice.id)
                    ? "Acknowledged"
                    : "Acknowledge Notice"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Filter Tabs, Search, & Pinned Toggle */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {categories.map((cat) => {
            const count = cat === "ALL" ? counts.total : (counts.byTag[cat] ?? 0);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  filter === cat
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat === "ALL" ? "All Updates" : cat} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search release notes or dates..."
              className="pl-8"
            />
          </div>
          <Button
            type="button"
            variant={pinnedOnly ? "default" : "outline"}
            size="sm"
            onClick={() => setPinnedOnly((p) => !p)}
            className="whitespace-nowrap"
          >
            <Pin className="mr-1.5 h-3.5 w-3.5" />
            Pinned Only
          </Button>
        </div>
      </div>

      {/* Main Release Feed + Operational Status Matrix */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-4 lg:col-span-8">
          {visible.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-foreground">
                    No bulletins match &ldquo;{query.trim() || filter}&rdquo;
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Reset filters to view all platform upgrades, payout SLA notices, and risk advisories.
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Reset Filters
                </Button>
              </CardContent>
            </Card>
          ) : (
            visible.map((item) => {
              const action = TAG_LINKS[item.tag];
              const impact = TAG_IMPACTS[item.tag];
              const isAck = acknowledgedIds.includes(item.id);
              return (
                <Card
                  key={item.id}
                  className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs transition-colors hover:border-primary/35"
                >
                  <CardHeader
                    className={`flex flex-row flex-wrap items-center justify-between gap-2 px-6 pt-4 pb-3 [.border-b]:pb-3 ${tagHeaderAccent(item.tag)}`}
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`font-semibold ${tagTextClass(item.tag)}`}>
                        {item.tag}
                      </span>
                      <span aria-hidden="true" className="text-muted-foreground">
                        ·
                      </span>
                      <span className="font-mono text-muted-foreground tabular-nums">
                        {item.date}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      {item.pinned ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-primary">
                          <Pin className="h-3 w-3" />
                          Pinned
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => toggleAck(item.id, item.title)}
                        className={`inline-flex items-center gap-1 font-medium transition-colors ${
                          isAck
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isAck ? "Acknowledged" : "Mark Read"}
                      </button>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3 px-6 py-4">
                    <div className="space-y-1.5">
                      <CardTitle className="text-base font-semibold text-foreground">
                        {item.title}
                      </CardTitle>
                      <CardDescription className="text-sm leading-relaxed text-muted-foreground">
                        {item.summary}
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3 text-xs">
                      <span className="text-muted-foreground">
                        {impact ?? "Applies to active Apex Markets trader accounts"}
                      </span>
                      {action ? (
                        <Link
                          href={action.href}
                          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline whitespace-nowrap"
                        >
                          {action.label}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>

        {/* Operational Status & Advisory Sidebar */}
        <div className="space-y-4 lg:col-span-4">
          <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs">
            <CardHeader className="border-b border-border/65 bg-muted/30 px-5 pt-4 pb-3 [.border-b]:pb-3">
              <CardTitle className="text-sm font-semibold text-foreground">
                Infrastructure &amp; Settlement SLA
              </CardTitle>
              <CardDescription className="text-xs">
                Live operational metrics across execution and payout rails.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border/60 px-5 py-1 text-xs">
              {[
                {
                  name: "cTrader & TradeLocker Bridges",
                  state: "18ms Faster",
                  tone: "text-emerald-700 dark:text-emerald-400",
                },
                {
                  name: "MetaTrader 5 ApexLive-04",
                  state: "Operational",
                  tone: "text-emerald-700 dark:text-emerald-400",
                },
                {
                  name: "USDC (TRC-20) Fast Rail",
                  state: "< 2 Hours",
                  tone: "text-emerald-700 dark:text-emerald-400",
                },
                {
                  name: "Weekend Gap Margin Rule",
                  state: "Monitor Fri NY",
                  tone: "text-amber-700 dark:text-amber-400",
                },
              ].map((row) => (
                <div
                  key={row.name}
                  className="flex items-center justify-between gap-2 py-3"
                >
                  <span className="font-medium text-foreground">{row.name}</span>
                  <span className={`font-mono font-semibold whitespace-nowrap ${row.tone}`}>
                    {row.state}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs">
            <CardHeader className="border-b border-border/65 bg-muted/30 px-5 pt-4 pb-3 [.border-b]:pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <ShieldAlert className="h-4 w-4 text-primary" />
                Alert &amp; Policy Links
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 px-5 py-4 text-xs">
              <Link
                href="/notification-preferences"
                className="flex items-center justify-between rounded-lg border border-border/70 px-3.5 py-2.5 font-medium text-foreground transition-colors hover:bg-muted/40"
              >
                <span className="flex items-center gap-2">
                  <BellRing className="h-3.5 w-3.5 text-muted-foreground" />
                  Configure Bulletin Alerts
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>
              <Link
                href="/withdrawal-methods"
                className="flex items-center justify-between rounded-lg border border-border/70 px-3.5 py-2.5 font-medium text-foreground transition-colors hover:bg-muted/40"
              >
                <span className="flex items-center gap-2">
                  <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
                  Verify Instant USDC Rail
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>
              <Link
                href="/support"
                className="flex items-center justify-between rounded-lg border border-border/70 px-3.5 py-2.5 font-medium text-foreground transition-colors hover:bg-muted/40"
              >
                <span className="flex items-center gap-2">
                  <Megaphone className="h-3.5 w-3.5 text-muted-foreground" />
                  Contact Operations Desk
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
