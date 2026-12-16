"use client";

/**
 * Trading Events Page — configure detection rules for news, copy trading,
 * inverse trading, and weekend trading events.
 *
 * Spec sections 12, 19, 20, 25, 27. Four tabs (one per event type). Each
 * tab shows a DataTable; row click reveals a config panel (name,
 * description, symbol, severity, action, active toggle, save).
 *
 * No blue/indigo accents — neutral, emerald, amber, rose tones only.
 */

import { useState } from "react";
import { z } from "zod";
import { usePlatform } from "@/lib/platform/platform-context";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { applyAccountIntervention } from "@/lib/account-interventions-store";
import { manualFailAccount } from "@/modules/trading/account-state-store";
import {
  getTradingEventRules,
  type TradingEventRule,
} from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, breachSeverityTone } from "@/components/platform/status";
import { EmptyState } from "@/components/platform/guards";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  Radio,
  Newspaper,
  Copy,
  Repeat,
  CalendarDays,
  Pencil,
  Save,
  X,
  ShieldAlert,
} from "lucide-react";

type RuleType = "news" | "copy" | "inverse" | "weekend";
type PageTab = RuleType | "violations";

interface NewsViolationRow {
  id: string;
  accountId: string;
  login: string;
  traderName: string;
  eventName: string;
  symbol: string;
  filledAt: string;
  offsetSeconds: number;
  profitUsd: number;
  status: "pending" | "forgiven" | "profit_deducted" | "hard_breach";
}

const SEED_NEWS_VIOLATIONS: NewsViolationRow[] = [
  {
    id: "NV-401",
    accountId: "acc-1",
    login: "MT5-882041",
    traderName: "Liam Smith",
    eventName: "US Non-Farm Payrolls (NFP)",
    symbol: "XAUUSD",
    filledAt: "2026-12-04 13:30:18 UTC",
    offsetSeconds: 18,
    profitUsd: 1840,
    status: "pending",
  },
  {
    id: "NV-402",
    accountId: "acc-2",
    login: "MT5-882095",
    traderName: "Olivia Garcia",
    eventName: "US Core CPI YoY",
    symbol: "EURUSD",
    filledAt: "2026-12-10 13:29:12 UTC",
    offsetSeconds: -48,
    profitUsd: 920,
    status: "pending",
  },
  {
    id: "NV-403",
    accountId: "acc-3",
    login: "MT5-882112",
    traderName: "Noah Chen",
    eventName: "FOMC Rate Decision",
    symbol: "NAS100",
    filledAt: "2026-12-11 19:01:05 UTC",
    offsetSeconds: 65,
    profitUsd: 2450,
    status: "pending",
  },
];

const ruleRecordSchema = z.record(z.string(), z.any());
const RULES_SLOT = "trading-event-rules";

interface TabDef {
  value: RuleType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}

const TABS: TabDef[] = [
  {
    value: "news",
    label: "News",
    icon: Newspaper,
    description: "Block or flag trades around high-impact economic releases.",
  },
  {
    value: "copy",
    label: "Copy Trading",
    icon: Copy,
    description: "Detect synchronized order patterns across multiple accounts.",
  },
  {
    value: "inverse",
    label: "Inverse Trading",
    icon: Repeat,
    description: "Detect hedging and inverse position patterns between accounts.",
  },
  {
    value: "weekend",
    label: "Weekend",
    icon: CalendarDays,
    description: "Block new positions on weekends for challenge accounts.",
  },
];

const SEVERITY_OPTIONS = ["warning", "critical"] as const;
const ACTION_OPTIONS = ["flag", "block", "notify"] as const;

/** Tone for an action badge. */
function actionTone(
  action: TradingEventRule["action"],
): "warning" | "danger" | "info" {
  switch (action) {
    case "flag":
      return "warning";
    case "block":
      return "danger";
    case "notify":
    default:
      return "info";
  }
}

