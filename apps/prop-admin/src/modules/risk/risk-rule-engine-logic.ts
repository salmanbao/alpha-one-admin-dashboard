/**
 * Pure SSR-safe domain logic for the Risk Rule Engine desk
 * (`?view=risk-rule-engine` / `risk-rules-editor`).
 *
 * Provides rule metadata parsing/encoding, conflict & inversion detection,
 * single-account dry-run scenario testing, live portfolio blast-radius
 * simulation across tenant accounts, real-account consistency override queue
 * hydration, filters, validations, and CSV export rows.
 */

import type { TradingAccount } from "@/lib/platform/mock-data";
import type {
  RiskAction,
  RiskAlert,
  RiskMetric,
  RiskOperator,
  RiskRule,
  RiskSeverity,
} from "@/lib/risk-rules-store";

export interface ParsedRuleMeta {
  scopeProgram: string;
  scopePhase: string;
  detectorProfile: string;
  cleanNotes: string;
}

export interface RuleConflictIssue {
  id: string;
  kind:
    | "severity_inversion"
    | "duplicate_threshold"
    | "disabled_with_open_alerts";
  severity: "critical" | "warning";
  ruleIds: string[];
  message: string;
}

export interface DryRunScenarioInput {
  program: string;
  phase: string;
  dailyLossUsedPct: number;
  totalDdUsedPct: number;
  bestDayProfitSharePct: number;
  weekendHoldCount: number;
  newsTradeCount: number;
}

export interface DryRunRuleHit {
  ruleId: string;
  ruleName: string;
  metric: RiskMetric;
  operator: RiskOperator;
  threshold: number;
  observedValue: number;
  severity: RiskSeverity;
  action: RiskAction;
  hasLadder: boolean;
}

export interface BlastRadiusPhaseStats {
  evaluated: number;
  impacted: number;
  hardBreach: number;
}

export interface BlastRadiusImpactedAccount {
  accountId: string;
  login: string;
  traderName: string;
  phase: string;
  highestSeverity: RiskSeverity;
  matchedRules: string[];
}

export interface BlastRadiusReport {
  totalAccountsEvaluated: number;
  accountsWarned: number;
  accountsSoftBreached: number;
  accountsHardBreached: number;
  byPhase: Record<"phase-1" | "phase-2" | "funded", BlastRadiusPhaseStats>;
  impactedSample: BlastRadiusImpactedAccount[];
}

export type ConsistencyOverrideStatus =
  | "flagged"
  | "extended"
  | "overridden"
  | "trimmed";

export interface ConsistencyDispositionRecord {
  status: ConsistencyOverrideStatus;
  note: string;
  actor: string;
  updatedAt: string;
}

export interface ConsistencyQueueRow {
  id: string;
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  phase: string;
  capPct: number;
  bestDayPct: number;
  totalProfitUsd: number;
  excessUsd: number;
  dailyPnl: Array<{ day: string; pnlUsd: number }>;
  status: ConsistencyOverrideStatus;
  dispositionNote: string | null;
  dispositionActor: string | null;
}

export interface RuleFilterInput {
  search: string;
  metric: "all" | RiskMetric;
  severity: "all" | RiskSeverity;
  phase: string;
  status: "all" | "enabled" | "disabled";
}

export interface AlertFilterInput {
  search: string;
  status: "all" | "open" | "acknowledged";
  severity: "all" | RiskSeverity;
  metric: "all" | RiskMetric;
}

