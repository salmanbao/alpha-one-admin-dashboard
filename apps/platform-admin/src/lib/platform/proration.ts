"use client";

/**
 * Proration engine — P1-3.
 *
 * Replaces the hardcoded "day 12 of 30" fixture with a real billing-cycle
 * anchor read from the tenant store (`billingCycleAnchor` / `billingCycle`,
 * defaulting to `createdAt` / "monthly").
 *
 * All results are computed deterministically from inputs — no Math.random,
 * no hardcoded cycle day. Persisted across reloads via the tenant store.
 *
 * Acceptance test: given a tenant whose cycle anchor is N days old,
 * proration from plan A → plan B computes credit = remaining days on A
 * minus charge = remaining days on B, pro-rated daily.
 */

export type BillingCycle = "weekly" | "monthly" | "quarterly" | "annually";

/** Days per cycle by billing frequency. */
export const BILLING_CYCLE_DAYS: Record<BillingCycle, number> = {
  weekly: 7,
  monthly: 30,
  quarterly: 90,
  annually: 365,
};

/** Result of proration computation. */
export interface ProrationResult {
  cycle: BillingCycle;
  cycleDays: number; // days in a full cycle
  cycleStart: string; // ISO start of current cycle
  cycleEnd: string; // ISO end of current cycle
  cycleDay: number; // 1-indexed day within the cycle
  daysRemaining: number; // days left until cycle rolls over
  dailyFrom: number; // plan A daily rate
  dailyTo: number; // plan B daily rate
  creditUnused: number; // money back on old plan (dailyFrom * daysRemaining)
  chargeRemaining: number; // money owed on new plan (dailyTo * daysRemaining)
  netProration: number; // charge − credit (>0 = tenant owes)
}

/** Compute what day-of-cycle `now` falls on given an anchor date. */
function cyclePosition(
  anchor: Date,
  cycleDays: number,
  now: Date,
): { start: Date; end: Date; day: number; daysRemaining: number } {
  const anchorMs = anchor.getTime();
  const nowMs = now.getTime();
  const elapsedDays = Math.floor((nowMs - anchorMs) / 86_400_000);
  const cyclesElapsed = Math.floor(elapsedDays / cycleDays);
  const cycleStartMs = anchorMs + cyclesElapsed * cycleDays * 86_400_000;
  const cycleEndMs = cycleStartMs + cycleDays * 86_400_000;
  const rawDay = Math.floor((nowMs - cycleStartMs) / 86_400_000) + 1;
  const day = Math.min(cycleDays, Math.max(1, rawDay)); // 1-indexed, clamped
  const daysRemaining = cycleDays - day;
  return {
    start: new Date(cycleStartMs),
    end: new Date(cycleEndMs - 1),
    day,
    daysRemaining,
  };
}

/**
 * Compute proration for an immediate plan change.
 *
 * - `fromPrice`, `toPrice`: monthly prices of current / target plan
 * - `anchorIso`: ISO date string for the cycle anchor (defaults to tenant createdAt)
 * - `cycle`: billing frequency (defaults to "monthly")
 * - `now`: current moment (defaults to Date.now())
 */
export function computeProration({
  fromPrice,
  toPrice,
  anchorIso,
  cycle,
  now: nowOpt,
}: {
  fromPrice: number;
  toPrice: number;
  anchorIso?: string;
  cycle?: BillingCycle;
  now?: Date;
}): ProrationResult {
  const cycleKey: BillingCycle = cycle ?? "monthly";
  const cycleDays = BILLING_CYCLE_DAYS[cycleKey];
  const now = nowOpt ?? new Date();
  const parsedAnchor = anchorIso ? new Date(anchorIso) : now;
  const anchor = Number.isNaN(parsedAnchor.getTime()) ? now : parsedAnchor;
  const pos = cyclePosition(anchor, cycleDays, now);
  // Convert monthly list price to equivalent price for the active billing cycle.
  const cycleMultiplier =
    cycleKey === "weekly"
      ? 7 / 30
      : cycleKey === "quarterly"
        ? 3
        : cycleKey === "annually"
          ? 12
          : 1;
  const dailyFrom = (fromPrice * cycleMultiplier) / cycleDays;
  const dailyTo = (toPrice * cycleMultiplier) / cycleDays;
  const creditUnused = Number((dailyFrom * pos.daysRemaining).toFixed(2));
  const chargeRemaining = Number((dailyTo * pos.daysRemaining).toFixed(2));
  const netProration = Number((chargeRemaining - creditUnused).toFixed(2));
  return {
    cycle: cycleKey,
    cycleDays,
    cycleStart: pos.start.toISOString(),
    cycleEnd: pos.end.toISOString(),
    cycleDay: pos.day,
    daysRemaining: pos.daysRemaining,
    dailyFrom,
    dailyTo,
    creditUnused,
    chargeRemaining,
    netProration,
  };
}

/** Return the ISO string of the next billing cycle start after `now`. */
export function nextBillingCycleStart(
  anchorIso: string,
  cycle: BillingCycle,
  now?: Date,
): string {
  const cycleDays = BILLING_CYCLE_DAYS[cycle];
  const anchor = new Date(anchorIso);
  const target = now ?? new Date();
  const pos = cyclePosition(anchor, cycleDays, target);
  // If `target` is exactly at cycle start, the anchor is current; otherwise move to next cycle.
  return new Date(pos.end.getTime() + 1).toISOString();
}

/**
 * Default cycle anchor for a tenant: `billingCycleAnchor` if set,
 * otherwise `createdAt`.
 */
