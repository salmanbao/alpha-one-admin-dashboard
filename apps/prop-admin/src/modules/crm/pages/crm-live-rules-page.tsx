"use client";

/**
 * Live Rule Changes — per-account CRM rule override surface.
 *
 * Gives CRM & risk operators direct per-account control over:
 *   - Numeric thresholds: Daily loss %, Max drawdown %, Profit target %,
 *     Minimum trading days, Consistency cap %
 *   - Trading permissions: News trading, Weekend holding, EA / Bots allowed
 *
 * Enforces `dailyLoss <= maxDd`, scopes all overrides & change logs by
 * `tenantId`, requires a Reason / Ticket ID before committing any apply or
 * revert, logs both apply and revert entries in the Change Log, and writes
 * every change to the central audit trail via `recordAudit()`.
 */

import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";
import { makeTermResolver } from "@/lib/platform/terminology";
import {
  getTenantAccounts,
  challengePhaseConfigs,
  type TradingAccount,
} from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  SlidersHorizontal,
  ShieldCheck,
  History,
  Save,
  RotateCcw,
  Undo2,
  AlertTriangle,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & helpers                                                     */
/* ------------------------------------------------------------------ */

interface RuleValues {
  dailyLoss: string;
  maxDd: string;
  profitTarget: string;
  minDays: string;
  consistencyPct: string;
  newsTrading: boolean;
  weekendHolding: boolean;
  eaAllowed: boolean;
}

interface LogEntry {
  at: string;
  actor: string;
  account: string;
  action: "apply" | "revert";
  reason: string;
  changes: string[];
}

interface TenantRuleStore {
  applied: Record<string, RuleValues>;
  log: LogEntry[];
}

interface PersistedRulesPayload {
  byTenant?: Record<string, TenantRuleStore>;
  // Legacy unscoped fields migrated into the active tenant on read
  applied?: Record<string, Partial<RuleValues>>;
  log?: Array<Partial<LogEntry>>;
}

type NumericRuleKey = "dailyLoss" | "maxDd" | "profitTarget" | "minDays" | "consistencyPct";
type PolicyRuleKey = "newsTrading" | "weekendHolding" | "eaAllowed";

const FIELD_LABELS: Record<keyof RuleValues, string> = {
  dailyLoss: "Daily loss",
  maxDd: "Max drawdown",
  profitTarget: "Profit target",
  minDays: "Min trading days",
  consistencyPct: "Consistency cap",
  newsTrading: "News trading",
  weekendHolding: "Weekend holding",
  eaAllowed: "EA / Bots",
};

const FIELD_UNITS: Record<NumericRuleKey, string> = {
  dailyLoss: "%",
  maxDd: "%",
  profitTarget: "%",
  minDays: "d",
  consistencyPct: "%",
};

const POLICY_CHIPS: ReadonlyArray<{ key: PolicyRuleKey; short: string; title: string }> = [
  { key: "newsTrading", short: "News", title: "Toggle high-impact news trading permission" },
  { key: "weekendHolding", short: "Wknd", title: "Toggle weekend position holding permission" },
  { key: "eaAllowed", short: "EA", title: "Toggle Expert Advisors / automated bots permission" },
];

/** Baseline rules for an account — its linked phase config, or tenant standard. */
function baselineFor(account: TradingAccount): RuleValues {
  const pc = account.phaseConfigId
    ? challengePhaseConfigs.find((c) => c.id === account.phaseConfigId)
    : undefined;
  return {
    dailyLoss: String(pc?.dailyDrawdownPct ?? 5),
    maxDd: String(pc?.maxDrawdownPct ?? 10),
    profitTarget: String(pc?.profitTargetPct ?? 8),
    minDays: String(pc?.minTradingDays ?? 3),
    consistencyPct: "30",
    newsTrading: false,
    weekendHolding: false,
    eaAllowed: true,
  };
}