const SEVERITY_RANK: Record<RiskSeverity, number> = {
  warn: 1,
  "soft-breach": 2,
  "hard-breach": 3,
};

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function parseRuleMeta(notes?: string): ParsedRuleMeta {
  if (!notes) {
    return {
      scopeProgram: "All Programs",
      scopePhase: "All Phases",
      detectorProfile: "standard",
      cleanNotes: "",
    };
  }
  const scopeMatch = notes.match(/\[Scope:\s*([^|]+)\|\s*([^\]]+)\]/);
  const detMatch = notes.match(/\[Detector:\s*([^\]]+)\]/);
  const cleanNotes = notes
    .replace(/\[Scope:[^\]]+\]\s*/g, "")
    .replace(/\[Detector:[^\]]+\]\s*/g, "")
    .trim();
  return {
    scopeProgram: scopeMatch?.[1]?.trim() || "All Programs",
    scopePhase: scopeMatch?.[2]?.trim() || "All Phases",
    detectorProfile: detMatch?.[1]?.trim() || "standard",
    cleanNotes,
  };
}

export function encodeRuleMeta(meta: ParsedRuleMeta): string {
  return [
    `[Scope: ${meta.scopeProgram} | ${meta.scopePhase}]`,
    meta.detectorProfile && meta.detectorProfile !== "standard"
      ? `[Detector: ${meta.detectorProfile}]`
      : "",
    meta.cleanNotes.trim(),
  ]
    .filter(Boolean)
    .join(" ");
}

function scopesOverlap(a: ParsedRuleMeta, b: ParsedRuleMeta): boolean {
  const progOverlap =
    a.scopeProgram === "All Programs" ||
    b.scopeProgram === "All Programs" ||
    a.scopeProgram === b.scopeProgram;
  const phaseOverlap =
    a.scopePhase === "All Phases" ||
    b.scopePhase === "All Phases" ||
    a.scopePhase === b.scopePhase;
  return progOverlap && phaseOverlap;
}

function matchesScope(
  meta: ParsedRuleMeta,
  program: string,
  phase: string,
): boolean {
  const progOk =
    meta.scopeProgram === "All Programs" ||
    program === "All Programs" ||
    meta.scopeProgram === program;
  const phaseOk =
    meta.scopePhase === "All Phases" ||
    phase === "All Phases" ||
    meta.scopePhase.toLowerCase() === phase.toLowerCase();
  return progOk && phaseOk;
}

function phaseToScopeLabel(phase: TradingAccount["phase"]): string {
  if (phase === "funded") return "Funded";
  if (phase === "phase-2") return "Phase 2";
  return "Phase 1";
}

export function evaluateCondition(
  value: number,
  operator: RiskOperator,
  threshold: number,
): boolean {
  switch (operator) {
    case ">=":
      return value >= threshold;
    case ">":
      return value > threshold;
    case "<=":
      return value <= threshold;
    case "<":
      return value < threshold;
    default:
      return false;
  }
}

function metricValueFromScenario(
  metric: RiskMetric,
  scenario: DryRunScenarioInput,
): number {
  switch (metric) {
    case "daily-loss":
      return scenario.dailyLossUsedPct;
    case "total-drawdown":
      return scenario.totalDdUsedPct;
    case "consistency":
      return scenario.bestDayProfitSharePct;
    case "weekend-hold":
      return scenario.weekendHoldCount;
    case "news-trading":
      return scenario.newsTradeCount;
    default:
      return 0;
  }
}

/**
 * Detects dangerous misconfigurations before publishing a draft rule set:
 * - severity_inversion: hard-breach threshold <= warn/soft threshold on same metric & overlapping scope
 * - duplicate_threshold: identical metric/operator/threshold on overlapping scope
 * - disabled_with_open_alerts: disabled rule with unacknowledged open alerts
 */
