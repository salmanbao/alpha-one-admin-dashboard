/**
 * Tenant retention — one truth shared by the lifecycle panel and
 * the offboarding page so the two surfaces can never disagree.
 *
 * A scheduled purge date takes precedence; otherwise eligibility is
 * terminatedAt (or suspendedAt) + retentionDays (default RETENTION_DAYS = 90).
 * Passing `retentionDays = 0` represents indefinite retention (returns null).
 */

import type { TenantContext } from "./types";

export const RETENTION_DAYS = 90;

/**
 * Returns the absolute date when a tenant becomes purge-eligible,
 * or `null` when the required anchor is absent or retention is indefinite (0).
 */
export function purgeEligibleAt(
  t: TenantContext,
  retentionDays: number = RETENTION_DAYS,
): Date | null {
  if (t.purgeScheduledFor) {
    const scheduled = new Date(t.purgeScheduledFor);
    return Number.isNaN(scheduled.getTime()) ? null : scheduled;
  }
  if (retentionDays === 0) return null;
  const anchor = t.terminatedAt ?? t.suspendedAt;
  if (!anchor) return null;
  const d = new Date(anchor);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + retentionDays * 24 * 60 * 60 * 1000);
}

/**
 * Returns the whole number of days remaining until purge eligibility,
 * or `null` when the tenant is not on a purge path or retention is indefinite.
 */
export function daysUntilPurge(
  t: TenantContext,
  retentionDays: number = RETENTION_DAYS,
  nowMs: number = Date.now(),
): number | null {
  const eligible = purgeEligibleAt(t, retentionDays);
  if (!eligible) return null;
  const diff = eligible.getTime() - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / (24 * 60 * 60 * 1000));
}
