"use client";

/**
 * R13 P1-1/P2-2 — Getting Started onboarding store.
 *
 * The checklist claimed "Progress is saved per operator" while holding
 * completion in component `useState`, and it pre-marked every step done
 * — contradicting its own step data (three of five steps are flagged
 * `done: false`). Completion now derives from the step defaults on first
 * load, persists per operator, and every toggle writes an audit row.
 *
 * Pattern: singleton state + listener set + version hook, persisted to
 * localStorage under a single key.
 */

import { useEffect, useState } from "react";
import { recordAudit } from "@/lib/platform/console-store";

const STORAGE_KEY = "pfaas:platform-admin:onboarding-steps";

function storageKeyFor(operatorId?: string): string {
  return operatorId ? `${STORAGE_KEY}:${operatorId}` : STORAGE_KEY;
}

/** Step ids in checklist order — mirrors STEPS in the page. */
export const ONBOARDING_STEPS = ["account", "tenants", "modules", "risk", "payouts"] as const;
export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

/**
 * First-load defaults: the first three foundation steps are complete,
 * Risk Rules and Payout Integration are not — the honest starting point
 * the step data describes.
 */
const DEFAULT_COMPLETED: OnboardingStepId[] = ["account", "tenants", "modules"];

function load(operatorId?: string): OnboardingStepId[] {
  if (typeof window === "undefined") return DEFAULT_COMPLETED;
  try {
    const raw =
      window.localStorage.getItem(storageKeyFor(operatorId)) ??
      (operatorId ? window.localStorage.getItem(STORAGE_KEY) : null);
    if (!raw) return DEFAULT_COMPLETED;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_COMPLETED;
    return parsed.filter((id): id is OnboardingStepId =>
      (ONBOARDING_STEPS as readonly string[]).includes(id as string),
    );
  } catch {
    return DEFAULT_COMPLETED;
  }
}

function persist(next: OnboardingStepId[], operatorId?: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKeyFor(operatorId), JSON.stringify(next));
  } catch {
    /* quota — state stays in memory for this session */
  }
}

const completedByOperator = new Map<string, OnboardingStepId[]>();

function getBucket(operatorId?: string): OnboardingStepId[] {
  const key = operatorId || "__default__";
  if (!completedByOperator.has(key)) {
    completedByOperator.set(key, load(operatorId));
  }
  return completedByOperator.get(key)!;
}

/** Current set of completed onboarding step ids. */
export function readCompletedSteps(operatorId?: string): OnboardingStepId[] {
  return getBucket(operatorId);
}

/** Whether a step is marked complete. */
export function isStepComplete(id: string, operatorId?: string): boolean {
  return getBucket(operatorId).includes(id as OnboardingStepId);
}

/**
 * Toggle a step's completion. Persists + audits. Returns the new
 * completed set.
 */
export function toggleStep(id: string, actor = "operator", operatorId?: string): OnboardingStepId[] {
  const step = id as OnboardingStepId;
  const current = getBucket(operatorId);
  if (!(ONBOARDING_STEPS as readonly string[]).includes(step)) return current;
  const nowDone = !current.includes(step);
  const next = nowDone ? [...current, step] : current.filter((c) => c !== step);
  completedByOperator.set(operatorId || "__default__", next);
  persist(next, operatorId);
  recordAudit({
    actor,
    action: `onboarding.step_${nowDone ? "complete" : "reopen"}`,
    target: step,
    detail: `Onboarding step "${step}" marked ${nowDone ? "complete" : "incomplete"}`,
    severity: "info",
  });
  emit();
  return next;
}

/** Reset the checklist to defaults (persists + audits). */
export function resetOnboarding(actor = "operator", operatorId?: string): OnboardingStepId[] {
  completedByOperator.set(operatorId || "__default__", []);
  persist([], operatorId);
  recordAudit({
    actor,
    action: "onboarding.reset",
    target: "getting-started",
    detail: "Operator onboarding checklist reset — all steps reopened",
    severity: "warning",
  });
  emit();
  return [];
}

/* ------------------------------------------------------------------ */

const listeners = new Set<() => void>();
let version = 0;
function emit() {
  version += 1;
  listeners.forEach((l) => l());
}

/** Subscribe the calling component to onboarding mutations. */
export function useOnboardingVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    const onStorage = (e: StorageEvent) => {
      if (e.key && e.key.startsWith(STORAGE_KEY)) {
        completedByOperator.clear();
        emit();
      }
    };
    listeners.add(l);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(l);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return v;
}