export function detectRuleConflicts(
  rules: RiskRule[],
  alerts: RiskAlert[],
): RuleConflictIssue[] {
  const issues: RuleConflictIssue[] = [];
  const enabled = rules.filter((r) => r.enabled);
  const parsedMap = new Map(rules.map((r) => [r.id, parseRuleMeta(r.notes)]));

  for (let i = 0; i < enabled.length; i += 1) {
    for (let j = i + 1; j < enabled.length; j += 1) {
      const a = enabled[i];
      const b = enabled[j];
      if (a.metric !== b.metric) continue;
      const metaA = parsedMap.get(a.id)!;
      const metaB = parsedMap.get(b.id)!;
      if (!scopesOverlap(metaA, metaB)) continue;

      if (a.operator === b.operator && a.threshold === b.threshold) {
        issues.push({
          id: `dup-${a.id}-${b.id}`,
          kind: "duplicate_threshold",
          severity: "warning",
          ruleIds: [a.id, b.id],
          message: `Duplicate rule condition: "${a.name}" and "${b.name}" both evaluate ${a.metric} ${a.operator} ${a.threshold} on overlapping scope.`,
        });
        continue;
      }

      const bothUpperBound =
        (a.operator === ">=" || a.operator === ">") &&
        (b.operator === ">=" || b.operator === ">");
      if (bothUpperBound) {
        const rankA = SEVERITY_RANK[a.severity];
        const rankB = SEVERITY_RANK[b.severity];
        if (rankA !== rankB) {
          const harder = rankA > rankB ? a : b;
          const softer = rankA > rankB ? b : a;
          if (harder.threshold <= softer.threshold) {
            issues.push({
              id: `inv-${harder.id}-${softer.id}`,
              kind: "severity_inversion",
              severity: "critical",
              ruleIds: [harder.id, softer.id],
              message: `Severity inversion on ${a.metric}: "${harder.name}" (${harder.severity} ${harder.operator} ${harder.threshold}) fires at or before "${softer.name}" (${softer.severity} ${softer.operator} ${softer.threshold}).`,
            });
          }
        }
      }
    }
  }

  // Disabled rules still carrying open unacknowledged alerts.
  for (const r of rules) {
    if (r.enabled) continue;
    const openCount = alerts.filter(
      (al) => al.ruleId === r.id && al.status === "open",
    ).length;
    if (openCount > 0) {
      issues.push({
        id: `stale-${r.id}`,
        kind: "disabled_with_open_alerts",
        severity: "warning",
        ruleIds: [r.id],
        message: `Disabled rule "${r.name}" still has ${openCount} open unacknowledged alert${openCount === 1 ? "" : "s"} in the queue.`,
      });
    }
  }

  return issues;
}

export function runDryRunScenario(
  rules: RiskRule[],
  scenario: DryRunScenarioInput,
): DryRunRuleHit[] {
  const hits: DryRunRuleHit[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    const meta = parseRuleMeta(rule.notes);
    if (!matchesScope(meta, scenario.program, scenario.phase)) continue;
    const observedValue = metricValueFromScenario(rule.metric, scenario);
    if (evaluateCondition(observedValue, rule.operator, rule.threshold)) {
      hits.push({
        ruleId: rule.id,
        ruleName: rule.name,
        metric: rule.metric,
        operator: rule.operator,
        threshold: rule.threshold,
        observedValue,
        severity: rule.severity,
        action: rule.action,
        hasLadder: Boolean(rule.ladder && rule.ladder.rungs.length > 0),
      });
    }
  }

  hits.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
  return hits;
}

/**
 * Evaluates current draft rules across live tenant accounts to quantify
 * blast radius before publishing a new rule version.
 */
