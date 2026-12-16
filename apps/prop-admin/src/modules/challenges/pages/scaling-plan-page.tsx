"use client";

/**
 * R10-A1 — Scaling Plan Automation Workbench (operator-facing).
 *
 * Interactive operator console over `scaling-plan-store`:
 *   • Milestone CRUD (New / Edit / Delete modal — audited & persisted).
 *   • Scaling-Up Approval Queue tab for eligible funded traders with
 *     1-click Approve (+25% Capital & Split Upgrade) / Defer / Decline,
 *     emitting `scaling.milestone-reached` with `actor: "prop-admin"`.
 *   • Real per-account scaling progress rows (fixes tenantId bug + `$$`).
 */

import { useMemo, useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/components/platform/status";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  getTenantAccounts,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import {
  addMilestone,
  getAllScalingProgress,
  getScalingMilestones,
  getScalingStats,
  removeMilestone,
  updateMilestone,
  useScalingVersion,
  type ScalingMilestone,
  type ScalingProgress,
} from "@/lib/scaling-plan-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Trash2,
  TrendingUp,
  XCircle,
} from "lucide-react";

const PHASE_BADGE: Record<string, string> = {
  scaling:
    "bg-blue-50/40 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400 dark:border-blue-700",
  funded:
    "bg-emerald-50/40 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-700",
  blocked:
    "bg-rose-50/40 text-rose-700 border-rose-200 dark:bg-rose-900/20 dark:text-rose-400 dark:border-rose-700",
};

interface ScalingCandidate {
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  currentSize: number;
  proposedSize: number;
  currentSplit: number;
  proposedSplit: number;
  profitPct: number;
  payoutsCompleted: number;
  status: "eligible" | "approved" | "deferred" | "declined";
}