export function TradingEventsPage() {
  const { runtime, user } = usePlatform();
  void runtime;
  const actor = user?.name ?? "Risk Officer";
  const [tab, setTab] = useState<PageTab>("news");
  const [selected, setSelected] = useState<
    { type: RuleType; id: string } | null
  >(null);
  const [working, setWorking] = useState<Record<string, TradingEventRule>>(() =>
    loadDemoState(RULES_SLOT, ruleRecordSchema, {}) as Record<string, TradingEventRule>,
  );
  const [violations, setViolations] = useState<NewsViolationRow[]>(SEED_NEWS_VIOLATIONS);

  const allRules = getTradingEventRules();
  const activeRule = selected
    ? working[selected.id] ??
      allRules.find((r) => r.id === selected.id) ??
      null
    : null;

  const persistWorking = (next: Record<string, TradingEventRule>) => {
    setWorking(next);
    saveDemoState(RULES_SLOT, next);
  };

  const onRowClick = (r: TradingEventRule) => {
    setSelected({ type: r.type, id: r.id });
    if (!working[r.id]) {
      persistWorking({ ...working, [r.id]: { ...r } });
    }
  };

  const updateField = (id: string, patch: Partial<TradingEventRule>) => {
    const base = working[id] ?? allRules.find((r) => r.id === id);
    if (!base) return;
    persistWorking({
      ...working,
      [id]: { ...base, ...patch },
    });
  };

  const onActiveToggle = (r: TradingEventRule, checked: boolean) => {
    updateField(r.id, { active: checked });
    recordAudit({
      action: checked ? "Enabled trading event rule" : "Disabled trading event rule",
      entity: "trading-event-rule",
      entityId: r.id,
      summary: `“${r.name}” set ${checked ? "active" : "inactive"}.`,
      module: "risk",
    });
    toast({
      title: checked ? "Rule enabled" : "Rule disabled",
      description: `“${r.name}” is now ${checked ? "active" : "inactive"} (persisted).`,
    });
  };

  const onSave = (r: TradingEventRule) => {
    persistWorking({ ...working, [r.id]: r });
    recordAudit({
      action: "Saved trading event rule",
      entity: "trading-event-rule",
      entityId: r.id,
      summary: `Updated “${r.name}” (${r.severity} / ${r.action}).`,
      module: "risk",
    });
    toast({
      title: "Rule updated",
      description: `“${r.name}” configuration persisted to storage.`,
    });
  };

  const handleViolationDisposition = (
    v: NewsViolationRow,
    disposition: "forgiven" | "profit_deducted" | "hard_breach",
  ) => {
    setViolations((prev) =>
      prev.map((row) => (row.id === v.id ? { ...row, status: disposition } : row)),
    );
    if (disposition === "profit_deducted") {
      applyAccountIntervention({
        accountId: v.accountId,
        login: v.login,
        currentPhase: "Funded",
        type: "balance_adjust",
        deltaUsd: -v.profitUsd,
        reason: `News-trading profit deduction (${v.eventName}, ${v.symbol} filled ${v.offsetSeconds}s from release)`,
        actor,
      });
    } else if (disposition === "hard_breach") {
      manualFailAccount(
        v.accountId,
        v.login,
        `Confirmed hard news-trading breach during ${v.eventName} (${v.symbol})`,
      );
    } else {
      recordAudit({
        action: "Forgave news-trading violation",
        entity: "news-violation",
        entityId: v.id,
        summary: `${actor} forgave ${v.traderName} (${v.login}) for ${v.eventName}.`,
        module: "risk",
      });
    }
    toast({
      title:
        disposition === "forgiven"
          ? "Violation Forgiven"
          : disposition === "profit_deducted"
            ? `Deducted $${v.profitUsd.toLocaleString()} Restricted Profit`
            : "Hard Breach Confirmed",
      description: `${v.traderName} (${v.login}) — ${v.eventName}.`,
      variant: disposition === "hard_breach" ? "destructive" : "default",
    });
  };

  const columns: Column<TradingEventRule>[] = [
    {
      key: "name",
      header: "Name",
      cell: (r) => (
        <span className="font-medium text-foreground">{r.name}</span>
      ),
      sortValue: (r) => r.name,
    },
    {
      key: "description",
      header: "Description",
      cell: (r) => (
        <span className="text-xs text-muted-foreground" title={r.description}>
          {r.description.length > 64
            ? `${r.description.slice(0, 64)}…`
            : r.description}
        </span>
      ),
      sortValue: (r) => r.description,
    },
    {
      key: "symbol",
      header: "Symbol",
      cell: (r) => (
        <span className="font-mono text-xs">{r.symbol}</span>
      ),
      sortValue: (r) => r.symbol,
    },
    {
      key: "severity",
      header: "Severity",
      cell: (r) => (
        <StatusBadge tone={breachSeverityTone(r.severity)}>
          {r.severity}
        </StatusBadge>
      ),
      sortValue: (r) => r.severity,
    },
    {
      key: "action",
      header: "Action",
      cell: (r) => (
        <StatusBadge tone={actionTone(r.action)}>{r.action}</StatusBadge>
      ),
      sortValue: (r) => r.action,
    },
    {
      key: "active",
      header: "Active",
      cell: (r) => (
        <Switch
          checked={r.active}
          onCheckedChange={(checked) => onActiveToggle(r, checked)}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Toggle active state for ${r.name}`}
        />
      ),
      width: "80px",
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2"
            onClick={(e) => {
              e.stopPropagation();
              onRowClick(r);
            }}
          >
            <Pencil className="h-3.5 w-3.5" />
            <span className="sr-only">Edit</span>
          </Button>
        </div>
      ),
      width: "80px",
    },
  ];

  const visibleActiveRule = activeRule && activeRule.type === tab ? activeRule : null;
  const pendingViolations = violations.filter((v) => v.status === "pending").length;

  return (
    <Page>
      <PageHeader
        title="Trading Event Rules & News Violation Queue"
        description="Configure persistent detection rules for news, copy, inverse, and weekend events, and adjudicate news-window violations."
        icon={Radio}
      />
      <PageContent>
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as PageTab)}
          className="w-full"
        >
          <TabsList className="flex flex-wrap justify-start">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="gap-1">
                <t.icon className="h-3.5 w-3.5" />
                {t.label}
              </TabsTrigger>
            ))}
            <TabsTrigger value="violations" className="gap-1">
              <ShieldAlert className="h-3.5 w-3.5" />
              News-Trading Violation Queue ({pendingViolations})
            </TabsTrigger>
          </TabsList>

          {TABS.map((t) => (
            <TabsContent key={t.value} value={t.value}>
              <RuleTabContent
                description={t.description}
                rules={getTradingEventRules(t.value).map((r) => working[r.id] ?? r)}
                columns={columns}
                onRowClick={onRowClick}
                activeRule={t.value === tab ? visibleActiveRule : null}
                onChange={updateField}
                onSave={onSave}
                onClose={() => setSelected(null)}
              />
            </TabsContent>
          ))}

          <TabsContent value="violations">
            <div className="space-y-3 rounded-lg border bg-card p-4">
              <div>
                <h2 className="text-sm font-semibold">News-Trading Violation Review Queue</h2>
                <p className="text-xs text-muted-foreground">
                  Adjudicate fills executed inside ±2 minute restricted macro release windows: forgive, deduct restricted profit, or confirm a hard breach.
                </p>
              </div>
              <div className="space-y-2.5">
                {violations.map((v) => (
                  <div
                    key={v.id}
                    className="flex flex-col gap-3 rounded-lg border bg-background p-3.5 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold">{v.id}</span>
                        <span className="text-sm font-semibold">{v.traderName}</span>
                        <span className="font-mono text-xs text-muted-foreground">{v.login}</span>
                        <StatusBadge
                          tone={
                            v.status === "forgiven"
                              ? "success"
                              : v.status === "hard_breach"
                                ? "danger"
                                : v.status === "profit_deducted"
                                  ? "info"
                                  : "warning"
                          }
                          className="capitalize"
                        >
                          {v.status.replace("_", " ")}
                        </StatusBadge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        <strong className="text-foreground">{v.eventName}</strong> · {v.symbol} filled at{" "}
                        <span className="font-mono">{v.filledAt}</span> ({v.offsetSeconds > 0 ? `+${v.offsetSeconds}s` : `${v.offsetSeconds}s`} from release) · Window Profit:{" "}
                        <strong className="text-emerald-600 dark:text-emerald-400">
                          +${v.profitUsd.toLocaleString()}
                        </strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        disabled={v.status !== "pending"}
                        onClick={() => handleViolationDisposition(v, "forgiven")}
                      >
                        Forgive
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-7 text-xs"
                        disabled={v.status !== "pending"}
                        onClick={() => handleViolationDisposition(v, "profit_deducted")}
                      >
                        Deduct ${v.profitUsd.toLocaleString()} Profit
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-7 text-xs"
                        disabled={v.status !== "pending"}
                        onClick={() => handleViolationDisposition(v, "hard_breach")}
                      >
                        Confirm Hard Breach
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </PageContent>
    </Page>
  );
}

function RuleTabContent({
  description,
  rules,
  columns,
  onRowClick,
  activeRule,
  onChange,
  onSave,
  onClose,
}: {
  description: string;
  rules: TradingEventRule[];
  columns: Column<TradingEventRule>[];
  onRowClick: (r: TradingEventRule) => void;
  activeRule: TradingEventRule | null;
  onChange: (id: string, patch: Partial<TradingEventRule>) => void;
  onSave: (r: TradingEventRule) => void;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
        {description}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        {/* Master: table */}
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-medium">
              Detection Rules{" "}
              <span className="ml-1 text-xs text-muted-foreground">
                ({rules.length})
              </span>
            </p>
          </div>
          <DataTable
            columns={columns}
            data={rules}
            rowKey={(r) => r.id}
            onRowClick={onRowClick}
            searchableText={(r) => `${r.name} ${r.description} ${r.symbol}`}
            searchPlaceholder="Search rules…"
            emptyTitle="No rules in this category"
            emptyDescription="Add a rule to start detecting this event type."
            pageSize={8}
          />
        </div>

        {/* Detail: editor */}
        <div className="rounded-lg border bg-card p-4">
          {activeRule ? (
            <RuleEditor
              rule={activeRule}
              onChange={(patch) => onChange(activeRule.id, patch)}
              onSave={() => onSave(activeRule)}
              onClose={onClose}
            />
          ) : (
            <EmptyState
              icon={ShieldAlert}
              title="No rule selected"
              description="Select a rule from the list to configure its symbol, severity, action, and active state."
              hint="Severity warning = flag; critical = block or escalate."
            />
          )}
        </div>
      </div>
    </div>
  );
}

function RuleEditor({
  rule,
  onChange,
  onSave,
  onClose,
}: {
  rule: TradingEventRule;
  onChange: (patch: Partial<TradingEventRule>) => void;
  onSave: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{rule.name}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Type: <span className="font-mono">{rule.type}</span> · ID:{" "}
            <span className="font-mono">{rule.id}</span>
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 w-7 p-0"
          onClick={onClose}
          aria-label="Close editor"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={breachSeverityTone(rule.severity)}>
          {rule.severity}
        </StatusBadge>
        <StatusBadge tone={actionTone(rule.action)}>{rule.action}</StatusBadge>
        <StatusBadge tone={rule.active ? "success" : "muted"}>
          {rule.active ? "active" : "inactive"}
        </StatusBadge>
      </div>

      <Separator />

      <div className="space-y-1.5">
        <Label htmlFor="rule-name">Name</Label>
        <Input
          id="rule-name"
          value={rule.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="rule-desc">Description</Label>
        <Textarea
          id="rule-desc"
          rows={3}
          value={rule.description}
          onChange={(e) => onChange({ description: e.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="rule-symbol">Symbol</Label>
        <Input
          id="rule-symbol"
          value={rule.symbol}
          onChange={(e) => onChange({ symbol: e.target.value })}
          placeholder="e.g. All, EURUSD, XAUUSD"
          className="font-mono"
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Severity</Label>
          <Select
            value={rule.severity}
            onValueChange={(v) =>
              onChange({ severity: v as TradingEventRule["severity"] })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select severity…" />
            </SelectTrigger>
            <SelectContent>
              {SEVERITY_OPTIONS.map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Action</Label>
          <Select
            value={rule.action}
            onValueChange={(v) =>
              onChange({ action: v as TradingEventRule["action"] })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select action…" />
            </SelectTrigger>
            <SelectContent>
              {ACTION_OPTIONS.map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
        <div className="flex items-center gap-2">
          <Label
            htmlFor="rule-active"
            className="cursor-pointer text-sm font-medium"
          >
            Active
          </Label>
          <span className="text-xs text-muted-foreground">
            Apply this rule to incoming trades.
          </span>
        </div>
        <Switch
          id="rule-active"
          checked={rule.active}
          onCheckedChange={(checked) => onChange({ active: checked })}
        />
      </div>

      <Separator />

      <div className="flex items-center justify-end gap-2">
        <Button size="sm" onClick={onSave}>
          <Save className="h-3.5 w-3.5" />
          Save Rule
        </Button>
      </div>
    </div>
  );
}