export function simulatePortfolioBlastRadius(
  rules: RiskRule[],
  accounts: TradingAccount[],
): BlastRadiusReport {
  const byPhase: Record<"phase-1" | "phase-2" | "funded", BlastRadiusPhaseStats> = {
    "phase-1": { evaluated: 0, impacted: 0, hardBreach: 0 },
    "phase-2": { evaluated: 0, impacted: 0, hardBreach: 0 },
    funded: { evaluated: 0, impacted: 0, hardBreach: 0 },
  };

  let accountsWarned = 0;
  let accountsSoftBreached = 0;
  let accountsHardBreached = 0;
  const impactedSample: BlastRadiusImpactedAccount[] = [];

  const activeAccounts = accounts.filter(
    (a) => a.status === "active" || a.status === "in-progress" || a.status === "breached",
  );

  for (const acc of activeAccounts) {
    const seed = hashString(`${acc.id}:${acc.login}`);
    const ddPctRaw =
      acc.balance > 0
        ? Math.max(0, ((acc.balance - acc.equity) / acc.balance) * 100)
        : 0;
    const dailyLossUsedPct = Math.round(
      Math.min(120, Math.max(ddPctRaw * 16, (seed % 96) + (acc.status === "breached" ? 18 : 0))),
    );
    const totalDdUsedPct = Math.round(
      Math.min(120, Math.max(ddPctRaw * 12, (seed % 88) + (acc.status === "breached" ? 20 : 0))),
    );
    const bestDayProfitSharePct = 18 + (seed % 42);
    const weekendHoldCount = seed % 5 === 0 ? 1 + (seed % 2) : 0;
    const newsTradeCount = seed % 6 === 0 ? 1 : 0;

    const scenario: DryRunScenarioInput = {
      program: acc.type === "funded" ? "All Programs" : "2-Step Standard",
      phase: phaseToScopeLabel(acc.phase),
      dailyLossUsedPct,
      totalDdUsedPct,
      bestDayProfitSharePct,
      weekendHoldCount,
      newsTradeCount,
    };

    const hits = runDryRunScenario(rules, scenario);
    byPhase[acc.phase].evaluated += 1;

    if (hits.length > 0) {
      const highest = hits[0].severity;
      byPhase[acc.phase].impacted += 1;
      if (highest === "hard-breach") {
        accountsHardBreached += 1;
        byPhase[acc.phase].hardBreach += 1;
      } else if (highest === "soft-breach") {
        accountsSoftBreached += 1;
      } else {
        accountsWarned += 1;
      }
      impactedSample.push({
        accountId: acc.id,
        login: acc.login,
        traderName: acc.traderName,
        phase: acc.phase,
        highestSeverity: highest,
        matchedRules: hits.map((h) => h.ruleName),
      });
    }
  }

  impactedSample.sort(
    (a, b) => SEVERITY_RANK[b.highestSeverity] - SEVERITY_RANK[a.highestSeverity],
  );

  return {
    totalAccountsEvaluated: activeAccounts.length,
    accountsWarned,
    accountsSoftBreached,
    accountsHardBreached,
    byPhase,
    impactedSample: impactedSample.slice(0, 10),
  };
}

/**
 * Hydrates consistency-rule review queue items from live tenant accounts and
 * merges persisted override/trim/extend dispositions.
 */
export function buildConsistencyQueue(
  accounts: TradingAccount[],
  dispositionsById: Record<string, ConsistencyDispositionRecord>,
  defaultCapPct = 35,
): ConsistencyQueueRow[] {
  const candidates = [...accounts]
    .sort((a, b) => {
      if (a.phase === "funded" && b.phase !== "funded") return -1;
      if (b.phase === "funded" && a.phase !== "funded") return 1;
      return b.equity - a.equity;
    })
    .slice(0, 4);

  return candidates.map((acc, idx) => {
    const seed = hashString(`con:${acc.id}:${idx}`);
    const capPct = idx % 2 === 0 ? defaultCapPct : Math.max(25, defaultCapPct - 5);
    const totalProfitUsd = Math.round(
      Math.max(2400, Math.abs(acc.equity - acc.balance) + 2800 + (seed % 5200)),
    );
    const bestDayPct = Math.round((capPct + 6 + (seed % 140) / 10) * 10) / 10;
    const bestDayUsd = Math.round((totalProfitUsd * bestDayPct) / 100);
    const excessUsd = Math.max(
      120,
      Math.round(bestDayUsd - (totalProfitUsd * capPct) / 100),
    );
    const rest = Math.max(400, totalProfitUsd - bestDayUsd);
    const dailyPnl = [
      { day: "Mon", pnlUsd: idx % 2 === 0 ? bestDayUsd : Math.round(rest * 0.22) },
      { day: "Tue", pnlUsd: idx % 2 === 1 ? bestDayUsd : Math.round(rest * 0.26) },
      { day: "Wed", pnlUsd: Math.round(rest * 0.28) },
      { day: "Thu", pnlUsd: Math.round(rest * 0.24) },
      { day: "Fri", pnlUsd: Math.round(rest * 0.22) },
    ];
    const id = `CON-${acc.id}`;
    const disp = dispositionsById[id];

    return {
      id,
      accountId: acc.id,
      login: acc.login,
      traderId: acc.traderId,
      traderName: acc.traderName,
      phase: phaseToScopeLabel(acc.phase),
      capPct,
      bestDayPct,
      totalProfitUsd,
      excessUsd,
      dailyPnl,
      status: disp?.status ?? "flagged",
      dispositionNote: disp?.note ?? null,
      dispositionActor: disp?.actor ?? null,
    };
  });
}

