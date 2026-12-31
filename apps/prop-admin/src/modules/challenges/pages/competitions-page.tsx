"use client";

/**
 * Competitions — Institutional Prop-Firm Tournament Operations Console.
 *
 * Backs `?view=competitions` with full lifecycle governance, live tournament
 * P&L & prize coverage economics, seat-cap enforcement, integrity-gated
 * settlement receipts, clone/draft deletion, structured rule displays,
 * War-Room surveillance integration, and cross-app trader portal joins.
 */

import * as React from "react";
import {
  Activity,
  AlertTriangle,
  Award,
  Calendar,
  Copy,
  Crown,
  DollarSign,
  Download,
  Flag,
  Lock,
  Medal,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Trophy,
  Unlock,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import {
  announceCompetitionWinners,
  cloneOperatorCompetition,
  closeCompetitionRegistration,
  decideCompetitionEnrollment,
  deleteOperatorCompetition,
  derivePrizeTiers,
  distributeCompetitionPrizes,
  endCompetitionEarly,
  enrollCompetitionTrader,
  reopenCompetitionRegistration,
  saveOperatorCompetition,
  startCompetition as startCompetitionOp,
  toggleCompetitionPause,
  useOperatorCompetitions,
  type Competition,
} from "@/lib/competitions-operator-store";
import { useCrossAppCompetitionJoins } from "@/lib/platform/cross-app-intake";
import { exportToCsv } from "@/lib/platform/export-utils";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { CompetitionWarRoom } from "@/modules/challenges/components/competition-war-room";
import {
  buildSettlementCsvRows,
  buildStandingsCsvRows,
  computeCompetitionEconomics,
  computePortfolioCompetitionKpis,
  countUnresolvedPayoutBandFlags,
  filterCompetitions,
  parseStructuredRules,
} from "@/modules/challenges/competitions-logic";
import {
  CompetitionEditorDialog,
  CompetitionEnrollmentDialog,
} from "./competition-management-dialog";

const statusTone = (s: Competition["status"]) =>
  s === "active" ? "success" : s === "upcoming" ? "info" : "muted";

const medalIcon = (rank: number) =>
  rank === 1 ? Crown : rank === 2 ? Medal : rank === 3 ? Award : Trophy;

const dayFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

function formatWindow(c: Competition): string {
  const s = new Date(`${c.startDate}T00:00:00Z`);
  const e = new Date(`${c.endDate}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) {
    return `${c.startDate} → ${c.endDate}`;
  }
  return `${dayFmt.format(s)} → ${dayFmt.format(e)}`;
}

function prizeLine(c: Competition): string {
  return `${formatCurrencyValue(c.prizePool, "USD")} prize pool · Top ${c.payoutPlaces} paid`;
}

export function CompetitionsPage() {
  const { user, tenant } = usePlatform();
  const canCreate = hasPermission(user, "challenge.create");
  const canManage = hasPermission(user, "challenge.update");
  const actorName = user?.name ?? user?.email ?? "Competition Ops";
  const tid = tenant?.id ?? "platform";

  const list = useOperatorCompetitions();
  const joins = useCrossAppCompetitionJoins(tid);

  const [selectedId, setSelectedId] = React.useState<string | undefined>(
    undefined,
  );
  const [statusFilter, setStatusFilter] = React.useState<
    Competition["status"] | "all"
  >("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [detailTab, setDetailTab] = React.useState("overview");
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Competition | undefined>(
    undefined,
  );
  const [enrollmentFor, setEnrollmentFor] = React.useState<Competition | null>(
    null,
  );
  const [warRoomOpen, setWarRoomOpen] = React.useState(false);
  const [endEarlyTarget, setEndEarlyTarget] =
    React.useState<Competition | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Competition | null>(
    null,
  );

  const kpis = React.useMemo(() => computePortfolioCompetitionKpis(list), [list]);

  const visibleList = React.useMemo(
    () => filterCompetitions(list, statusFilter, searchQuery),
    [list, statusFilter, searchQuery],
  );

  const selected =
    (selectedId ? list.find((c) => c.id === selectedId) : undefined) ??
    visibleList[0] ??
    list[0] ??
    null;

  const selectedEconomics = React.useMemo(
    () => (selected ? computeCompetitionEconomics(selected) : null),
    [selected],
  );

  const selectedParsedRules = React.useMemo(
    () => (selected ? parseStructuredRules(selected.rules) : null),
    [selected],
  );

  const selectedTiers = React.useMemo(() => {
    if (!selected) return [];
    return selected.prizeTiers?.length
      ? selected.prizeTiers
      : derivePrizeTiers(selected);
  }, [selected]);

  const selectedFlagCount = selected
    ? countUnresolvedPayoutBandFlags(selected)
    : 0;

  const joinsForSelected = selected
    ? joins.filter((j) => j.competitionId === selected.id)
    : [];

  const nextId = () => {
    const max = list.reduce((m, c) => {
      const n = Number(c.id.replace(/\D/g, ""));
      return Number.isFinite(n) ? Math.max(m, n) : m;
    }, 0);
    return `COMP-${String(max + 1).padStart(3, "0")}`;
  };

  /* ---------------- Handlers ---------------- */

  const openCreate = () => {
    setEditing(undefined);
    setEditorOpen(true);
  };

  const openEdit = (c: Competition) => {
    setEditing(c);
    setEditorOpen(true);
  };

  const saveCompetition = (comp: Competition) => {
    const exists = list.some((c) => c.id === comp.id);
    saveOperatorCompetition(comp);
    setSelectedId(comp.id);
    toast({
      title: exists ? "Competition updated" : "Competition created",
      description: `${comp.name} — ${prizeLine(comp)}.`,
    });
  };

  const handleClone = (c: Competition) => {
    const cloned = cloneOperatorCompetition(c.id, nextId(), actorName);
    if (!cloned) return;
    setSelectedId(cloned.id);
    toast({
      title: "Competition cloned",
      description: `Created upcoming draft ${cloned.id}: ${cloned.name}.`,
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteOperatorCompetition(deleteTarget.id, actorName);
    if (!res.ok) {
      toast({
        title: "Cannot delete competition",
        description: res.error,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "Draft deleted",
      description: `Removed ${deleteTarget.id} (${deleteTarget.name}).`,
    });
    if (selectedId === deleteTarget.id) setSelectedId(undefined);
    setDeleteTarget(null);
  };

  const closeRegistration = (c: Competition) => {
    closeCompetitionRegistration(c.id);
    toast({
      title: "Registration closed",
      description: `${c.name} — no new entrants can join.`,
    });
  };

  const reopenRegistration = (c: Competition) => {
    reopenCompetitionRegistration(c.id);
    toast({
      title: "Registration reopened",
      description: `${c.name} — entrants can join again.`,
    });
  };

  const startCompetition = (c: Competition) => {
    startCompetitionOp(c.id);
    toast({
      title: "Competition started",
      description: `${c.name} is live — leaderboard tracking is active.`,
    });
  };

  const togglePause = (c: Competition) => {
    const pausing = !c.paused;
    toggleCompetitionPause(c.id);
    toast({
      title: pausing ? "Competition paused" : "Competition resumed",
      description: pausing
        ? `${c.name} — scoring is frozen until resumed.`
        : `${c.name} — scoring is live again.`,
    });
  };

  const handleConfirmEndEarly = () => {
    if (!endEarlyTarget) return;
    endCompetitionEarly(endEarlyTarget.id);
    toast({
      title: "Competition ended early",
      description: `${endEarlyTarget.name} finalized from clean active standings.`,
    });
    setEndEarlyTarget(null);
  };

  const announceWinners = (c: Competition) => {
    announceCompetitionWinners(c.id);
    toast({
      title: "Winners announced",
      description:
        c.winners.map((w) => `${w.place} ${w.trader}`).join(" · ") ||
        "No winners to announce.",
    });
  };

  const distributePrizes = (c: Competition) => {
    const flaggedCount = countUnresolvedPayoutBandFlags(c);
    if (flaggedCount > 0) {
      setWarRoomOpen(true);
      toast({
        title: "Integrity gate blocked prize distribution",
        description: `${flaggedCount} finisher(s) in the payout band have unresolved surveillance flags. Clear or disqualify them in the Live War-Room first.`,
        variant: "destructive",
      });
      return;
    }
    const total = c.winners.reduce((s, w) => s + w.prizeAmount, 0);
    distributeCompetitionPrizes(c.id);
    toast({
      title: "Prizes distributed",
      description: `${formatCurrencyValue(total, "USD")} paid out to ${c.winners.length} winner${c.winners.length === 1 ? "" : "s"} of ${c.name}.`,
    });
  };

  const decideEnrollment = (
    compId: string,
    entrantId: string,
    decision: "approved" | "rejected",
  ) => {
    const target = list.find((c) => c.id === compId);
    if (
      decision === "approved" &&
      target?.participantCap != null &&
      target.participants >= target.participantCap
    ) {
      toast({
        title: "Seat cap reached",
        description: `${target.name} is full (${target.participantCap} seats).`,
        variant: "destructive",
      });
      return;
    }
    decideCompetitionEnrollment(compId, entrantId, decision);
    toast({
      title: decision === "approved" ? "Entrant approved" : "Entrant rejected",
      description: `Enrollment decision recorded for ${target?.name ?? "competition"}.`,
    });
  };

  const enrollTrader = (compId: string, trader: string) => {
    const target = list.find((c) => c.id === compId);
    if (
      target?.participantCap != null &&
      target.participants >= target.participantCap
    ) {
      toast({
        title: "Seat cap reached",
        description: `${target.name} is full (${target.participantCap} seats).`,
        variant: "destructive",
      });
      return;
    }
    enrollCompetitionTrader(compId, trader);
    toast({
      title: "Trader enrolled",
      description: `${trader} is now on the roster.`,
    });
  };

  const handleExportStandings = () => {
    if (!selected) return;
    const rows = buildStandingsCsvRows(selected);
    exportToCsv(`competition-${selected.id}-standings.csv`, rows);
  };

  const handleExportSettlement = () => {
    if (!selected?.prizeSettlement) return;
    const rows = buildSettlementCsvRows(selected);
    exportToCsv(`competition-${selected.id}-settlement.csv`, rows);
  };

  const manageHint = (perm: boolean) =>
    perm ? undefined : "Requires Challenge Management access";

  return (
    <Page>
      <PageHeader
        title="Competitions"
        description="Govern tournament lifecycles, P&L coverage, seat caps, War-Room integrity checks, and prize settlement ledgers."
        icon={Trophy}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!selected}
              onClick={handleExportStandings}
            >
              <Download className="me-1 h-4 w-4" /> Export CSV
            </Button>
            <Button
              size="sm"
              onClick={openCreate}
              disabled={!canCreate}
              title={
                canCreate ? undefined : "Requires Challenge Creation access"
              }
            >
              <Plus className="me-1 h-4 w-4" /> Create Competition
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {!canCreate && !canManage && (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="flex items-center gap-2.5 py-3 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0 text-amber-600" />
              Read-only access: creating, editing, approving entrants, or settling prizes requires{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-foreground">
                challenge.create
              </code>{" "}
              or{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-foreground">
                challenge.update
              </code>
              .
            </CardContent>
          </Card>
        )}

        {/* 4-Card Portfolio KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Active / Total"
            value={`${kpis.active} / ${kpis.total}`}
            deltaLabel={`${kpis.upcoming} upcoming · ${kpis.completed} completed`}
            icon={Trophy}
            tone="positive"
          />
          <MetricCard
            label="Total Entrants"
            value={kpis.totalParticipants.toLocaleString()}
            deltaLabel={`${kpis.pendingApprovalsCount} pending approvals`}
            icon={Users}
          />
          <MetricCard
            label="Prize Pool Exposure"
            value={formatCurrencyValue(kpis.totalPrizePoolUsd, "USD")}
            deltaLabel={`Est. ${formatCurrencyValue(kpis.totalGrossRevenueUsd, "USD")} buy-in/reset rev`}
            icon={DollarSign}
            tone="info"
          />
          <MetricCard
            label="Surveillance Alerts"
            value={kpis.unresolvedIntegrityFlagsCount}
            deltaLabel="Unresolved flags in payout band"
            icon={ShieldAlert}
            tone={kpis.unresolvedIntegrityFlagsCount > 0 ? "warning" : "positive"}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
          {/* Left Sidebar: Searchable Competition List */}
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, ID, symbol…"
                className="h-9 pl-8 text-xs"
              />
            </div>

            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label="Filter competitions by status"
            >
              {(["all", "active", "upcoming", "completed"] as const).map(
                (s) => {
                  const count =
                    s === "all"
                      ? list.length
                      : list.filter((c) => c.status === s).length;
                  const active = statusFilter === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(s)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize transition-colors ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {s} ({count})
                    </button>
                  );
                },
              )}
            </div>

            {visibleList.length === 0 ? (
              <p className="rounded-md border border-dashed p-5 text-center text-xs text-muted-foreground">
                No matching competitions — adjust your search or status filter.
              </p>
            ) : (
              visibleList.map((c) => {
                const pendingCount = c.entrants.filter(
                  (e) => e.status === "pending",
                ).length;
                const flagCount =
                  c.status !== "completed"
                    ? countUnresolvedPayoutBandFlags(c)
                    : 0;
                const fee = c.entryFeeUsd ?? 0;
                return (
                  <Card
                    key={c.id}
                    className={`cursor-pointer transition hover:shadow-md ${selected?.id === c.id ? "ring-2 ring-primary" : ""}`}
                    onClick={() => setSelectedId(c.id)}
                  >
                    <CardContent className="p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge tone={statusTone(c.status)}>
                          {c.status}
                        </StatusBadge>
                        <Badge variant="outline" className="text-[10px]">
                          {c.id}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {fee > 0 ? `$${fee}` : "Free"}
                        </Badge>
                        {c.paused && (
                          <Badge
                            variant="outline"
                            className="text-[10px] text-amber-600"
                          >
                            paused
                          </Badge>
                        )}
                        {!c.registrationOpen && c.status === "upcoming" && (
                          <Badge variant="outline" className="text-[10px]">
                            reg closed
                          </Badge>
                        )}
                        {pendingCount > 0 && (
                          <Badge
                            variant="outline"
                            className="border-blue-500/40 text-[10px] text-blue-700 dark:text-blue-300"
                          >
                            {pendingCount} pending
                          </Badge>
                        )}
                        {flagCount > 0 && (
                          <Badge
                            variant="destructive"
                            className="gap-0.5 text-[10px]"
                          >
                            <AlertTriangle className="h-2.5 w-2.5" />
                            {flagCount} flag{flagCount === 1 ? "" : "s"}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm font-medium">{c.name}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                        <span className="flex items-center gap-1 tabular-nums">
                          <Users className="h-3 w-3" />
                          {c.participants}
                          {c.participantCap ? `/${c.participantCap}` : ""}
                        </span>
                        <span className="flex items-center gap-1 tabular-nums">
                          <DollarSign className="h-3 w-3" />
                          {formatCurrencyValue(c.prizePool, "USD")}
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {formatWindow(c)}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>

          {/* Right Detail Panel */}
          {selected && selectedEconomics && selectedParsedRules && (
            <div className="space-y-4">
              {warRoomOpen && (
                <CompetitionWarRoom
                  competition={selected}
                  actorName={actorName}
                  canManage={canManage}
                />
              )}

              <Card>
                <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">{selected.name}</CardTitle>
                      <StatusBadge tone={statusTone(selected.status)}>
                        {selected.status}
                      </StatusBadge>
                      {selected.paused && (
                        <Badge
                          variant="outline"
                          className="text-[10px] text-amber-600"
                        >
                          paused
                        </Badge>
                      )}
                      {selectedFlagCount > 0 && selected.status !== "completed" && (
                        <StatusBadge tone="warning">
                          {selectedFlagCount} flag{selectedFlagCount === 1 ? "" : "s"} in payout band
                        </StatusBadge>
                      )}
                    </div>
                    <CardDescription className="mt-1">
                      {prizeLine(selected)} · {formatWindow(selected)}
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant={warRoomOpen ? "default" : "outline"}
                      className="h-7 px-2 text-[11px]"
                      onClick={() => setWarRoomOpen((o) => !o)}
                    >
                      <Activity className="me-1 h-3 w-3" />{" "}
                      {warRoomOpen ? "Hide War-Room" : "Live War-Room"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => setEnrollmentFor(selected)}
                    >
                      <UserPlus className="me-1 h-3 w-3" /> Entrants
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      disabled={!canCreate}
                      title={
                        canCreate
                          ? "Clone as upcoming draft (+30 days)"
                          : "Requires Challenge Creation access"
                      }
                      onClick={() => handleClone(selected)}
                    >
                      <Copy className="me-1 h-3 w-3" /> Clone
                    </Button>
                    {selected.status === "upcoming" &&
                      selected.participants === 0 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px] text-destructive hover:text-destructive"
                          disabled={!canManage}
                          title={manageHint(canManage)}
                          onClick={() => setDeleteTarget(selected)}
                        >
                          <Trash2 className="me-1 h-3 w-3" /> Delete Draft
                        </Button>
                      )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Lifecycle Actions Bar */}
                  <div className="flex flex-wrap items-center gap-1.5 rounded-md border bg-muted/30 p-2">
                    {selected.status === "upcoming" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          disabled={!canManage}
                          title={manageHint(canManage)}
                          onClick={() =>
                            selected.registrationOpen
                              ? closeRegistration(selected)
                              : reopenRegistration(selected)
                          }
                        >
                          {selected.registrationOpen ? (
                            <>
                              <Lock className="me-1 h-3 w-3" /> Close registration
                            </>
                          ) : (
                            <>
                              <Unlock className="me-1 h-3 w-3" /> Reopen registration
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          disabled={!canManage}
                          title={manageHint(canManage)}
                          onClick={() => startCompetition(selected)}
                        >
                          <Play className="me-1 h-3 w-3" /> Start now
                        </Button>
                      </>
                    )}
                    {selected.status === "active" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          disabled={!canManage}
                          title={manageHint(canManage)}
                          onClick={() => togglePause(selected)}
                        >
                          {selected.paused ? (
                            <>
                              <Play className="me-1 h-3 w-3" /> Resume
                            </>
                          ) : (
                            <>
                              <Pause className="me-1 h-3 w-3" /> Pause
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px] text-amber-700 hover:text-amber-700 dark:text-amber-400"
                          disabled={!canManage}
                          title={manageHint(canManage)}
                          onClick={() => setEndEarlyTarget(selected)}
                        >
                          <Flag className="me-1 h-3 w-3" /> End early
                        </Button>
                      </>
                    )}
                    {selected.status === "completed" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          disabled={
                            !canManage ||
                            selected.winners.length === 0 ||
                            selected.winnersAnnounced
                          }
                          title={
                            manageHint(canManage) ??
                            (selected.winnersAnnounced
                              ? "Already announced"
                              : undefined)
                          }
                          onClick={() => announceWinners(selected)}
                        >
                          <Megaphone className="me-1 h-3 w-3" />{" "}
                          {selected.winnersAnnounced
                            ? "Announced"
                            : "Announce winners"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          disabled={
                            !canManage ||
                            selected.winners.length === 0 ||
                            selected.prizesDistributed ||
                            selectedFlagCount > 0
                          }
                          title={
                            manageHint(canManage) ??
                            (selected.prizesDistributed
                              ? "Already paid"
                              : selectedFlagCount > 0
                                ? `${selectedFlagCount} flagged finisher(s) must be cleared or disqualified in War-Room`
                                : undefined)
                          }
                          onClick={() => distributePrizes(selected)}
                        >
                          <Wallet className="me-1 h-3 w-3" />{" "}
                          {selected.prizesDistributed
                            ? "Prizes paid"
                            : "Distribute prizes"}
                        </Button>
                      </>
                    )}
                    {selected.status !== "completed" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px]"
                        disabled={!canManage}
                        title={manageHint(canManage)}
                        onClick={() => openEdit(selected)}
                      >
                        <Pencil className="me-1 h-3 w-3" /> Edit
                      </Button>
                    )}
                  </div>

                  {/* 4 Operational Tabs */}
                  <Tabs
                    value={detailTab}
                    onValueChange={setDetailTab}
                    className="space-y-4"
                  >
                    <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
                      <TabsTrigger value="overview" className="text-xs">
                        Overview & Economics
                      </TabsTrigger>
                      <TabsTrigger value="standings" className="text-xs">
                        Standings
                      </TabsTrigger>
                      <TabsTrigger value="prizes" className="text-xs">
                        Prizes & Ledger
                      </TabsTrigger>
                      <TabsTrigger value="rules" className="text-xs">
                        Rules & Joins
                      </TabsTrigger>
                    </TabsList>

                    {/* TAB 1: Overview & Economics */}
                    <TabsContent value="overview" className="space-y-4">
                      <div className="rounded-lg border p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Tournament P&amp;L &amp; Funding Coverage
                          </h4>
                          <StatusBadge
                            tone={
                              selectedEconomics.netMarginUsd >= 0
                                ? "success"
                                : "warning"
                            }
                          >
                            {selectedEconomics.coverageRatioPct}% covered
                          </StatusBadge>
                        </div>

                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                          <div className="rounded-md bg-muted/30 p-2.5">
                            <p className="text-[10px] uppercase text-muted-foreground">
                              Buy-In Revenue
                            </p>
                            <p className="font-mono text-sm font-bold tabular-nums">
                              {formatCurrencyValue(
                                selectedEconomics.buyInRevenueUsd,
                                "USD",
                              )}
                            </p>
                          </div>
                          <div className="rounded-md bg-muted/30 p-2.5">
                            <p className="text-[10px] uppercase text-muted-foreground">
                              Est. Reset Revenue
                            </p>
                            <p className="font-mono text-sm font-bold tabular-nums">
                              {formatCurrencyValue(
                                selectedEconomics.resetRevenueUsd,
                                "USD",
                              )}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              ~{selectedEconomics.estimatedResetsCount} resets
                            </p>
                          </div>
                          <div className="rounded-md bg-muted/30 p-2.5">
                            <p className="text-[10px] uppercase text-muted-foreground">
                              Prize Liability
                            </p>
                            <p className="font-mono text-sm font-bold tabular-nums">
                              {formatCurrencyValue(
                                selectedEconomics.totalPrizeLiabilityUsd,
                                "USD",
                              )}
                            </p>
                            {selectedEconomics.nonCashRewardValueUsd > 0 && (
                              <p className="text-[10px] text-muted-foreground">
                                {formatCurrencyValue(
                                  selectedEconomics.cashPrizeLiabilityUsd,
                                  "USD",
                                )}{" "}
                                cash +{" "}
                                {formatCurrencyValue(
                                  selectedEconomics.nonCashRewardValueUsd,
                                  "USD",
                                )}{" "}
                                non-cash
                              </p>
                            )}
                          </div>
                          <div className="rounded-md bg-muted/30 p-2.5">
                            <p className="text-[10px] uppercase text-muted-foreground">
                              Net Margin / Cost
                            </p>
                            <p
                              className={`font-mono text-sm font-bold tabular-nums ${
                                selectedEconomics.netMarginUsd >= 0
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-amber-700 dark:text-amber-400"
                              }`}
                            >
                              {selectedEconomics.netMarginUsd >= 0 ? "+" : ""}
                              {formatCurrencyValue(
                                selectedEconomics.netMarginUsd,
                                "USD",
                              )}
                            </p>
                          </div>
                          <div className="rounded-md bg-muted/30 p-2.5">
                            <p className="text-[10px] uppercase text-muted-foreground">
                              Break-Even Entrants
                            </p>
                            <p className="font-mono text-sm font-bold tabular-nums">
                              {selectedEconomics.breakEvenEntrants != null
                                ? `${selectedEconomics.breakEvenEntrants}`
                                : "Marketing funded"}
                            </p>
                          </div>
                          <div className="rounded-md bg-muted/30 p-2.5">
                            <p className="text-[10px] uppercase text-muted-foreground">
                              Seats Filled
                            </p>
                            <p className="font-mono text-sm font-bold tabular-nums">
                              {selected.participants}
                              {selected.participantCap
                                ? ` / ${selected.participantCap}`
                                : " (uncapped)"}
                            </p>
                          </div>
                        </div>

                        {selectedEconomics.seatUtilizationPct != null && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-muted-foreground">
                              <span>Seat Capacity Utilization</span>
                              <span className="font-mono tabular-nums">
                                {selectedEconomics.seatUtilizationPct}% (
                                {selectedEconomics.remainingSeats} left)
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={`h-full transition-all ${
                                  selectedEconomics.seatUtilizationPct >= 95
                                    ? "bg-rose-500"
                                    : selectedEconomics.seatUtilizationPct >= 75
                                      ? "bg-amber-500"
                                      : "bg-emerald-500"
                                }`}
                                style={{
                                  width: `${selectedEconomics.seatUtilizationPct}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="rounded-lg border p-3.5 space-y-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Trading Parameters &amp; Reset Policy
                        </h4>
                        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                          <div>
                            <p className="text-[10px] uppercase text-muted-foreground">
                              Starting Balance
                            </p>
                            <p className="font-mono font-semibold">
                              {formatCurrencyValue(
                                selected.startingBalanceUsd ?? 100000,
                                "USD",
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] uppercase text-muted-foreground">
                              Entry Model
                            </p>
                            <p className="font-semibold">
                              {(selected.entryFeeUsd ?? 0) > 0
                                ? `Paid (${formatCurrencyValue(selected.entryFeeUsd!, "USD")})`
                                : "Free Entry"}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] uppercase text-muted-foreground">
                              Reset Rules
                            </p>
                            <p className="font-semibold">
                              {selected.allowResets
                                ? `Up to ${selected.maxResetsPerEntrant ?? 1} @ ${
                                    (selected.resetFeeUsd ?? 0) > 0
                                      ? formatCurrencyValue(
                                          selected.resetFeeUsd!,
                                          "USD",
                                        )
                                      : "Free"
                                  }`
                                : "Single-attempt elimination"}
                            </p>
                          </div>
                        </div>
                        <div className="space-y-1.5 border-t pt-2.5">
                          <p className="text-[10px] uppercase text-muted-foreground">
                            Allowed Symbols
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              selected.allowedSymbols ?? [
                                "EURUSD",
                                "GBPUSD",
                                "XAUUSD",
                              ]
                            ).map((sym) => (
                              <Badge
                                key={sym}
                                variant="secondary"
                                className="font-mono text-[10px]"
                              >
                                {sym}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      </div>
                    </TabsContent>

                    {/* TAB 2: Standings */}
                    <TabsContent value="standings" className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          {selected.status === "completed"
                            ? "Finalized podium results."
                            : "Live rankings synced from the War-Room feed."}
                        </p>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            onClick={handleExportStandings}
                          >
                            <Download className="me-1 h-3 w-3" /> Export CSV
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            onClick={() => setWarRoomOpen(true)}
                          >
                            <Activity className="me-1 h-3 w-3" /> Open War-Room
                          </Button>
                        </div>
                      </div>

                      {selected.status === "completed" ? (
                        selected.winners.length === 0 ? (
                          <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                            No qualified standings at close.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {selected.winners.map((w) => {
                              const Icon =
                                w.place === "1st"
                                  ? Crown
                                  : w.place === "2nd"
                                    ? Medal
                                    : Award;
                              return (
                                <div
                                  key={w.place}
                                  className="flex items-center gap-2 rounded-md border p-2.5 text-xs"
                                >
                                  <Icon
                                    className={`h-4 w-4 ${w.place === "1st" ? "text-amber-500" : w.place === "2nd" ? "text-slate-400" : "text-amber-700"}`}
                                  />
                                  <span className="w-10 font-semibold">
                                    {w.place}
                                  </span>
                                  <span className="flex-1 font-medium">
                                    {w.trader}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className="font-mono text-[10px]"
                                  >
                                    {formatCurrencyValue(w.prizeAmount, "USD")}
                                  </Badge>
                                  {selected.prizesDistributed && (
                                    <StatusBadge tone="success">
                                      Paid
                                    </StatusBadge>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )
                      ) : selected.leaderboard.length === 0 ? (
                        <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                          No standings yet — start the competition or tick the War-Room feed.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {selected.leaderboard.map((entry) => {
                            const Icon = medalIcon(entry.rank);
                            return (
                              <div
                                key={entry.rank}
                                className="flex items-center gap-2 rounded-md border p-2.5 text-xs"
                              >
                                <Icon
                                  className={`h-4 w-4 ${entry.rank === 1 ? "text-amber-500" : entry.rank === 2 ? "text-slate-400" : entry.rank === 3 ? "text-amber-700" : "text-muted-foreground"}`}
                                />
                                <span className="w-8 font-mono font-semibold">
                                  #{entry.rank}
                                </span>
                                <span className="flex-1 font-medium">
                                  {entry.trader}
                                </span>
                                <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                  {entry.score >= 0 ? "+" : ""}
                                  {entry.score}%
                                </span>
                                <Badge
                                  variant="outline"
                                  className="font-mono text-[10px]"
                                >
                                  {entry.prizeAmount > 0
                                    ? formatCurrencyValue(
                                        entry.prizeAmount,
                                        "USD",
                                      )
                                    : "—"}
                                </Badge>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </TabsContent>

                    {/* TAB 3: Prize Tiers & Settlement Ledger */}
                    <TabsContent value="prizes" className="space-y-4">
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Prize Tier Schedule
                        </h4>
                        <div className="overflow-hidden rounded-lg border">
                          <table className="w-full text-xs">
                            <thead className="bg-muted/50 text-[10px] uppercase text-muted-foreground">
                              <tr>
                                <th className="px-3 py-2 text-left">Ranks</th>
                                <th className="px-3 py-2 text-left">Kind</th>
                                <th className="px-3 py-2 text-left">Reward</th>
                                <th className="px-3 py-2 text-right">
                                  Value / Seat
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {selectedTiers.map((tier, idx) => (
                                <tr key={idx}>
                                  <td className="px-3 py-2 font-mono font-medium">
                                    #{tier.rankFrom}
                                    {tier.rankTo > tier.rankFrom
                                      ? `–#${tier.rankTo}`
                                      : ""}
                                  </td>
                                  <td className="px-3 py-2">
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] capitalize"
                                    >
                                      {tier.kind.replace("-", " ")}
                                    </Badge>
                                  </td>
                                  <td className="px-3 py-2 font-medium">
                                    {tier.label}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                                    {tier.valueUsd != null
                                      ? formatCurrencyValue(
                                          tier.valueUsd,
                                          "USD",
                                        )
                                      : "—"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="space-y-2 border-t pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Settlement Ledger Receipt
                          </h4>
                          {selected.prizeSettlement && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px]"
                              onClick={handleExportSettlement}
                            >
                              <Download className="me-1 h-3 w-3" /> Export
                              Ledger CSV
                            </Button>
                          )}
                        </div>

                        {!selected.prizeSettlement ? (
                          <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                            Prizes have not been settled yet. Open the Live War-Room and run Prize Settlement Review once integrity flags are cleared.
                          </p>
                        ) : (
                          <div className="space-y-2 rounded-lg border bg-emerald-500/5 p-3">
                            <p className="text-xs text-muted-foreground">
                              Settled by{" "}
                              <strong className="text-foreground">
                                {selected.prizeSettlement.settledBy}
                              </strong>{" "}
                              on{" "}
                              {new Date(
                                selected.prizeSettlement.settledAt,
                              ).toLocaleString("en-US", {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </p>
                            <div className="overflow-hidden rounded-md border bg-background">
                              <table className="w-full text-xs">
                                <thead className="bg-muted/50 text-[10px] uppercase text-muted-foreground">
                                  <tr>
                                    <th className="px-2.5 py-1.5 text-left">
                                      Rank
                                    </th>
                                    <th className="px-2.5 py-1.5 text-left">
                                      Trader
                                    </th>
                                    <th className="px-2.5 py-1.5 text-left">
                                      Reward
                                    </th>
                                    <th className="px-2.5 py-1.5 text-right">
                                      Cash Paid
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y">
                                  {selected.prizeSettlement.allocations.map(
                                    (a) => (
                                      <tr key={a.rank}>
                                        <td className="px-2.5 py-1.5 font-mono">
                                          #{a.rank}
                                        </td>
                                        <td className="px-2.5 py-1.5 font-medium">
                                          {a.trader}
                                        </td>
                                        <td className="px-2.5 py-1.5">
                                          {a.rewardLabel}
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                                          {formatCurrencyValue(
                                            a.cashUsd,
                                            "USD",
                                          )}
                                        </td>
                                      </tr>
                                    ),
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    </TabsContent>

                    {/* TAB 4: Rules & Portal Joins */}
                    <TabsContent value="rules" className="space-y-4">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div className="rounded-md border bg-muted/20 p-2.5">
                          <p className="text-[10px] uppercase text-muted-foreground">
                            Max Daily DD
                          </p>
                          <p className="font-mono text-sm font-bold">
                            {selectedParsedRules.maxDailyLossPct != null
                              ? `${selectedParsedRules.maxDailyLossPct}%`
                              : "—"}
                          </p>
                        </div>
                        <div className="rounded-md border bg-muted/20 p-2.5">
                          <p className="text-[10px] uppercase text-muted-foreground">
                            Max Overall DD
                          </p>
                          <p className="font-mono text-sm font-bold">
                            {selectedParsedRules.maxOverallDdPct != null
                              ? `${selectedParsedRules.maxOverallDdPct}%`
                              : "—"}
                          </p>
                        </div>
                        <div className="rounded-md border bg-muted/20 p-2.5">
                          <p className="text-[10px] uppercase text-muted-foreground">
                            Min Trades
                          </p>
                          <p className="font-mono text-sm font-bold">
                            {selectedParsedRules.minTrades != null
                              ? selectedParsedRules.minTrades
                              : "—"}
                          </p>
                        </div>
                        <div className="rounded-md border bg-muted/20 p-2.5">
                          <p className="text-[10px] uppercase text-muted-foreground">
                            Min Consistency
                          </p>
                          <p className="font-mono text-sm font-bold">
                            {selectedParsedRules.minConsistencyScore != null
                              ? `${selectedParsedRules.minConsistencyScore}%`
                              : "—"}
                          </p>
                        </div>
                      </div>

                      <div>
                        <p className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                          Additional Qualification Rules
                        </p>
                        {selectedParsedRules.customRules.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No custom qualification rules configured.
                          </p>
                        ) : (
                          <ul className="space-y-1">
                            {selectedParsedRules.customRules.map((r, i) => (
                              <li
                                key={i}
                                className="rounded-md border bg-muted/15 px-3 py-1.5 text-xs"
                              >
                                {r}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="border-t pt-3">
                        <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                          <UserPlus className="h-3.5 w-3.5" /> Joined via trader
                          portal ({joinsForSelected.length})
                        </p>
                        {joinsForSelected.length === 0 ? (
                          <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                            No portal joins yet for this competition.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {joinsForSelected.map((j) => (
                              <div
                                key={j.id}
                                className="flex items-center gap-2 rounded-md border p-2 text-xs"
                              >
                                <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
                                <span className="font-medium">
                                  {j.traderName}
                                </span>
                                <span className="flex-1 text-[10px] text-muted-foreground">
                                  joined{" "}
                                  {new Date(j.joinedAt).toLocaleString(
                                    "en-US",
                                    {
                                      month: "short",
                                      day: "numeric",
                                      hour: "numeric",
                                      minute: "2-digit",
                                    },
                                  )}
                                </span>
                                <Badge variant="outline" className="text-[10px]">
                                  {j.source}
                                </Badge>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </PageContent>

      {/* Create / Edit Wizard Dialog */}
      {editorOpen && (
        <CompetitionEditorDialog
          key={editing?.id ?? "new-competition"}
          open
          onOpenChange={setEditorOpen}
          initial={editing}
          nextId={nextId()}
          onSave={saveCompetition}
        />
      )}

      {/* Enrollment Management Dialog (RBAC + Seat Cap Enforced) */}
      {enrollmentFor && (
        <CompetitionEnrollmentDialog
          key={enrollmentFor.id}
          open
          onOpenChange={(open) => {
            if (!open) setEnrollmentFor(null);
          }}
          competition={
            list.find((c) => c.id === enrollmentFor.id) ?? enrollmentFor
          }
          canManage={canManage}
          onDecide={(entrantId, decision) =>
            decideEnrollment(enrollmentFor.id, entrantId, decision)
          }
          onEnroll={(trader) => enrollTrader(enrollmentFor.id, trader)}
        />
      )}

      {/* End Competition Early Confirmation Dialog */}
      <Dialog
        open={Boolean(endEarlyTarget)}
        onOpenChange={(open) => !open && setEndEarlyTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <Flag className="h-4 w-4" /> End {endEarlyTarget?.name} Early?
            </DialogTitle>
            <DialogDescription>
              This immediately locks competition status to{" "}
              <strong>completed</strong>, finalizes podium winners from clean
              active standings, and publishes results to the trader portal.
            </DialogDescription>
          </DialogHeader>
          {endEarlyTarget &&
            countUnresolvedPayoutBandFlags(endEarlyTarget) > 0 && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4" />
                  {countUnresolvedPayoutBandFlags(endEarlyTarget)} unresolved
                  surveillance flag(s) in the payout band!
                </p>
                <p className="mt-1">
                  Prize distribution will remain blocked until flagged entrants
                  are cleared or disqualified in the Live War-Room.
                </p>
              </div>
            )}
          <DialogFooter className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEndEarlyTarget(null);
                setWarRoomOpen(true);
              }}
            >
              Open War-Room Instead
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleConfirmEndEarly}
            >
              Confirm End Early
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Upcoming Draft Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-4 w-4" /> Delete Draft {deleteTarget?.id}?
            </DialogTitle>
            <DialogDescription>
              Permanently removes{" "}
              <strong>{deleteTarget?.name}</strong>. Only upcoming drafts with
              zero participants can be deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleConfirmDelete}
            >
              Delete Draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