export function defaultAnchor(tenant: { billingCycleAnchor?: string; createdAt: string }): string {
  return tenant.billingCycleAnchor ?? tenant.createdAt;
}

/**
 * Default billing cycle for a tenant: `billingCycle` if set, otherwise "monthly".
 */
export function defaultCycle(tenant: { billingCycle?: BillingCycle }): BillingCycle {
  return tenant.billingCycle ?? "monthly";
}

/* ------------------------------------------------------------------ */
/* Interactive Mid-Cycle Proration & Add-On Simulator                  */
/* ------------------------------------------------------------------ */

export interface PlanAddonSelection {
  id: string;
  label: string;
  monthlyUsd: number;
}

export interface MidCycleSimulationInput {
  fromPrice: number;
  toPrice: number;
  cycleDays: number;
  /** 1..cycleDays override for interactive what-if modeling */
  cycleDayOverride: number;
  seatOverageCount: number;
  seatOverageRateUsd: number;
  accountOverageBlocks: number;
  accountOverageRateUsd: number;
  addons: PlanAddonSelection[];
  /** Reference date for computing effectiveInvoiceDate (defaults to today). */
  effectiveDate?: Date;
}

export interface SimulatedAddonLineItem {
  id: string;
  label: string;
  monthlyUsd: number;
  proratedUsd: number;
}

export interface SimulatedOverageLineItem {
  id: string;
  label: string;
  quantity: number;
  unitRateUsd: number;
  totalUsd: number;
}

export interface MidCycleSimulationResult {
  cycleDays: number;
  cycleDay: number;
  daysRemaining: number;
  prorationRatio: number;
  unusedCredit: number;
  proratedNewPlanCharge: number;
  planNetProration: number;
  addonLineItems: SimulatedAddonLineItem[];
  proratedAddonsTotal: number;
  monthlyAddonsTotal: number;
  overageLineItems: SimulatedOverageLineItem[];
  overagesTotal: number;
  effectiveInvoiceDate: string;
  netImmediateInvoiceDue: number;
  projectedNextMonthlyTotal: number;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Pure deterministic mid-cycle proration + add-on + overage simulator.
 * Computes itemized unused credit, prorated new tier charge, prorated add-ons,
 * overage charges, effective invoice date, and net immediate invoice due.
 */
export function simulateMidCyclePlanTransition(
  input: MidCycleSimulationInput,
): MidCycleSimulationResult {
  const cycleDays = Math.max(1, Math.round(input.cycleDays || 30));
  const cycleDay = Math.min(cycleDays, Math.max(1, Math.round(input.cycleDayOverride)));
  const daysRemaining = Math.max(0, cycleDays - cycleDay);
  const prorationRatio = daysRemaining / cycleDays;

  const unusedCredit = roundCurrency(Math.max(0, input.fromPrice) * prorationRatio);
  const proratedNewPlanCharge = roundCurrency(Math.max(0, input.toPrice) * prorationRatio);
  const planNetProration = roundCurrency(proratedNewPlanCharge - unusedCredit);

  const addonLineItems: SimulatedAddonLineItem[] = input.addons.map((addon) => ({
    id: addon.id,
    label: addon.label,
    monthlyUsd: roundCurrency(Math.max(0, addon.monthlyUsd)),
    proratedUsd: roundCurrency(Math.max(0, addon.monthlyUsd) * prorationRatio),
  }));
  const proratedAddonsTotal = roundCurrency(
    addonLineItems.reduce((sum, item) => sum + item.proratedUsd, 0),
  );
  const monthlyAddonsTotal = roundCurrency(
    addonLineItems.reduce((sum, item) => sum + item.monthlyUsd, 0),
  );

  const seatCount = Math.max(0, Math.round(input.seatOverageCount));
  const seatRate = Math.max(0, input.seatOverageRateUsd);
  const acctBlocks = Math.max(0, Math.round(input.accountOverageBlocks));
  const acctRate = Math.max(0, input.accountOverageRateUsd);

  const overageLineItems: SimulatedOverageLineItem[] = [];
  if (seatCount > 0) {
    overageLineItems.push({
      id: "seat-overage",
      label: `Operator Seat Overage (${seatCount} × $${seatRate}/seat)`,
      quantity: seatCount,
      unitRateUsd: seatRate,
      totalUsd: roundCurrency(seatCount * seatRate),
    });
  }
  if (acctBlocks > 0) {
    overageLineItems.push({
      id: "account-overage",
      label: `Active Trader Accounts (${acctBlocks} × 500 @ $${acctRate}/block)`,
      quantity: acctBlocks,
      unitRateUsd: acctRate,
      totalUsd: roundCurrency(acctBlocks * acctRate),
    });
  }
  const overagesTotal = roundCurrency(
    overageLineItems.reduce((sum, item) => sum + item.totalUsd, 0),
  );

  const netImmediateInvoiceDue = roundCurrency(
    planNetProration + proratedAddonsTotal + overagesTotal,
  );
  const projectedNextMonthlyTotal = roundCurrency(
    Math.max(0, input.toPrice) + monthlyAddonsTotal + overagesTotal,
  );
  const effectiveInvoiceDate = (input.effectiveDate ?? new Date()).toISOString();

  return {
    cycleDays,
    cycleDay,
    daysRemaining,
    prorationRatio,
    unusedCredit,
    proratedNewPlanCharge,
    planNetProration,
    addonLineItems,
    proratedAddonsTotal,
    monthlyAddonsTotal,
    overageLineItems,
    overagesTotal,
    effectiveInvoiceDate,
    netImmediateInvoiceDue,
    projectedNextMonthlyTotal,
  };
}
