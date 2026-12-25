"use client";

import { useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Download,
  FileEdit,
  Lock,
  OctagonAlert,
  Pencil,
  Plus,
  Radio,
  ShieldOff,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  addEmergencySymbolHalt,
  addMarketScheduleEvent,
  broadcastMarketScheduleEvent,
  deleteMarketScheduleEvent,
  toggleEmergencySymbolHalt,
  updateMarketScheduleEvent,
  useEnterpriseFleet,
  type MarketScheduleEvent,
  type SymbolHaltRule,
} from "@/lib/platform/enterprise-fleet-store";

const VENUES: MarketScheduleEvent["venue"][] = [
  "CME",
  "FX / London-NY",
  "US Indices",
  "US Equities / Options",
  "Energy / Commodities",
  "Crypto",
];

const CATEGORIES: Array<{ value: MarketScheduleEvent["category"]; label: string }> = [
  { value: "holiday", label: "Market Holiday" },
  { value: "early_close", label: "Early Close" },
  { value: "dst_rollover", label: "DST Rollover" },
  { value: "news_embargo", label: "News Embargo" },
];

const HALT_SCOPES: Array<{ value: SymbolHaltRule["scope"]; label: string }> = [
  { value: "all_tenants", label: "All Tenants" },
  { value: "futures_only", label: "Futures Only" },
  { value: "cfd_only", label: "CFD Only" },
  { value: "equities_options_only", label: "Equities & Options Only" },
  { value: "crypto_only", label: "Crypto Only" },
];

function formatUtcShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d)} UTC`;
}

function formatEmbargo(before: number, after: number): string {
  return before === after ? `±${before}m` : `-${before}m / +${after}m`;
}

export function GlobalMarketCalendarPage() {
  const { user, navigate } = usePlatform();
  const { marketEvents, symbolHalts } = useEnterpriseFleet();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  // Filters
  const [venueFilter, setVenueFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Create / Edit event dialog
  const [eventDialogOpen, setEventDialogOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState<MarketScheduleEvent["venue"]>("CME");
  const [category, setCategory] = useState<MarketScheduleEvent["category"]>("holiday");
  const [startsAt, setStartsAt] = useState("2026-12-24T18:00:00Z");
  const [endsAt, setEndsAt] = useState("2026-12-26T00:00:00Z");
  const [symbolsText, setSymbolsText] = useState("ES, NQ, GC, XAUUSD");
  const [embargoBefore, setEmbargoBefore] = useState("15");
  const [embargoAfter, setEmbargoAfter] = useState("15");

  // Delete event confirm
  const [deleteTarget, setDeleteTarget] = useState<MarketScheduleEvent | null>(null);

  // Add Symbol Halt Rule dialog
  const [haltRuleDialogOpen, setHaltRuleDialogOpen] = useState(false);
  const [newHaltSymbol, setNewHaltSymbol] = useState("");
  const [newHaltScope, setNewHaltScope] = useState<SymbolHaltRule["scope"]>("all_tenants");
  const [newHaltReason, setNewHaltReason] = useState("");
  const [newHaltImmediate, setNewHaltImmediate] = useState(false);

  // Toggle halt sensitive action dialog
  const [toggleHaltTarget, setToggleHaltTarget] = useState<SymbolHaltRule | null>(null);

  const stats = useMemo(() => {
    const broadcasted = marketEvents.filter((e) => e.broadcasted).length;
    const pendingDrafts = marketEvents.filter((e) => !e.broadcasted).length;
    const activeHalts = symbolHalts.filter((h) => h.halted).length;
    const embargoes = marketEvents.filter((e) => e.category === "news_embargo").length;
    return { broadcasted, pendingDrafts, activeHalts, embargoes };
  }, [marketEvents, symbolHalts]);

  const filteredEvents = useMemo(
    () =>
      marketEvents.filter((ev) => {
        if (venueFilter !== "all" && ev.venue !== venueFilter) return false;
        if (categoryFilter !== "all" && ev.category !== categoryFilter) return false;
        return true;
      }),
    [marketEvents, venueFilter, categoryFilter],
  );

  const openCreateEvent = () => {
    setEditingEventId(null);
    setTitle("");
    setVenue("CME");
    setCategory("holiday");
    setStartsAt("2026-12-24T18:00:00Z");
    setEndsAt("2026-12-26T00:00:00Z");
    setSymbolsText("ES, NQ, GC, XAUUSD");
    setEmbargoBefore("15");
    setEmbargoAfter("15");
    setEventDialogOpen(true);
  };

  const openEditEvent = (ev: MarketScheduleEvent) => {
    setEditingEventId(ev.id);
    setTitle(ev.title);
    setVenue(ev.venue);
    setCategory(ev.category);
    setStartsAt(ev.startsAt);
    setEndsAt(ev.endsAt);
    setSymbolsText(ev.affectedSymbols.join(", "));
    setEmbargoBefore(String(ev.embargoMinutesBefore));
    setEmbargoAfter(String(ev.embargoMinutesAfter));
    setEventDialogOpen(true);
  };

  const validateAndSubmitEvent = (draft: boolean) => {
    if (!canManage) return;
    if (!title.trim()) {
      toast({
        title: "Missing event title",
        description: "Enter a holiday, early close, DST rollover, or news embargo title.",
        variant: "destructive",
      });
      return;
    }
    const startMs = Date.parse(startsAt);
    const endMs = Date.parse(endsAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      toast({
        title: "Invalid UTC timestamp",
        description: "Use valid ISO-8601 UTC strings such as 2026-12-24T18:00:00Z.",
        variant: "destructive",
      });
      return;
    }
    if (endMs <= startMs) {
      toast({
        title: "Invalid event window",
        description: "Ends At (UTC) must be strictly later than Starts At (UTC).",
        variant: "destructive",
      });
      return;
    }
    const before = Math.max(0, Math.round(Number(embargoBefore) || 0));
    const after = Math.max(0, Math.round(Number(embargoAfter) || 0));
    const symbols = symbolsText
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const payload = {
      title: title.trim(),
      venue,
      category,
      startsAt: new Date(startMs).toISOString(),
      endsAt: new Date(endMs).toISOString(),
      affectedSymbols: symbols.length > 0 ? symbols : ["ALL"],
      embargoMinutesBefore: before,
      embargoMinutesAfter: after,
    };

    if (editingEventId) {
      updateMarketScheduleEvent(editingEventId, payload, user.name);
      toast({
        title: "Market schedule event updated",
        description: `"${payload.title}" changes saved.`,
      });
    } else {
      const created = addMarketScheduleEvent(payload, user.name, { draft });
      toast({
        title: draft ? "Draft saved" : "Market schedule event broadcasted",
        description: draft
          ? `"${created.title}" saved as draft. Push it fleet-wide when ready.`
          : `"${created.title}" published atomically to Prop Admin and Trader portals.`,
      });
    }
    setEventDialogOpen(false);
    setEditingEventId(null);
  };

  const handleAddHaltRule = () => {
    if (!canManage) return;
    if (!newHaltSymbol.trim()) {
      toast({
        title: "Symbol required",
        description: "Enter an instrument symbol (e.g. XAUUSD, NQZ6, BTCUSD).",
        variant: "destructive",
      });
      return;
    }
    const rule = addEmergencySymbolHalt(
      {
        symbol: newHaltSymbol,
        scope: newHaltScope,
        reason: newHaltReason.trim() || "Emergency halt rule created by Platform Ops",
        halted: newHaltImmediate,
      },
      user.name,
    );
    toast({
      title: rule.halted
        ? `Added & HALTED ${rule.symbol}`
        : `Added symbol halt rule for ${rule.symbol}`,
      description: `Scope: ${rule.scope.replace(/_/g, " ")}.`,
    });
    setNewHaltSymbol("");
    setNewHaltReason("");
    setNewHaltImmediate(false);
    setHaltRuleDialogOpen(false);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredEvents,
      [
        { key: "title", header: "Title", value: (e) => e.title },
        { key: "venue", header: "Venue", value: (e) => e.venue },
        { key: "category", header: "Category", value: (e) => e.category },
        { key: "startsAt", header: "Starts At (UTC)", value: (e) => e.startsAt },
        { key: "endsAt", header: "Ends At (UTC)", value: (e) => e.endsAt },
        { key: "embargoBefore", header: "Embargo Before (min)", value: (e) => e.embargoMinutesBefore },
        { key: "embargoAfter", header: "Embargo After (min)", value: (e) => e.embargoMinutesAfter },
        { key: "symbols", header: "Affected Symbols", value: (e) => e.affectedSymbols.join(" / ") },
        { key: "broadcasted", header: "Status", value: (e) => (e.broadcasted ? "broadcasted" : "draft") },
      ],
      `global-market-calendar-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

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
                  stats.activeHalts > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : stats.pendingDrafts > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.activeHalts > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : stats.pendingDrafts > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {stats.activeHalts > 0
                  ? `${stats.activeHalts} symbol halt${stats.activeHalts === 1 ? "" : "s"} active`
                  : `${stats.broadcasted} events synced fleet-wide`}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Global Market Calendar &amp; Symbol Halts
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Authoritative fleet calendar for holidays, early closes, DST rollovers, news embargoes, and emergency symbol kill-switches synced across Prop Admin and Trader portals.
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
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {canManage ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setHaltRuleDialogOpen(true)}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  Add Halt Rule
                </Button>
                <Button
                  size="sm"
                  onClick={openCreateEvent}
                  className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Publish Event
                </Button>
              </>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Market calendar metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Scheduled Market Events
              </span>
              <CalendarClock className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {marketEvents.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {stats.broadcasted} synced fleet-wide
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Active Symbol Halts
              </span>
              <OctagonAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  stats.activeHalts > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.activeHalts}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Real-time order-routing blocks
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                News Embargo Windows
              </span>
              <Radio className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.embargoes}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pre/post catalyst blackout rules
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pending Drafts</span>
              {stats.pendingDrafts > 0 ? (
                <FileEdit className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              )}
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {stats.pendingDrafts}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {stats.pendingDrafts > 0
                ? "Unbroadcasted drafts awaiting release"
                : "All events synced across portals"}
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Emergency Symbol Halt Kill-Switches ══ */}
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Emergency Symbol Halt Kill-Switches</CardTitle>
              <CardDescription>
                Toggling a halt requires 2FA step-up, exact symbol confirmation, and a recorded reason. Halting broadcasts an immediate global banner across scoped tenants.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Operational Reason</TableHead>
                  <TableHead>Updated By</TableHead>
                  <TableHead className="text-end">Emergency Control</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {symbolHalts.map((halt) => (
                  <TableRow key={halt.id}>
                    <TableCell className="font-mono font-semibold">{halt.symbol}</TableCell>
                    <TableCell className="text-xs uppercase text-muted-foreground">
                      {halt.scope.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={halt.halted ? "danger" : "success"}>
                        {halt.halted ? "HALTED" : "TRADING"}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="max-w-[280px] whitespace-normal text-xs text-muted-foreground">
                      {halt.reason}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div>{halt.updatedBy}</div>
                      <div className="font-mono text-[10.5px] text-muted-foreground">
                        {formatUtcShort(halt.updatedAt)}
                      </div>
                    </TableCell>
                    <TableCell className="text-end">
                      {canManage ? (
                        <Button
                          size="sm"
                          variant={halt.halted ? "outline" : "destructive"}
                          onClick={() => setToggleHaltTarget(halt)}
                        >
                          <ShieldOff className="me-1.5 h-3.5 w-3.5" />
                          {halt.halted ? "Resume Trading" : "Halt Symbol"}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Read-only</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Market Schedule Events ══ */}
        <Card>
          <CardHeader className="gap-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Authoritative Holidays, Early Closes &amp; News Embargoes
                </CardTitle>
                <CardDescription>
                  Eliminates per-tenant misconfiguration on CME early closes, DST server clock rollovers, and high-impact macro news windows.
                </CardDescription>
              </div>
              <Badge variant="outline" className="w-fit font-mono text-[10.5px] tabular-nums">
                {filteredEvents.length} of {marketEvents.length} events
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={venueFilter} onValueChange={setVenueFilter}>
                <SelectTrigger className="h-8 w-48 text-xs" aria-label="Filter by venue">
                  <SelectValue placeholder="All Venues" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Venues</SelectItem>
                  {VENUES.map((v) => (
                    <SelectItem key={v} value={v}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter by category">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Event &amp; Venue</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>UTC Window (Start – End)</TableHead>
                  <TableHead>Affected Symbols</TableHead>
                  <TableHead>Broadcast Status</TableHead>
                  <TableHead className="text-end">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEvents.map((ev) => (
                  <TableRow key={ev.id}>
                    <TableCell className="max-w-[260px] whitespace-normal">
                      <div className="font-medium text-foreground">{ev.title}</div>
                      <div className="text-xs text-muted-foreground">{ev.venue}</div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={ev.category === "news_embargo" ? "warning" : "info"}>
                        {ev.category.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="font-mono text-[11px] tabular-nums">
                      <div>{formatUtcShort(ev.startsAt)}</div>
                      <div className="text-muted-foreground">
                        to {formatUtcShort(ev.endsAt)}
                      </div>
                      <div className="mt-0.5 text-amber-700 dark:text-amber-400">
                        Embargo {formatEmbargo(ev.embargoMinutesBefore, ev.embargoMinutesAfter)}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[180px] whitespace-normal font-mono text-xs">
                      {ev.affectedSymbols.join(", ")}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={ev.broadcasted ? "success" : "muted"}>
                        {ev.broadcasted ? "Synced Fleet-Wide" : "Draft / Pending"}
                      </StatusBadge>
                      {ev.broadcastedAt ? (
                        <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                          {formatUtcShort(ev.broadcastedAt)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-end">
                      {canManage ? (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant={ev.broadcasted ? "outline" : "default"}
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              broadcastMarketScheduleEvent(ev.id, user.name);
                              toast({
                                title: "Broadcast pushed to all apps",
                                description: `"${ev.title}" synced to Prop Admin & Trader economic calendars.`,
                              });
                            }}
                          >
                            <Radio className="me-1 h-3 w-3" />
                            {ev.broadcasted ? "Re-Broadcast" : "Broadcast"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            aria-label={`Edit ${ev.title}`}
                            onClick={() => openEditEvent(ev)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0 text-rose-700 hover:text-rose-700 dark:text-rose-400"
                            aria-label={`Delete ${ev.title}`}
                            onClick={() => setDeleteTarget(ev)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Read-only</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      {/* Create / Edit Market Event Dialog */}
      <Dialog open={eventDialogOpen} onOpenChange={setEventDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingEventId
                ? "Edit Market Schedule Event"
                : "Publish Global Market Schedule Event"}
            </DialogTitle>
            <DialogDescription>
              Schedule an exchange holiday, early close, DST shift, or macro news blackout window.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="mc-title">Event Title</Label>
              <Input
                id="mc-title"
                placeholder="e.g. Christmas Eve CME Early Close"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Exchange / Venue</Label>
                <Select
                  value={venue}
                  onValueChange={(v) => setVenue(v as MarketScheduleEvent["venue"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VENUES.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Category</Label>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as MarketScheduleEvent["category"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="mc-start">Starts At (UTC ISO)</Label>
                <Input
                  id="mc-start"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mc-end">Ends At (UTC ISO)</Label>
                <Input
                  id="mc-end"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="mc-syms">Affected Symbols (comma-separated)</Label>
              <Input
                id="mc-syms"
                value={symbolsText}
                onChange={(e) => setSymbolsText(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="mc-embargo-before">Embargo Before (min)</Label>
                <Input
                  id="mc-embargo-before"
                  type="number"
                  min={0}
                  value={embargoBefore}
                  onChange={(e) => setEmbargoBefore(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mc-embargo-after">Embargo After (min)</Label>
                <Input
                  id="mc-embargo-after"
                  type="number"
                  min={0}
                  value={embargoAfter}
                  onChange={(e) => setEmbargoAfter(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            </div>
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setEventDialogOpen(false)}>
              Cancel
            </Button>
            {!editingEventId ? (
              <Button variant="secondary" onClick={() => validateAndSubmitEvent(true)}>
                Save as Draft
              </Button>
            ) : null}
            <Button onClick={() => validateAndSubmitEvent(false)}>
              {editingEventId ? "Save Changes" : "Publish & Broadcast"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Symbol Halt Rule Dialog */}
      <Dialog open={haltRuleDialogOpen} onOpenChange={setHaltRuleDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Emergency Symbol Halt Rule</DialogTitle>
            <DialogDescription>
              Register a symbol kill-switch across all tenants or a specific asset-class scope.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="halt-sym">Symbol</Label>
              <Input
                id="halt-sym"
                placeholder="e.g. BTCUSD, NQZ6, EURTRY"
                value={newHaltSymbol}
                onChange={(e) => setNewHaltSymbol(e.target.value)}
                className="font-mono uppercase"
              />
            </div>
            <div className="space-y-1">
              <Label>Scope</Label>
              <Select
                value={newHaltScope}
                onValueChange={(v) => setNewHaltScope(v as SymbolHaltRule["scope"])}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HALT_SCOPES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="halt-reason">Operational Reason</Label>
              <Input
                id="halt-reason"
                placeholder="e.g. Thin liquidity monitoring ahead of central bank decision"
                value={newHaltReason}
                onChange={(e) => setNewHaltReason(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Engage Halt Immediately</p>
                <p className="text-xs text-muted-foreground">
                  Blocks new orders and pushes a global incident banner right away
                </p>
              </div>
              <Switch
                checked={newHaltImmediate}
                onCheckedChange={setNewHaltImmediate}
                aria-label="Engage halt immediately on creation"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setHaltRuleDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={newHaltImmediate ? "destructive" : "default"}
              onClick={handleAddHaltRule}
            >
              {newHaltImmediate ? "Create & Halt" : "Add Rule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Event Confirmation */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Market Schedule Event?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes &quot;{deleteTarget?.title}&quot; ({deleteTarget?.venue}) from the fleet calendar and syncs the updated schedule to shared storage.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!deleteTarget) return;
                deleteMarketScheduleEvent(deleteTarget.id, user.name);
                toast({
                  title: "Market event deleted",
                  description: `Removed "${deleteTarget.title}" from the fleet calendar.`,
                });
                setDeleteTarget(null);
              }}
            >
              Delete Event
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Toggle Emergency Symbol Halt SensitiveActionDialog */}
      <SensitiveActionDialog
        open={toggleHaltTarget !== null}
        onOpenChange={(open) => !open && setToggleHaltTarget(null)}
        actionKey="market_calendar.symbol_halt"
        title={
          toggleHaltTarget?.halted
            ? `Resume Trading on ${toggleHaltTarget.symbol}`
            : `HALT Trading on ${toggleHaltTarget?.symbol ?? ""}`
        }
        consequence={
          toggleHaltTarget?.halted
            ? "Clears the global halt banner and resumes order routing across scoped tenants."
            : "Immediately blocks new orders on this symbol and broadcasts a critical global incident banner across scoped tenants."
        }
        blastRadius={[
          `Symbol: ${toggleHaltTarget?.symbol ?? ""}`,
          `Scope: ${toggleHaltTarget?.scope.replace(/_/g, " ") ?? ""}`,
          "Synced atomically to Prop Admin and Trader portals",
        ]}
        confirmPhrase={toggleHaltTarget?.symbol}
        requireReason
        onExecute={(reason) => {
          if (!toggleHaltTarget) return;
          toggleEmergencySymbolHalt(toggleHaltTarget.id, reason, user.name);
          toast({
            title: toggleHaltTarget.halted
              ? `Resumed ${toggleHaltTarget.symbol}`
              : `HALTED ${toggleHaltTarget.symbol} fleet-wide`,
            description: toggleHaltTarget.halted
              ? "Global halt banner cleared and execution resumed."
              : "Atomic halt pushed to Prop Admin and Trader portals.",
          });
          setToggleHaltTarget(null);
        }}
      />
    </Page>
  );
}