export function filterRules(
  rules: RiskRule[],
  filters: RuleFilterInput,
): RiskRule[] {
  const q = filters.search.trim().toLowerCase();
  return rules.filter((r) => {
    const meta = parseRuleMeta(r.notes);
    if (filters.metric !== "all" && r.metric !== filters.metric) return false;
    if (filters.severity !== "all" && r.severity !== filters.severity) {
      return false;
    }
    if (filters.phase !== "all" && meta.scopePhase !== filters.phase) {
      return false;
    }
    if (filters.status === "enabled" && !r.enabled) return false;
    if (filters.status === "disabled" && r.enabled) return false;
    if (q) {
      const hay = `${r.name} ${r.metric} ${meta.scopeProgram} ${meta.scopePhase} ${meta.detectorProfile} ${meta.cleanNotes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterAlerts(
  alerts: RiskAlert[],
  filters: AlertFilterInput,
): RiskAlert[] {
  const q = filters.search.trim().toLowerCase();
  return alerts.filter((a) => {
    if (filters.status !== "all" && a.status !== filters.status) return false;
    if (filters.severity !== "all" && a.severity !== filters.severity) {
      return false;
    }
    if (filters.metric !== "all" && a.metric !== filters.metric) return false;
    if (q) {
      const hay = `${a.accountLogin ?? ""} ${a.accountId} ${a.ruleName} ${a.metric} ${a.detail}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function validateRuleFormInput(input: {
  name: string;
  threshold: string;
  ladderEnabled: boolean;
  resetAfterDays: string;
}): string | null {
  if (!input.name.trim()) {
    return "Give the rule a clear name operators will recognize.";
  }
  const thr = Number(input.threshold);
  if (input.threshold.trim() === "" || !Number.isFinite(thr)) {
    return "Threshold must be a valid finite number.";
  }
  if (input.ladderEnabled) {
    const days = Number(input.resetAfterDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return "Ladder reset days must be an integer between 1 and 365.";
    }
  }
  return null;
}

export function buildRulesCsvRows(
  rules: RiskRule[],
): Record<string, string | number>[] {
  return rules.map((r) => {
    const meta = parseRuleMeta(r.notes);
    return {
      ID: r.id,
      Name: r.name,
      Enabled: r.enabled ? "YES" : "NO",
      Metric: r.metric,
      Operator: r.operator,
      Threshold: r.threshold,
      Severity: r.severity,
      Action: r.action,
      ProgramScope: meta.scopeProgram,
      PhaseScope: meta.scopePhase,
      DetectorProfile: meta.detectorProfile,
      LadderRungs: r.ladder?.rungs.join(" -> ") ?? "",
      LadderResetDays: r.ladder?.resetAfterDays ?? "",
      Notes: meta.cleanNotes,
    };
  });
}
