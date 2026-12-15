/**
 * Challenge rule simulation — finding #5 (rule validation before publish).
 *
 * A pure, deterministic model of how a cohort of hypothetical traders
 * would fare against a given rule set. No historical completed
 * outcomes exist in the demo fixtures (every seeded challenge is
 * in-progress), so replaying the past isn't possible; instead the
 * simulator runs a seeded random walk per trader — same inputs, same
 * numbers, every run — and aggregates the cohort outcome. This is
 * modeling, not measurement, and the UI says so.
 *
 * Model (frontend-honest simplification):
 *   • Each trader draws a skill factor (positive-edge day returns on
 *     average) and then trades one day at a time until they pass,
 *     breach, or run out the clock.
 *   • A day moves equity by a normally-ish distributed return scaled
 *     by skill; breaches are checked in rule order (daily drawdown
 *     first — it's checked intraday in production too — then max
 *     drawdown against the running peak, then the profit target).
 *   • Aggregates: pass rate, failure-reason mix, median days to pass,
 *     and the final-equity distribution (the profit distribution the
 *     finding asks for).
 *
 * Deterministic PRNG (mulberry32) — a fixed seed keeps every render
 * and every run identical, which matters for both trust and tests.
 */

export interface RuleConfig {
  /** Profit target as % of account size. */
  profitTargetPct: number;
  /** Max daily loss as % of account size. */
  dailyDrawdownPct: number;
  /** Max total drawdown (from peak) as % of account size. */
  maxDrawdownPct: number;
  /** Time limit in days. */
  timeLimitDays: number;
}

export interface SimulationResult {
  cohortSize: number;
  passed: number;
  failed: number;
  passRatePct: number;
  /** Failure-reason mix (counts). */
  failures: {
    dailyDrawdown: number;
    maxDrawdown: number;
    timeLimit: number;
  };
  /** Median days to pass, among passers (0 when nobody passed). */
  medianDaysToPass: number;
  /** Final-equity buckets as % of starting size (for the histogram). */
  distribution: { from: number; to: number; count: number }[];
  /** Final equity % of account size, sorted — feeds percentile stats. */
  finalEquityPctSorted: number[];
  medianFinalEquityPct: number;
}

/** mulberry32 — tiny deterministic PRNG. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Approximately-normal draw from 3 uniform samples (cheap CLT). */
function gauss(rnd: () => number) {
  return (rnd() + rnd() + rnd() - 1.5) * 1.4;
}

export function simulateChallengeRules(
  rules: RuleConfig,
  cohortSize = 200,
  seed = 42,
): SimulationResult {
  const rnd = mulberry32(seed);
  let passed = 0;
  const failures = { dailyDrawdown: 0, maxDrawdown: 0, timeLimit: 0 };
  const daysToPass: number[] = [];
  const finalEquityPct: number[] = [];

  for (let trader = 0; trader < cohortSize; trader++) {
    // Skill: most traders are near breakeven-with-noise, a thin tail
    // has a genuine positive edge (mirrors real challenge cohorts).
    const skill = (rnd() * 2 - 1) * 0.0025 + (rnd() < 0.18 ? 0.0022 : 0.0004);

    let equityPct = 0; // % of account size
    let peakPct = 0;
    let outcome: "passed" | "dailyDrawdown" | "maxDrawdown" | "timeLimit" | null = null;
    let passDay = 0;

    for (let day = 1; day <= rules.timeLimitDays && outcome === null; day++) {
      const dayReturn = skill + gauss(rnd) * 0.012;
      equityPct += dayReturn;
      peakPct = Math.max(peakPct, equityPct);

      if (equityPct <= -rules.dailyDrawdownPct) {
        outcome = "dailyDrawdown";
      } else if (peakPct - equityPct >= rules.maxDrawdownPct) {
        outcome = "maxDrawdown";
      } else if (equityPct >= rules.profitTargetPct) {
        outcome = "passed";
        passDay = day;
      } else if (day === rules.timeLimitDays) {
        outcome = "timeLimit";
      }
    }

    if (outcome === "passed") {
      passed++;
      daysToPass.push(passDay);
      // Passers stop AT the target in production; model a small
      // overshoot tail so the distribution isn't a single spike.
      finalEquityPct.push(rules.profitTargetPct + Math.max(0, gauss(rnd)) * 1.5);
    } else {
      failures[outcome as keyof typeof failures]++;
      finalEquityPct.push(Math.max(equityPct, -(rules.dailyDrawdownPct + 1)));
    }
  }

  // Histogram buckets in % of account size: deep loss → target → beyond.
  const edges = [-12, -8, -4, 0, 4, 8, 12, 16, 100];
  const distribution = edges.slice(0, -1).map((from, i) => ({
    from,
    to: edges[i + 1],
    count: finalEquityPct.filter((v) => v >= from && v < edges[i + 1]).length,
  }));

  const sorted = [...finalEquityPct].sort((a, b) => a - b);
  const median = (arr: number[]) =>
    arr.length === 0
      ? 0
      : arr.length % 2 === 1
        ? arr[(arr.length - 1) / 2]
        : (arr[arr.length / 2 - 1] + arr[arr.length / 2]) / 2;

  return {
    cohortSize,
    passed,
    failed: cohortSize - passed,
    passRatePct: Math.round((passed / cohortSize) * 1000) / 10,
    failures,
    medianDaysToPass: Math.round(median(daysToPass)),
    distribution,
    finalEquityPctSorted: sorted,
    medianFinalEquityPct: Math.round(median(sorted) * 10) / 10,
  };
}