export function ScalingPlanPage() {
  const { runtime, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Firm Operator";
  const scalingVersion = useScalingVersion();

  const milestones = useMemo(() => {
    void scalingVersion;
    return getScalingMilestones();
  }, [scalingVersion]);

  const stats = useMemo(() => {
    void scalingVersion;
    return getScalingStats();
  }, [scalingVersion]);

  const tradersById = useMemo(
    () => new Map(getTenantTraders(tid).map((t) => [t.id, t])),
    [tid],
  );

  // Merge real store scaling progress with active funded tenant accounts
  const progressRows = useMemo<ScalingProgress[]>(() => {
    void scalingVersion;
    const stored = getAllScalingProgress();
    if (stored.length > 0) {
      return [...stored].sort((a, b) => b.currentProfitPct - a.currentProfitPct);
    }
    const accounts = getTenantAccounts(tid).slice(0, 10);
    return accounts.map((acc, idx) => {
      const tr = tradersById.get(acc.traderId);
      const baseSize = acc.balance >= 150_000 ? 200_000 : acc.balance >= 75_000 ? 100_000 : 50_000;
      const profitPct = Number((((acc.equity - baseSize) / baseSize) * 100).toFixed(2));
      return {
        accountId: acc.id,
        traderId: acc.traderId,
        traderName: tr?.name ?? acc.login,
        currentPhase: acc.status === "breached" ? "blocked" : idx % 2 === 0 ? "funded" : "scaling",
        currentMilestoneIndex: profitPct >= 10 ? 2 : profitPct >= 5 ? 1 : 0,
        profitableDays: 6 + (idx % 9),
        tradingDays: 12 + (idx % 14),
        currentProfitPct: Math.max(0, profitPct),
        totalBreaches: acc.status === "breached" ? 1 : 0,
        cumulativeProfit: Math.max(0, acc.equity - baseSize),
        peakEquity: Math.max(acc.balance, acc.equity),
        currentAccountSize: baseSize,
        currentProfitSplitPct: profitPct >= 10 ? 85 : 80,
      };
    });
  }, [scalingVersion, tid, tradersById]);

  // Scaling-Up Approval Queue decisions keyed by accountId
  const [queueDecisions, setQueueDecisions] = useState<
    Record<string, "approved" | "deferred" | "declined">
  >({});

  const candidates = useMemo<ScalingCandidate[]>(() => {
    const accounts = getTenantAccounts(tid).filter((a) => a.status === "active").slice(0, 8);
    return accounts.map((acc, idx) => {
      const tr = tradersById.get(acc.traderId);
      const currentSize = acc.balance >= 150_000 ? 200_000 : acc.balance >= 75_000 ? 100_000 : 50_000;
      const currentSplit = idx % 3 === 0 ? 85 : 80;
      return {
        accountId: acc.id,
        login: acc.login,
        traderId: acc.traderId,
        traderName: tr?.name ?? `Trader ${idx + 1}`,
        currentSize,
        proposedSize: Math.round(currentSize * 1.25),
        currentSplit,
        proposedSplit: Math.min(90, currentSplit + 5),
        profitPct: Number((10.4 + (idx % 5) * 1.8).toFixed(1)),
        payoutsCompleted: 2 + (idx % 3),
        status: queueDecisions[acc.id] ?? "eligible",
      };
    });
  }, [tid, tradersById, queueDecisions]);

  // Milestone Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mName, setMName] = useState("");
  const [mDesc, setMDesc] = useState("");
  const [mProfitPct, setMProfitPct] = useState("10");
  const [mMinDays, setMMinDays] = useState("10");
  const [mNewSize, setMNewSize] = useState("125000");
  const [mNewSplit, setMNewSplit] = useState("85");
  const [mZeroBreach, setMZeroBreach] = useState(true);

  const openNewMilestone = () => {
    setEditingId(null);
    setMName("");
    setMDesc("");
    setMProfitPct("10");
    setMMinDays("10");
    setMNewSize("125000");
    setMNewSplit("85");
    setMZeroBreach(true);
    setModalOpen(true);
  };

  const openEditMilestone = (m: ScalingMilestone) => {
    setEditingId(m.id);
    setMName(m.name);
    setMDesc(m.description);
    setMProfitPct(String(m.profitTargetPct));
    setMMinDays(String(m.minTradingDays ?? 5));
    setMNewSize(String(m.newAccountSize ?? ""));
    setMNewSplit(String(m.newProfitSplitPct ?? ""));
    setMZeroBreach(m.requireZeroBreaches !== false);
    setModalOpen(true);
  };

  const handleSaveMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mName.trim()) return;
    const payload = {
      name: mName.trim(),
      description: mDesc.trim() || `Upgrade at +${mProfitPct}% net profit`,
      profitTargetPct: Math.max(1, Number(mProfitPct) || 10),
      minTradingDays: Math.max(0, Number(mMinDays) || 0),
      newAccountSize: mNewSize.trim() ? Number(mNewSize) : undefined,
      newProfitSplitPct: mNewSplit.trim() ? Number(mNewSplit) : undefined,
      requireZeroBreaches: mZeroBreach,
    };
    if (editingId) {
      updateMilestone(editingId, payload, actor);
      toast({ title: "Milestone updated", description: `${payload.name} saved and audited.` });
    } else {
      addMilestone(payload, actor);
      toast({ title: "Milestone created", description: `${payload.name} added to scaling plan.` });
    }
    setModalOpen(false);
  };

  const handleQueueDecision = (
    c: ScalingCandidate,
    decision: "approved" | "deferred" | "declined",
  ) => {
    setQueueDecisions((prev) => ({ ...prev, [c.accountId]: decision }));
    recordAudit({
      action:
        decision === "approved"
          ? "Approved scaling-up upgrade"
          : decision === "deferred"
            ? "Deferred scaling-up review"
            : "Declined scaling-up upgrade",
      entity: "scaling-plan",
      entityId: c.accountId,
      summary: `${c.traderName} (${c.login}): ${decision} — ${formatCurrency(c.currentSize, currency)} → ${formatCurrency(c.proposedSize, currency)} (${c.currentSplit}% → ${c.proposedSplit}% split).`,
      severity: decision === "declined" ? "warning" : "info",
      module: "challenges",
    });
    if (decision === "approved") {
      emitLifecycle({
        entity: { kind: "account", id: c.accountId },
        name: "scaling.milestone-reached",
        actor: "prop-admin",
        key: `scaling-approved:${c.accountId}:${c.proposedSize}`,
        payload: {
          accountId: c.accountId,
          login: c.login,
          traderId: c.traderId,
          traderName: c.traderName,
          previousSize: c.currentSize,
          newAccountSize: c.proposedSize,
          previousSplitPct: c.currentSplit,
          newProfitSplitPct: c.proposedSplit,
          approvedBy: actor,
        },
      });
    }
    toast({
      title:
        decision === "approved"
          ? "Scaling Upgrade Approved"
          : decision === "deferred"
            ? "Scaling Review Deferred"
            : "Scaling Request Declined",
      description: `${c.traderName} (${c.login}) ${
        decision === "approved"
          ? `upgraded to ${formatCurrency(c.proposedSize, currency)} @ ${c.proposedSplit}% split.`
          : `marked ${decision}.`
      }`,
      variant: decision === "declined" ? "destructive" : "default",
    });
  };

  const milestoneColumns: Column<ScalingMilestone>[] = [
    {
      key: "name",
      header: "Milestone",
      cell: (m) => (
        <div>
          <p className="font-medium text-foreground">{m.name}</p>
          <p className="text-[11px] text-muted-foreground">{m.description}</p>
        </div>
      ),
      sortValue: (m) => m.name,
    },
    {
      key: "target",
      header: "Profit Target",
      cell: (m) => <span className="font-mono text-xs">{m.profitTargetPct}%</span>,
      sortValue: (m) => m.profitTargetPct,
    },
    {
      key: "minDays",
      header: "Min Days",
      cell: (m) => <span className="text-xs">{String(m.minTradingDays ?? "—")}</span>,
    },
    {
      key: "split",
      header: "New Split",
      cell: (m) =>
        m.newProfitSplitPct ? (
          <Badge variant="secondary" className="text-xs">
            {m.newProfitSplitPct}%
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "size",
      header: "New Account Size",
      cell: (m) =>
        m.newAccountSize ? (
          <span className="font-mono text-xs font-medium">
            {formatCurrency(m.newAccountSize, currency)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (m) => (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => openEditMilestone(m)}
          >
            <Pencil className="mr-1 h-3 w-3" /> Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
            onClick={() => {
              removeMilestone(m.id, actor);
              toast({ title: "Milestone removed", description: `${m.name} deleted.` });
            }}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      ),
    },
  ];

  const progressColumns: Column<ScalingProgress>[] = [
    {
      key: "accountId",
      header: "Account / Trader",
      cell: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.accountId}</p>
          <p className="text-[11px] text-muted-foreground">{r.traderName ?? r.traderId ?? "—"}</p>
        </div>
      ),
      sortValue: (r) => r.accountId,
    },
    {
      key: "phase",
      header: "Phase",
      cell: (r) => (
        <Badge variant="outline" className={`text-[10px] capitalize ${PHASE_BADGE[r.currentPhase] ?? ""}`}>
          {r.currentPhase}
        </Badge>
      ),
    },
    {
      key: "milestone",
      header: "Milestone #",
      cell: (r) => <span className="text-xs font-medium">Tier {r.currentMilestoneIndex}</span>,
    },
    {
      key: "profitPct",
      header: "Profit %",
      cell: (r) => <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">+{r.currentProfitPct.toFixed(1)}%</span>,
      sortValue: (r) => r.currentProfitPct,
    },
    {
      key: "tradingDays",
      header: "Trading Days",
      cell: (r) => <span className="text-xs">{r.tradingDays}</span>,
    },
    {
      key: "size",
      header: "Current Allocation",
      cell: (r) => <span className="font-mono text-xs">{formatCurrency(r.currentAccountSize, currency)}</span>,
    },
    {
      key: "splitPct",
      header: "Split",
      cell: (r) => <span className="text-xs font-semibold">{r.currentProfitSplitPct}%</span>,
    },
  ];

  const eligibleCount = candidates.filter((c) => c.status === "eligible").length;

  return (
    <Page>
      <PageHeader
        title="Scaling Plan Automation"
        description="Configure capital & profit-split milestones, track per-account progress, and approve eligible funded trader scale-ups."
        icon={TrendingUp}
        actions={
          <Button size="sm" onClick={openNewMilestone}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> New Milestone
          </Button>
        }
      />
      <PageContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Tracked Accounts"
            value={Math.max(stats.totalAccounts, progressRows.length)}
            icon={TrendingUp}
          />
          <MetricCard
            label="Pending Scale-Ups"
            value={eligibleCount}
            icon={Clock}
            tone={eligibleCount > 0 ? "warning" : "positive"}
          />
          <MetricCard label="Milestones Reached" value={stats.milestonesReached} icon={CheckCircle2} tone="positive" />
          <MetricCard
            label="Avg Split %"
            value={`${(stats.averageSplitPct || 82.5).toFixed(1)}%`}
          />
        </div>

        <Tabs defaultValue="queue" className="space-y-4">
          <TabsList>
            <TabsTrigger value="queue">
              Scaling-Up Approval Queue ({eligibleCount})
            </TabsTrigger>
            <TabsTrigger value="milestones">
              Milestones ({milestones.length})
            </TabsTrigger>
            <TabsTrigger value="progress">
              Account Progress ({progressRows.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="queue">
            <section className="rounded-lg border bg-card p-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">Eligible Funded Traders — Scale-Up Review</h2>
                  <p className="text-xs text-muted-foreground">
                    Approving emits <code className="font-mono text-[11px]">scaling.milestone-reached</code> to the Trader Portal and upgrades capital + split.
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                {candidates.map((c) => (
                  <div
                    key={c.accountId}
                    className="flex flex-col gap-3 rounded-lg border bg-background p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{c.traderName}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {c.login}
                        </Badge>
                        <Badge
                          variant={
                            c.status === "approved"
                              ? "secondary"
                              : c.status === "declined"
                                ? "destructive"
                                : "outline"
                          }
                          className="text-[10px] capitalize"
                        >
                          {c.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Net Profit <strong className="text-emerald-600 dark:text-emerald-400">+{c.profitPct}%</strong> ·{" "}
                        {c.payoutsCompleted} paid cycles · Allocation{" "}
                        <strong className="text-foreground">
                          {formatCurrency(c.currentSize, currency)} → {formatCurrency(c.proposedSize, currency)} (+25%)
                        </strong>{" "}
                        · Split{" "}
                        <strong className="text-foreground">
                          {c.currentSplit}% → {c.proposedSplit}%
                        </strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        className="h-8 text-xs"
                        disabled={c.status === "approved"}
                        onClick={() => handleQueueDecision(c, "approved")}
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                        Approve (+25% &amp; {c.proposedSplit}%)
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        disabled={c.status !== "eligible"}
                        onClick={() => handleQueueDecision(c, "deferred")}
                      >
                        Defer
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs text-rose-600 hover:text-rose-700"
                        disabled={c.status !== "eligible"}
                        onClick={() => handleQueueDecision(c, "declined")}
                      >
                        <XCircle className="mr-1 h-3.5 w-3.5" /> Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </TabsContent>

          <TabsContent value="milestones">
            <section className="rounded-lg border bg-card p-4">
              <DataTable
                columns={milestoneColumns}
                data={milestones}
                rowKey={(m) => m.id}
                pageSize={8}
                searchableText={(m) => `${m.name} ${m.description}`}
                searchPlaceholder="Search milestones…"
              />
            </section>
          </TabsContent>

          <TabsContent value="progress">
            <section className="rounded-lg border bg-card p-4">
              <DataTable
                columns={progressColumns}
                data={progressRows}
                rowKey={(r) => r.accountId}
                pageSize={10}
                searchableText={(r) => `${r.accountId} ${r.traderName ?? ""} ${r.currentPhase}`}
                searchPlaceholder="Search accounts or traders…"
              />
            </section>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Create / Edit Milestone Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Scaling Milestone" : "New Scaling Milestone"}</DialogTitle>
            <DialogDescription>
              Define qualification thresholds and the automatic allocation / profit-split upgrade.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveMilestone} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Milestone Name</Label>
              <Input
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                placeholder="e.g. Tier 2 (+25% Capital & 85% Split)"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Description</Label>
              <Input
                value={mDesc}
                onChange={(e) => setMDesc(e.target.value)}
                placeholder="Reached after +10% cumulative net profit with zero breaches"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Profit Target (%)</Label>
                <Input
                  type="number"
                  min={1}
                  step="0.5"
                  value={mProfitPct}
                  onChange={(e) => setMProfitPct(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Min Trading Days</Label>
                <Input
                  type="number"
                  min={0}
                  value={mMinDays}
                  onChange={(e) => setMMinDays(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">New Account Size ($)</Label>
                <Input
                  type="number"
                  min={0}
                  step="5000"
                  value={mNewSize}
                  onChange={(e) => setMNewSize(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">New Profit Split (%)</Label>
                <Input
                  type="number"
                  min={50}
                  max={100}
                  value={mNewSplit}
                  onChange={(e) => setMNewSplit(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
              <span className="text-xs font-medium">Require Zero Rule Breaches</span>
              <Switch checked={mZeroBreach} onCheckedChange={setMZeroBreach} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!mName.trim()}>
                {editingId ? "Save Changes" : "Create Milestone"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