function hydrateRuleValues(raw: Partial<RuleValues> | undefined, base: RuleValues): RuleValues {
  if (!raw) return base;
  return {
    dailyLoss: raw.dailyLoss ?? base.dailyLoss,
    maxDd: raw.maxDd ?? base.maxDd,
    profitTarget: raw.profitTarget ?? base.profitTarget,
    minDays: raw.minDays ?? base.minDays,
    consistencyPct: raw.consistencyPct ?? base.consistencyPct,
    newsTrading: typeof raw.newsTrading === "boolean" ? raw.newsTrading : base.newsTrading,
    weekendHolding:
      typeof raw.weekendHolding === "boolean" ? raw.weekendHolding : base.weekendHolding,
    eaAllowed: typeof raw.eaAllowed === "boolean" ? raw.eaAllowed : base.eaAllowed,
  };
}

/** Per-field bounds + cross-field invariant (`dailyLoss <= maxDd`). */
function validate(next: RuleValues): string | null {
  const daily = Number(next.dailyLoss);
  const dd = Number(next.maxDd);
  const target = Number(next.profitTarget);
  const days = Number(next.minDays);
  const consistency = Number(next.consistencyPct);
  if (!Number.isFinite(daily) || daily < 0.1 || daily > 20) {
    return "Daily loss must be between 0.1% and 20%.";
  }
  if (!Number.isFinite(dd) || dd < 1 || dd > 50) {
    return "Max drawdown must be between 1% and 50%.";
  }
  if (daily > dd) {
    return `Daily loss (${daily}%) cannot exceed Max drawdown (${dd}%).`;
  }
  if (!Number.isFinite(target) || target < 0 || target > 100) {
    return "Profit target must be between 0% and 100%.";
  }
  if (!Number.isFinite(days) || days < 0 || days > 60 || !Number.isInteger(days)) {
    return "Minimum trading days must be a whole number from 0 to 60.";
  }
  if (!Number.isFinite(consistency) || consistency < 0 || consistency > 100) {
    return "Consistency cap must be between 0% (off) and 100%.";
  }
  return null;
}

function formatRuleValue(key: keyof RuleValues, val: string | boolean): string {
  if (typeof val === "boolean") return val ? "Allowed" : "Restricted";
  if (key === "consistencyPct" && Number(val) === 0) return "Off";
  return `${val}${FIELD_UNITS[key as NumericRuleKey]}`;
}

function diffRules(before: RuleValues, after: RuleValues): string[] {
  const keys = Object.keys(before) as (keyof RuleValues)[];
  return keys
    .filter((k) => after[k] !== before[k])
    .map(
      (k) =>
        `${FIELD_LABELS[k]} ${formatRuleValue(k, before[k])} → ${formatRuleValue(k, after[k])}`,
    );
}