/* ------------------------------------------------------------------ */
/* Interactive "What-If" Drawdown Stress-Tester (Static / EOD / Intra) */
/* ------------------------------------------------------------------ */

export type DrawdownModelKey = "static" | "eod_trailing" | "intraday_trailing";

export type DrawdownVerdict = "PASS" | "BREACHED_DAILY" | "BREACHED_MAX" | "IN_PROGRESS";

export interface StressTestDayInput {
  day: number;
  /** Net realized P&L for the session in USD. */
  realizedPnl: number;
  /** Highest floating P&L reached intraday relative to start-of-day balance (USD, >= 0). */
  intradayPeakDelta: number;
  /** Deepest floating P&L reached intraday relative to start-of-day balance (USD, <= 0). */
  intradayTroughDelta: number;
}

export interface StressTestInput {
  startingBalance: number;
  dailyLossLimitPct: number;
  maxDrawdownPct: number;
  profitTargetPct: number;
  days: StressTestDayInput[];
}

export interface StressTestDayPoint {
  day: number;
  startBalance: number;
  intradayPeakEquity: number;
  intradayTroughEquity: number;
  endBalance: number;
  watermark: number;
  dailyFloor: number;
  maxFloor: number;
  effectiveFloor: number;
  breached: boolean;
  breachType?: "daily" | "max";
}

export interface DrawdownModelOutcome {
  model: DrawdownModelKey;
  label: string;
  description: string;
  verdict: DrawdownVerdict;
  breachDay: number | null;
  breachReason: string | null;
  passDay: number | null;
  finalBalance: number;
  finalWatermark: number;
  finalMaxFloor: number;
  minHeadroomUsd: number;
  targetEquity: number;
  trajectory: StressTestDayPoint[];
}

export interface DrawdownStressTestResult {
  startingBalance: number;
  targetEquity: number;
  dailyLossDollars: number;
  maxDrawdownDollars: number;
  models: Record<DrawdownModelKey, DrawdownModelOutcome>;
}

const MODEL_META: Record<DrawdownModelKey, { label: string; description: string }> = {
  static: {
    label: "Static Balance",
    description: "Fixed max loss floor anchored to initial starting balance; never trails upward.",
  },
  eod_trailing: {
    label: "EOD Trailing",
    description: "Max drawdown watermark ratchets up only on closed End-of-Day balance highs.",
  },
  intraday_trailing: {
    label: "Intraday Equity Trailing",
    description: "Watermark ratchets immediately on unrealized intraday equity peaks (strictest).",
  },
};

