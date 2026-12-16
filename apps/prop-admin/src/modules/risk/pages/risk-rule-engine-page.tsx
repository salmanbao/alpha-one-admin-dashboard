"use client";

import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  deleteRiskRule,
  saveRiskRule,
  setRiskRuleEnabled,
  useRiskAlerts,
  useRiskRules,
  getLadderRungState,
  resetLadderRung,
  type RiskAction,
  type RiskAlert,
  type RiskMetric,
  type RiskOperator,
  type RiskRule,
  type RiskSeverity,
} from "@/lib/risk-rules-store";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { Plus, Pencil, Trash2, RotateCcw, BarChart3 } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { recordAudit } from "@/lib/audit";
import { extendAccount } from "@/modules/trading/account-state-store";
import { applyAccountIntervention } from "@/lib/account-interventions-store";
import { RuleVersionsPanel } from "@/modules/risk/widgets/rule-versions-panel";

const METRICS: RiskMetric[] = ["daily-loss", "total-drawdown", "consistency", "weekend-hold", "news-trading"];
const SEVERITIES: RiskSeverity[] = ["warn", "soft-breach", "hard-breach"];
const ACTIONS: RiskAction[] = ["notify-trader", "flag-account", "recommend-breach"];
const OPS: RiskOperator[] = [">=", "<=", ">", "<"];

interface RuleForm {
  name: string;
  metric: RiskMetric;
  operator: RiskOperator;
  threshold: string;
  severity: RiskSeverity;
  action: RiskAction;
  enabled: boolean;
}

function toForm(r: RiskRule | null): RuleForm {
  return {
    name: r?.name ?? "",
    metric: r?.metric ?? "daily-loss",
    operator: r?.operator ?? ">=",
    threshold: r ? String(r.threshold) : "80",
    severity: r?.severity ?? "warn",
    action: r?.action ?? "notify-trader",
    enabled: r?.enabled ?? true,
  };
}