function stamp(offsetDays = 0): string {
  const d = new Date(Date.now() - offsetDays * 86_400_000);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function seedLogForTenant(accounts: TradingAccount[]): LogEntry[] {
  const [a, b] = accounts;
  const seed: LogEntry[] = [];
  if (a) {
    seed.push({
      at: stamp(1),
      actor: "Dana Whitfield",
      account: `${a.login} · ${a.traderName}`,
      action: "apply",
      reason: "RISK-1042 · Post-funding review tightened daily cap",
      changes: ["Daily loss 6% → 5%"],
    });
  }
  if (b) {
    seed.push({
      at: stamp(2),
      actor: "Marcus Reed",
      account: `${b.login} · ${b.traderName}`,
      action: "apply",
      reason: "ZD-8819 · Standardized phase drawdown & min days",
      changes: ["Min trading days 2d → 3d", "Max drawdown 12% → 10%"],
    });
  }
  return seed;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

const CRM_RULES_SLOT = "crm-live-rules";
const crmRulesSchema = z
  .object({
    byTenant: z.record(z.string(), z.any()).optional(),
    applied: z.record(z.string(), z.any()).optional(),
    log: z.array(z.any()).optional(),
  }) as unknown as z.ZodType<PersistedRulesPayload>;

export function CrmLiveRulesPage() {
  const { tenant, user } = usePlatform();
  const makeTerm = makeTermResolver(tenant);
  const accounts = useMemo(() => getTenantAccounts(tenant.id), [tenant.id]);

  // Tenant-scoped persisted store map (`byTenant[tenantId]`)
  const [byTenant, setByTenant] = useState<Record<string, TenantRuleStore>>(() => {
    const raw = loadDemoState(CRM_RULES_SLOT, crmRulesSchema, { byTenant: {} });
    const map: Record<string, TenantRuleStore> = {};
    if (raw.byTenant && typeof raw.byTenant === "object") {
      for (const [tid, entry] of Object.entries(raw.byTenant)) {
        const appliedMap: Record<string, RuleValues> = {};
        if (entry?.applied) {
          const tenantAccs = getTenantAccounts(tid);
          for (const [accId, vals] of Object.entries(entry.applied)) {
            const acc = tenantAccs.find((x) => x.id === accId);
            const fallbackBase = acc
              ? baselineFor(acc)
              : {
                  dailyLoss: "5",
                  maxDd: "10",
                  profitTarget: "8",
                  minDays: "3",
                  consistencyPct: "30",
                  newsTrading: false,
                  weekendHolding: false,
                  eaAllowed: true,
                };
            appliedMap[accId] = hydrateRuleValues(vals, fallbackBase);
          }
        }
        const normalizedLog: LogEntry[] = Array.isArray(entry?.log)
          ? entry.log.map((l) => ({
              at: l.at ?? stamp(),
              actor: l.actor ?? "Operator",
              account: l.account ?? "Account",
              action: l.action === "revert" ? "revert" : "apply",
              reason: l.reason ?? "Recorded override",
              changes: Array.isArray(l.changes) ? l.changes : [],
            }))
          : [];
        map[tid] = { applied: appliedMap, log: normalizedLog };
      }
    }
    return map;
  });

  // Unsaved edits keyed by `${tenantId}:${accountId}` so switching tenants never leaks drafts
  const [draftsByKey, setDraftsByKey] = useState<Record<string, RuleValues>>({});

  // Pending Apply / Revert confirmation dialog (requires Reason / Ticket ID)
  const [pendingCommit, setPendingCommit] = useState<{
    mode: "apply" | "revert";
    account: TradingAccount;
    changes: string[];
    nextValues?: RuleValues;
  } | null>(null);
  const [commitReason, setCommitReason] = useState("");

  useEffect(() => {
    saveDemoState(CRM_RULES_SLOT, { byTenant });
  }, [byTenant]);

  const tenantState = useMemo<TenantRuleStore>(() => {
    const existing = byTenant[tenant.id];
    if (existing) return existing;
    return { applied: {}, log: seedLogForTenant(accounts) };
  }, [byTenant, tenant.id, accounts]);

  const applied = tenantState.applied;
  const log = tenantState.log;
  const draftKey = (accId: string) => `${tenant.id}:${accId}`;

  const effective = (acc: TradingAccount): RuleValues =>
    draftsByKey[draftKey(acc.id)] ?? applied[acc.id] ?? baselineFor(acc);

  const isDirty = (acc: TradingAccount): boolean => {
    const draft = draftsByKey[draftKey(acc.id)];
    if (!draft) return false;
    const base = applied[acc.id] ?? baselineFor(acc);
    return diffRules(base, draft).length > 0;
  };

  const editField = <K extends keyof RuleValues>(
    acc: TradingAccount,
    key: K,
    value: RuleValues[K],
  ) => {
    const k = draftKey(acc.id);
    setDraftsByKey((prev) => ({
      ...prev,
      [k]: { ...(prev[k] ?? applied[acc.id] ?? baselineFor(acc)), [key]: value },
    }));
  };

  const discard = (acc: TradingAccount) => {
    const k = draftKey(acc.id);
    setDraftsByKey((prev) => {
      const next = { ...prev };
      delete next[k];
      return next;
    });
  };

  const requestApply = (acc: TradingAccount) => {
    const draft = draftsByKey[draftKey(acc.id)];
    if (!draft) return;
    const problem = validate(draft);
    if (problem) {
      toast({ variant: "destructive", title: "Invalid rule values", description: problem });
      return;
    }
    const base = applied[acc.id] ?? baselineFor(acc);
    const changes = diffRules(base, draft);
    if (changes.length === 0) {
      discard(acc);
      return;
    }
    setCommitReason("");
    setPendingCommit({ mode: "apply", account: acc, changes, nextValues: draft });
  };

  const requestRevert = (acc: TradingAccount) => {
    const currentOverride = applied[acc.id];
    if (!currentOverride) return;
    const base = baselineFor(acc);
    const changes = diffRules(currentOverride, base);
    setCommitReason("");
    setPendingCommit({
      mode: "revert",
      account: acc,
      changes: changes.length > 0 ? changes : ["Restored baseline phase-config rules"],
    });
  };

  const confirmCommit = () => {
    if (!pendingCommit) return;
    const cleanReason = commitReason.trim();
    if (cleanReason.length < 3) {
      toast({
        variant: "destructive",
        title: "Reason / Ticket ID required",
        description: "Enter a ticket ID or risk justification (min 3 characters) before committing.",
      });
      return;
    }

    const { mode, account, changes, nextValues } = pendingCommit;
    const actorName = user?.name ?? "Operator";
    const entry: LogEntry = {
      at: stamp(),
      actor: actorName,
      account: `${account.login} · ${account.traderName}`,
      action: mode,
      reason: cleanReason,
      changes,
    };

    if (mode === "apply" && nextValues) {
      setByTenant((prev) => {
        const cur = prev[tenant.id] ?? { applied: {}, log: seedLogForTenant(accounts) };
        return {
          ...prev,
          [tenant.id]: {
            applied: { ...cur.applied, [account.id]: nextValues },
            log: [entry, ...cur.log],
          },
        };
      });
      discard(account);
      recordAudit({
        action: "crm.live-rules.apply",
        entity: "trading-account",
        entityId: account.id,
        summary: `Applied live rule override on ${account.login} (${account.traderName}): ${changes.join(" · ")}`,
        reason: cleanReason,
        module: "crm",
        severity: "warning",
        actor: actorName,
        tenantId: tenant.id,
        metadata: { accountLogin: account.login, changes, reason: cleanReason },
      });
      toast({
        title: "Live rule override applied",
        description: `${account.traderName} (${cleanReason}): ${changes.join(" · ")}`,
      });
    } else if (mode === "revert") {
      discard(account);
      setByTenant((prev) => {
        const cur = prev[tenant.id] ?? { applied: {}, log: seedLogForTenant(accounts) };
        const nextApplied = { ...cur.applied };
        delete nextApplied[account.id];
        return {
          ...prev,
          [tenant.id]: {
            applied: nextApplied,
            log: [entry, ...cur.log],
          },
        };
      });
      recordAudit({
        action: "crm.live-rules.revert",
        entity: "trading-account",
        entityId: account.id,
        summary: `Reverted live rule override on ${account.login} (${account.traderName}) to baseline`,
        reason: cleanReason,
        module: "crm",
        severity: "info",
        actor: actorName,
        tenantId: tenant.id,
        metadata: { accountLogin: account.login, changes, reason: cleanReason },
      });
      toast({
        title: "Reverted to baseline",
        description: `${account.traderName} restored to ${
          account.phaseConfigId ? "phase-config" : "tenant standard"
        } rules (${cleanReason}).`,
      });
    }

    setPendingCommit(null);
    setCommitReason("");
  };

  const tenantAccountIds = useMemo(() => new Set(accounts.map((a) => a.id)), [accounts]);
  const overrideCount = Object.keys(applied).filter((id) => tenantAccountIds.has(id)).length;
  const dirtyCount = accounts.filter(isDirty).length;

  const columns: Column<TradingAccount>[] = [
    {
      key: "account",
      header: "Account",
      cell: (a) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{a.traderName}</p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {a.login} · {a.platform} · {a.phase.replace("-", " ")}
          </p>
        </div>
      ),
      sortValue: (a) => a.traderName,
    },
    ...(["dailyLoss", "maxDd", "profitTarget", "minDays", "consistencyPct"] as const).map(
      (key): Column<TradingAccount> => ({
        key,
        header:
          key === "maxDd"
            ? "Max DD"
            : key === "minDays"
              ? "Min days"
              : key === "consistencyPct"
                ? "Consistency"
                : FIELD_LABELS[key],
        numeric: true,
        width: key === "minDays" ? "90px" : "98px",
        cell: (a) => {
          const vals = effective(a);
          const violatesDd =
            (key === "dailyLoss" || key === "maxDd") &&
            Number(vals.dailyLoss) > Number(vals.maxDd);
          return (
            <div className="flex items-center justify-end gap-1">
              <Input
                type="number"
                inputMode="decimal"
                step={key === "minDays" || key === "consistencyPct" ? 1 : 0.5}
                min={0}
                value={vals[key]}
                onChange={(e) => editField(a, key, e.target.value)}
                aria-label={`${FIELD_LABELS[key]} for ${a.traderName}`}
                aria-invalid={violatesDd || undefined}
                className={`h-8 w-16 px-2 text-right text-sm tabular-nums ${
                  violatesDd ? "border-destructive focus-visible:ring-destructive" : ""
                }`}
              />
              <span className="w-3 text-xs text-muted-foreground">{FIELD_UNITS[key]}</span>
            </div>
          );
        },
        sortValue: (a) => Number(effective(a)[key]) || 0,
      }),
    ),
    {
      key: "policies",
      header: "Permissions (News / Wknd / EA)",
      width: "196px",
      cell: (a) => {
        const vals = effective(a);
        return (
          <div className="flex items-center gap-1">
            {POLICY_CHIPS.map((chip) => {
              const enabled = vals[chip.key];
              return (
                <button
                  key={chip.key}
                  type="button"
                  title={`${chip.title} (${enabled ? "Allowed" : "Restricted"})`}
                  aria-pressed={enabled}
                  onClick={() => editField(a, chip.key, !enabled)}
                  className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                    enabled
                      ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {chip.short}: {enabled ? "On" : "Off"}
                </button>
              );
            })}
          </div>
        );
      },
    },
    {
      key: "state",
      header: "State",
      cell: (a) => {
        const vals = effective(a);
        const invalid = isDirty(a) ? validate(vals) : null;
        if (invalid) {
          return (
            <Badge
              variant="outline"
              title={invalid}
              className="border-destructive/60 bg-destructive/10 text-destructive"
            >
              <AlertTriangle className="mr-1 h-3 w-3" /> Invalid
            </Badge>
          );
        }
        return isDirty(a) ? (
          <Badge
            variant="outline"
            className="border-amber-500/60 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
          >
            <AlertTriangle className="mr-1 h-3 w-3" /> Unsaved
          </Badge>
        ) : applied[a.id] ? (
          <StatusBadge tone="info">Override</StatusBadge>
        ) : (
          <StatusBadge tone="muted">Baseline</StatusBadge>
        );
      },
      width: "110px",
    },
    {
      key: "actions",
      header: "",
      width: "152px",
      cell: (a) => (
        <div className="flex items-center justify-end gap-1.5">
          {applied[a.id] && !isDirty(a) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs"
              onClick={() => requestRevert(a)}
              title="Revert this account to its baseline rules"
            >
              <Undo2 className="mr-1 h-3.5 w-3.5" /> Revert
            </Button>
          )}
          {isDirty(a) && (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs"
                onClick={() => discard(a)}
                aria-label={`Discard unsaved rule edits for ${a.traderName}`}
              >
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Discard
              </Button>
              <Button
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() => requestApply(a)}
              >
                <Save className="mr-1 h-3.5 w-3.5" /> Apply
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Live Rule Changes"
        description={`Tenant-scoped per-${makeTerm("account").toLowerCase()} rule overrides (${tenant.name}) — drawdown bounds, consistency cap, and News/Weekend/EA permissions with mandatory reason & audit trail.`}
        icon={SlidersHorizontal}
      />
      <PageContent>
        {/* KPI row */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Accounts Monitored"
            value={String(accounts.length)}
            icon={SlidersHorizontal}
            deltaLabel={tenant.name}
          />
          <MetricCard
            label="Active Overrides"
            value={String(overrideCount)}
            icon={ShieldCheck}
            tone={overrideCount > 0 ? "positive" : undefined}
            deltaLabel={`${accounts.length > 0 ? Math.round((overrideCount / accounts.length) * 100) : 0}% of tenant`}
          />
          <MetricCard
            label="Unsaved Edits"
            value={String(dirtyCount)}
            icon={AlertTriangle}
            tone={dirtyCount > 0 ? "negative" : undefined}
            deltaLabel={dirtyCount > 0 ? "requires reason to apply" : "all synced"}
          />
          <MetricCard
            label="Changes Logged"
            value={String(log.length)}
            icon={History}
            deltaLabel={`${log.filter((l) => l.action === "revert").length} reverts`}
          />
        </div>

        {/* Rule editor */}
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium text-foreground">Account Rules</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Bounds: Daily loss 0.1–20% (must be ≤ Max DD) · Max DD 1–50% · Target 0–100% ·
                Days 0–60 · Consistency 0–100% (0 = off). Every apply or revert requires a Reason /
                Ticket ID and is recorded in the audit log.
              </p>
            </div>
            {dirtyCount > 0 && (
              <Badge
                variant="outline"
                className="border-amber-500/60 text-amber-700 dark:text-amber-400"
              >
                {dirtyCount} row{dirtyCount === 1 ? "" : "s"} pending apply
              </Badge>
            )}
          </div>
          <DataTable
            columns={columns}
            data={accounts}
            rowKey={(a) => a.id}
            searchableText={(a) =>
              `${a.traderName} ${a.login} ${a.platform} ${a.phase} ${a.type}`
            }
            searchPlaceholder="Search traders or logins…"
            pageSize={8}
            emptyTitle="No accounts in this tenant"
            emptyDescription="Accounts appear here once traders are enrolled in a challenge or funded program."
          />
        </div>

        {/* Change log */}
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" />
            <div>
              <h2 className="text-sm font-medium text-foreground">Change Log</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Every applied override and revert for {tenant.name}, including ticket reason and
                exact before → after values.
              </p>
            </div>
          </div>
          {log.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No live rule changes logged for this tenant yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {log.map((entry, i) => (
                <li
                  key={`${entry.at}-${entry.account}-${i}`}
                  className="flex flex-col gap-1.5 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium">{entry.account}</p>
                      <StatusBadge tone={entry.action === "revert" ? "warning" : "info"}>
                        {entry.action === "revert" ? "Revert" : "Apply"}
                      </StatusBadge>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {entry.reason}
                      </span>
                    </div>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {entry.changes.map((c) => (
                        <span
                          key={c}
                          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]"
                        >
                          {c}
                        </span>
                      ))}
                    </p>
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">{entry.actor}</p>
                    <p className="font-mono">{entry.at}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PageContent>

      {/* Reason / Ticket ID confirmation dialog */}
      <Dialog
        open={!!pendingCommit}
        onOpenChange={(open) => {
          if (!open) {
            setPendingCommit(null);
            setCommitReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {pendingCommit?.mode === "revert"
                ? `Revert rules for ${pendingCommit.account.traderName}`
                : `Apply live rule override — ${pendingCommit?.account.traderName}`}
            </DialogTitle>
            <DialogDescription>
              {pendingCommit
                ? `Account ${pendingCommit.account.login} (${tenant.name}). Changes take effect immediately and are written to the audit log.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {pendingCommit && (
            <div className="space-y-3 py-1">
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {pendingCommit.mode === "revert" ? "Restoring baseline" : "Proposed diff"}
                </p>
                <ul className="space-y-1 font-mono text-xs text-foreground">
                  {pendingCommit.changes.map((c) => (
                    <li key={c}>• {c}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="live-rule-reason" className="text-xs font-semibold">
                  Reason / Ticket ID <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="live-rule-reason"
                  value={commitReason}
                  onChange={(e) => setCommitReason(e.target.value)}
                  placeholder="e.g. ZD-4821 — Approved VIP weekend hold exception"
                  className="text-xs"
                  autoFocus
                />
                <p className="text-[11px] text-muted-foreground">
                  Required for risk compliance and audit attribution.
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setPendingCommit(null);
                setCommitReason("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant={pendingCommit?.mode === "revert" ? "secondary" : "default"}
              disabled={commitReason.trim().length < 3}
              onClick={confirmCommit}
            >
              {pendingCommit?.mode === "revert" ? "Confirm Revert" : "Confirm & Apply"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
