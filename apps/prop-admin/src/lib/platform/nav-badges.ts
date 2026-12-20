"use client";

/**
 * PFaaS Platform — Dynamic Navigation Badges
 *
 * PRD §4.6.2 — the sidebar shows live count badges on actionable nav queues
 * (pending-tasks, evaluation-queue, payouts-pending, kyc-reviews, risk-cases,
 * breaches, support-tickets).
 *
 * Uses `useSyncExternalStore` with an immutable snapshot reference so
 * synchronous updates before/during mount are never missed, and supports
 * atomic multi-key synchronization when switching firms or roles.
 */

import { useSyncExternalStore } from "react";

const badges = new Map<string, number>();
let snapshot: ReadonlyMap<string, number> = new Map();
const EMPTY_SNAPSHOT: ReadonlyMap<string, number> = new Map();
const listeners = new Set<() => void>();

function notify() {
  snapshot = new Map(badges);
  listeners.forEach((l) => l());
}

/** Set (or clear, when 0) the live count badge for a nav href/view id. */
export function setNavBadge(key: string, count: number): void {
  const next = Math.max(0, Math.floor(count));
  const prev = badges.get(key) ?? 0;
  if (prev === next) return;
  if (next === 0) badges.delete(key);
  else badges.set(key, next);
  notify();
}

/** Atomically update a batch of nav badges in one notification pass. */
export function setNavBadges(updates: Record<string, number>): void {
  let changed = false;
  for (const [key, rawCount] of Object.entries(updates)) {
    const next = Math.max(0, Math.floor(rawCount));
    const prev = badges.get(key) ?? 0;
    if (prev === next) continue;
    if (next === 0) badges.delete(key);
    else badges.set(key, next);
    changed = true;
  }
  if (changed) notify();
}

/** Clear all badges (used when resetting state or testing). */
export function clearNavBadges(): void {
  if (badges.size === 0) return;
  badges.clear();
  notify();
}

/** Current count for a key, if any (for one-off reads outside React). */
export function getNavBadge(key: string): number | undefined {
  return badges.get(key);
}

/**
 * Subscribe a component to badge changes via `useSyncExternalStore`.
 * Returns an immutable `ReadonlyMap` snapshot updated on every mutation.
 */
export function useNavBadges(): ReadonlyMap<string, number> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => snapshot,
    () => EMPTY_SNAPSHOT,
  );
}