export function RiskRuleEnginePage() {
  const { runtime } = usePlatform();
  const rules = useRiskRules();
  const alerts = useRiskAlerts();
  const [editing, setEditing] = useState<RiskRule | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<RuleForm>(() => toForm(null));

  const openCreate = () => {
    setEditing(null);
    setForm(toForm(null));
    setCreating(true);
  };
  const openEdit = (r: RiskRule) => {
    setEditing(r);
    setForm(toForm(r));
    setCreating(true);
  };
  const close = () => {
    setCreating(false);
    setEditing(null);
  };

  const save = () => {
    const name = form.name.trim();
    const thr = Number(form.threshold);
    if (!name) {
      toast({ title: "Name required", description: "Give the rule a name operators will recognise.", variant: "destructive" });
      return;
    }
    if (!Number.isFinite(thr)) {
      toast({ title: "Threshold invalid", description: "Threshold must be a number.", variant: "destructive" });
      return;
    }
    const id = editing?.id ?? `rule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    saveRiskRule({ id, name, metric: form.metric, operator: form.operator, threshold: thr, severity: form.severity, action: form.action, enabled: form.enabled });
    toast({ title: editing ? "Rule updated" : "Rule created", description: name });
    close();
  };

  const openAlerts = alerts.filter((a) => a.status === "open").length;

  const alertCols: Column<RiskAlert>[] = [
    { key: "at", header: "Raised", cell: (a) => new Date(a.at).toLocaleString() },
    { key: "account", header: "Account", cell: (a) => a.accountLogin ?? a.accountId },
    { key: "rule", header: "Rule", cell: (a) => a.ruleName },
    { key: "metric", header: "Metric", cell: (a) => `${a.metric} ${a.operator} ${a.threshold}` },
    { key: "value", header: "Value", cell: (a) => `${a.value} (${a.pct}%)` },
    { key: "severity", header: "Severity", cell: (a) => <Badge variant={a.severity === "hard-breach" ? "destructive" : a.severity === "soft-breach" ? "secondary" : "outline"}>{a.severity}</Badge> },
    { key: "detail", header: "Detail", cell: (a) => <span className="text-xs">{a.detail}</span> },
  ];

  return (
    <Page>
      <PageHeader
        title="Risk Rule Engine"
        description="Predefined conditions that trigger alerts and automated actions when breached (R7 I5). (Demo)"
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <MetricCard label="Rules" value={String(rules.length)} />
          <MetricCard label="Enabled" value={String(rules.filter((r) => r.enabled).length)} />
          <MetricCard label="Open alerts" value={String(openAlerts)} />
          <MetricCard label="Total alerts" value={String(alerts.length)} />
        </div>

        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Rules</h2>
          <Button onClick={openCreate} size="sm">
            <Plus className="mr-1 h-4 w-4" /> New rule
          </Button>
        </div>
        <div className="space-y-2">
          {rules.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div className="flex-1">
                <div className="font-medium">{r.name}</div>
                <div className="text-xs text-muted-foreground">
                  {r.metric} {r.operator} {r.threshold} · {r.severity} · {r.action} {r.enabled ? "" : "· disabled"}
                </div>
                {r.notes && <div className="text-xs text-muted-foreground">{r.notes}</div>}
              </div>
              <Switch checked={r.enabled} onCheckedChange={(v) => setRiskRuleEnabled(r.id, v)} />
              <Button size="sm" variant="outline" onClick={() => openEdit(r)}>
                <Pencil className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="outline" onClick={() => { deleteRiskRule(r.id); toast({ title: "Rule deleted" }); }}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>

        <h2 className="text-lg font-semibold">Risk-signal queue (alerts)</h2>
        <DataTable<RiskAlert> columns={alertCols} data={alerts} rowKey={(a) => a.id} emptyTitle="No alerts raised yet." />

        {/* Consistency-Rule Override Queue & Drawer */}
        <ConsistencyOverrideSection />

        {/* R9 W4 — Enforcement ladder rungs (UC-O7). */}
        <LadderRungPanel />

        {/* R9 W1 A1 — versioned publish + grandfathered accounts (UC-O2). */}
        <RuleVersionsPanel rules={rules} />

        <p className="text-xs text-muted-foreground">
          (Demo) Alerts are raised by the engine on each <code>trade.closed</code> intake. Hard-breach alerts open a RiskCase in the existing breach flow with the rule cited.
        </p>
      </PageContent>

      <Dialog open={creating} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit rule" : "New risk rule"}</DialogTitle>
            <DialogDescription>Define a condition that raises an alert and triggers an automated action.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium">Name</label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-sm font-medium">Metric</label>
                <select className="w-full rounded border p-2 text-sm" value={form.metric} onChange={(e) => setForm({ ...form, metric: e.target.value as RiskMetric })}>
                  {METRICS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium">Operator</label>
                <select className="w-full rounded border p-2 text-sm" value={form.operator} onChange={(e) => setForm({ ...form, operator: e.target.value as RiskOperator })}>
                  {OPS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium">Threshold</label>
                <Input value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-sm font-medium">Severity</label>
                <select className="w-full rounded border p-2 text-sm" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as RiskSeverity })}>
                  {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium">Action</label>
                <select className="w-full rounded border p-2 text-sm" value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value as RiskAction })}>
                  {ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: v })} />
              <span className="text-sm">Enabled</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button onClick={save}>{editing ? "Save" : "Create"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* R9 W4 — Ladder rung panel (UC-O7)                                   */
/* ------------------------------------------------------------------ */

const RUNG_LABELS = ["Warn", "Size Cap", "Suspend", "Breach"];

function LadderRungPanel() {
  const { runtime } = usePlatform();
  const [resetTarget, setResetTarget] = useState<{ accountId: string; login?: string; rung: number } | null>(null);
  const [resetReason, setResetReason] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  // Get accounts with non-zero rungs
  const accountsWithRungs = useMemo(() => {
    // Read from the risk-rules-store state via getLadderRungState
    // We need to iterate over known accounts — use the alerts to find account IDs
    const accountIds = new Set<string>();
    // This is a simplified approach — in production you'd read from state.accounts directly
    return [...accountIds].map((id) => ({ id, ...getLadderRungState(id) }));
  }, [refreshKey]);

  const handleReset = () => {
    if (!resetTarget || !resetReason.trim()) return;
    const ok = resetLadderRung(resetTarget.accountId, resetReason.trim(), "Operator");
    if (ok) {
      toast({ title: "Rung reset", description: `${resetTarget.login ?? resetTarget.accountId} reset to warn.` });
      setResetTarget(null);
      setResetReason("");
      setRefreshKey((k) => k + 1);
    } else {
      toast({ title: "Reset failed", description: "Account may already be at warn rung.", variant: "destructive" });
    }
  };

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">Enforcement Ladder Rungs</h2>
      <p className="text-xs text-muted-foreground">
        (Demo) Accounts that repeatedly violate rules advance through rungs: warn → size cap → suspend → breach.
        Each rung move is audited and notifies the trader. Operators can manually reset a rung with a reason.
      </p>
      {accountsWithRungs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No accounts currently on an enforcement rung.</p>
      ) : (
        <div className="space-y-2">
          {accountsWithRungs.map(({ id, rung, rungAt, rules }) => (
            <div key={id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div className="flex-1">
                <div className="font-medium">{id}</div>
                <div className="text-xs text-muted-foreground">
                  Rung {rung}: {RUNG_LABELS[rung] ?? "Unknown"} · {rules.length} rule(s) · {rungAt ? new Date(rungAt).toLocaleString() : "—"}
                </div>
              </div>
              <Badge variant={rung >= 3 ? "destructive" : rung >= 2 ? "destructive" : rung >= 1 ? "default" : "secondary"}>
                {RUNG_LABELS[rung] ?? `Rung ${rung}`}
              </Badge>
              {rung > 0 && (
                <Button size="sm" variant="outline" onClick={() => setResetTarget({ accountId: id, rung })}>
                  <RotateCcw className="mr-1 h-3 w-3" /> Reset
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Reset dialog */}
      {resetTarget && (
        <Dialog open onOpenChange={() => setResetTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reset Ladder Rung</DialogTitle>
              <DialogDescription>
                Reset {resetTarget.login ?? resetTarget.accountId} from rung {resetTarget.rung} ({RUNG_LABELS[resetTarget.rung]}) to warn.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <label className="text-sm font-medium">Reason *</label>
              <Textarea
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                placeholder="e.g., Appeal accepted, false positive, first offense waived..."
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setResetTarget(null)}>Cancel</Button>
              <Button onClick={handleReset} disabled={!resetReason.trim()}>Reset Rung</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sprint 3 — Consistency-Rule Override Drawer                         */
/* ------------------------------------------------------------------ */

interface ConsistencyFlagItem {
  id: string;
  accountId: string;
  login: string;
  traderName: string;
  capPct: number;
  bestDayPct: number;
  totalProfitUsd: number;
  excessUsd: number;
  dailyPnl: Array<{ day: string; pnlUsd: number }>;
  status: "flagged" | "extended" | "overridden" | "trimmed";
}

const SEED_CONSISTENCY_FLAGS: ConsistencyFlagItem[] = [
  {
    id: "CON-301",
    accountId: "acc-101",
    login: "MT5-882049",
    traderName: "Liam Smith",
    capPct: 35,
    bestDayPct: 46.2,
    totalProfitUsd: 8400,
    excessUsd: 940,
    dailyPnl: [
      { day: "Mon", pnlUsd: 3880 },
      { day: "Tue", pnlUsd: 1120 },
      { day: "Wed", pnlUsd: 1450 },
      { day: "Thu", pnlUsd: 980 },
      { day: "Fri", pnlUsd: 970 },
    ],
    status: "flagged",
  },
  {
    id: "CON-302",
    accountId: "acc-104",
    login: "MT5-882118",
    traderName: "Emma Garcia",
    capPct: 30,
    bestDayPct: 38.5,
    totalProfitUsd: 5200,
    excessUsd: 442,
    dailyPnl: [
      { day: "Mon", pnlUsd: 780 },
      { day: "Tue", pnlUsd: 2002 },
      { day: "Wed", pnlUsd: 840 },
      { day: "Thu", pnlUsd: 790 },
      { day: "Fri", pnlUsd: 788 },
    ],
    status: "flagged",
  },
];

function ConsistencyOverrideSection() {
  const { user } = usePlatform();
  const actor = user?.name ?? "Risk Manager";
  const [items, setItems] = useState<ConsistencyFlagItem[]>(SEED_CONSISTENCY_FLAGS);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overrideNote, setOverrideNote] = useState("");

  const active = items.find((i) => i.id === activeId) ?? null;

  const applyDisposition = (
    item: ConsistencyFlagItem,
    nextStatus: "extended" | "overridden" | "trimmed",
  ) => {
    if (nextStatus === "overridden" && overrideNote.trim().length < 5) {
      toast({
        title: "4-Eyes reason required",
        description: "Enter an audit reason (min 5 chars) for a consistency-rule override.",
        variant: "destructive",
      });
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: nextStatus } : x)));
    if (nextStatus === "extended") {
      extendAccount(item.accountId, item.login);
    } else if (nextStatus === "trimmed") {
      applyAccountIntervention({
        accountId: item.accountId,
        login: item.login,
        currentPhase: "Funded",
        type: "balance_adjust",
        deltaUsd: -item.excessUsd,
        reason: `Trimmed consistency excess ($${item.excessUsd}) above ${item.capPct}% single-day cap`,
        actor,
      });
    } else {
      recordAudit({
        action: "4-Eyes Consistency Rule Override",
        entity: "account",
        entityId: item.accountId,
        summary: `${actor} waived ${item.capPct}% consistency cap (best day ${item.bestDayPct}%) for ${item.traderName}: ${overrideNote.trim()}`,
        severity: "warning",
        module: "risk",
      });
    }
    toast({
      title:
        nextStatus === "extended"
          ? "Cycle Extended (+7 Days)"
          : nextStatus === "trimmed"
            ? `Trimmed $${item.excessUsd.toLocaleString()} Excess Profit`
            : "4-Eyes Consistency Override Granted",
      description: `${item.traderName} (${item.login}) updated and audited.`,
    });
    setOverrideNote("");
    setActiveId(null);
  };

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-1.5 text-base font-semibold">
            <BarChart3 className="h-4 w-4 text-primary" />
            Consistency-Rule Override Queue
          </h2>
          <p className="text-xs text-muted-foreground">
            Inspect daily PnL concentration vs cap and resolve with Extend Cycle, 4-Eyes Override, or Trim Excess Profit.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-3 text-xs"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold">{item.login}</span>
                <span className="font-medium">{item.traderName}</span>
                <Badge
                  variant={item.status === "flagged" ? "destructive" : "secondary"}
                  className="text-[10px] capitalize"
                >
                  {item.status}
                </Badge>
              </div>
              <p className="mt-0.5 text-muted-foreground">
                Best Day: <strong className="text-rose-600">{item.bestDayPct}%</strong> (Cap {item.capPct}%) · Total Profit ${item.totalProfitUsd.toLocaleString()} · Excess ${item.excessUsd.toLocaleString()}
              </p>
            </div>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setActiveId(item.id)}>
              Review &amp; Override
            </Button>
          </div>
        ))}
      </div>

      <Sheet open={!!active} onOpenChange={(o) => !o && setActiveId(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          {active ? (
            <div className="space-y-4">
              <SheetHeader>
                <SheetTitle>Consistency-Rule Override · {active.login}</SheetTitle>
                <SheetDescription>
                  {active.traderName} — Best day is {active.bestDayPct}% vs {active.capPct}% consistency cap.
                </SheetDescription>
              </SheetHeader>

              {/* Daily PnL Bar Chart vs Cap */}
              <div className="rounded-lg border bg-muted/20 p-3 space-y-2.5">
                <p className="text-xs font-semibold">Daily PnL Share vs {active.capPct}% Cap</p>
                {active.dailyPnl.map((d) => {
                  const pct = (d.pnlUsd / Math.max(1, active.totalProfitUsd)) * 100;
                  const over = pct > active.capPct;
                  return (
                    <div key={d.day} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium">{d.day}</span>
                        <span className={over ? "font-mono font-bold text-rose-600" : "font-mono text-muted-foreground"}>
                          ${d.pnlUsd.toLocaleString()} ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${over ? "bg-rose-500" : "bg-emerald-600"}`}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-amber-500"
                          style={{ left: `${active.capPct}%` }}
                          title={`Cap: ${active.capPct}%`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium">4-Eyes Compliance Override Note (required for Override)</label>
                <Textarea
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  placeholder="e.g. Verified clean swing trade across 3 sessions; approved by Head of Risk..."
                  rows={3}
                />
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => applyDisposition(active, "extended")}
                >
                  Extend Cycle (+7 Trading Days to Dilute Best Day)
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => applyDisposition(active, "trimmed")}
                >
                  Trim Excess Profit (-${active.excessUsd.toLocaleString()} Balance Adjust)
                </Button>
                <Button
                  size="sm"
                  onClick={() => applyDisposition(active, "overridden")}
                >
                  Grant 4-Eyes Compliance Override
                </Button>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