function evaluateSingleModel(
  model: DrawdownModelKey,
  input: StressTestInput,
): DrawdownModelOutcome {
  const startBal = Math.max(1000, input.startingBalance);
  const dailyLossDollars = startBal * (Math.max(0.5, input.dailyLossLimitPct) / 100);
  const maxDrawdownDollars = startBal * (Math.max(0.5, input.maxDrawdownPct) / 100);
  const targetEquity = startBal * (1 + Math.max(0.5, input.profitTargetPct) / 100);

  let balance = startBal;
  let watermark = startBal;
  let verdict: DrawdownVerdict = "IN_PROGRESS";
  let breachDay: number | null = null;
  let breachReason: string | null = null;
  let passDay: number | null = null;
  let minHeadroomUsd = maxDrawdownDollars;
  const trajectory: StressTestDayPoint[] = [];

  for (const row of input.days) {
    const startBalance = balance;
    const peakDelta = Math.max(0, row.intradayPeakDelta, row.realizedPnl);
    const troughDelta = Math.min(0, row.intradayTroughDelta, row.realizedPnl);
    const intradayPeakEquity = startBalance + peakDelta;
    const intradayTroughEquity = startBalance + troughDelta;
    const endBalance = startBalance + row.realizedPnl;

    // Daily loss floor is anchored to start-of-day balance
    const dailyFloor = startBalance - dailyLossDollars;

    // Intraday equity trailing updates watermark BEFORE testing the trough
    // (models a spike up followed by a reversal within the same session).
    if (model === "intraday_trailing" && verdict === "IN_PROGRESS") {
      watermark = Math.max(watermark, intradayPeakEquity);
    }

    const activeMaxFloor =
      model === "static"
        ? startBal - maxDrawdownDollars
        : watermark - maxDrawdownDollars;
    const effectiveFloor = Math.max(dailyFloor, activeMaxFloor);

    const lowestPoint = Math.min(intradayTroughEquity, endBalance);
    const headroom = lowestPoint - effectiveFloor;
    if (verdict === "IN_PROGRESS") {
      minHeadroomUsd = Math.min(minHeadroomUsd, headroom);
    }

    let breached = false;
    let breachType: "daily" | "max" | undefined;

    if (verdict === "IN_PROGRESS") {
      if (lowestPoint <= dailyFloor) {
        verdict = "BREACHED_DAILY";
        breachDay = row.day;
        breachType = "daily";
        breached = true;
        breachReason = `Day ${row.day}: Intraday equity ($${Math.round(lowestPoint).toLocaleString()}) breached daily loss floor ($${Math.round(dailyFloor).toLocaleString()}).`;
      } else if (lowestPoint <= activeMaxFloor) {
        verdict = "BREACHED_MAX";
        breachDay = row.day;
        breachType = "max";
        breached = true;
        breachReason = `Day ${row.day}: Equity ($${Math.round(lowestPoint).toLocaleString()}) breached ${MODEL_META[model].label} floor ($${Math.round(activeMaxFloor).toLocaleString()}) from watermark $${Math.round(watermark).toLocaleString()}.`;
      } else if (endBalance >= targetEquity) {
        verdict = "PASS";
        passDay = row.day;
      }
    }

    // EOD trailing updates watermark only at day close (if still alive)
    if (model === "eod_trailing" && !breached && endBalance > watermark) {
      watermark = endBalance;
    }

    const recordedMaxFloor =
      model === "static"
        ? startBal - maxDrawdownDollars
        : watermark - maxDrawdownDollars;

    trajectory.push({
      day: row.day,
      startBalance,
      intradayPeakEquity,
      intradayTroughEquity,
      endBalance,
      watermark,
      dailyFloor,
      maxFloor: activeMaxFloor,
      effectiveFloor,
      breached,
      breachType,
    });

    balance = endBalance;
    // keep final floor updated for post-close readout
    void recordedMaxFloor;
  }

  const finalMaxFloor =
    model === "static" ? startBal - maxDrawdownDollars : watermark - maxDrawdownDollars;

  return {
    model,
    label: MODEL_META[model].label,
    description: MODEL_META[model].description,
    verdict,
    breachDay,
    breachReason,
    passDay,
    finalBalance: balance,
    finalWatermark: watermark,
    finalMaxFloor,
    minHeadroomUsd: Math.round(minHeadroomUsd),
    targetEquity,
    trajectory,
  };
}

/**
 * Pure deterministic side-by-side stress test across Static, EOD Trailing,
 * and Intraday Equity Trailing drawdown models.
 */
export function stressTestDrawdownModels(
  input: StressTestInput,
): DrawdownStressTestResult {
  const startBal = Math.max(1000, input.startingBalance);
  const dailyLossDollars = startBal * (Math.max(0.5, input.dailyLossLimitPct) / 100);
  const maxDrawdownDollars = startBal * (Math.max(0.5, input.maxDrawdownPct) / 100);
  const targetEquity = startBal * (1 + Math.max(0.5, input.profitTargetPct) / 100);

  return {
    startingBalance: startBal,
    targetEquity,
    dailyLossDollars,
    maxDrawdownDollars,
    models: {
      static: evaluateSingleModel("static", input),
      eod_trailing: evaluateSingleModel("eod_trailing", input),
      intraday_trailing: evaluateSingleModel("intraday_trailing", input),
    },
  };
}
