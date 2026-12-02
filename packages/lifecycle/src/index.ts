"use client";

import { useSyncExternalStore } from "react";

export type LifecycleActor =
  | "trader"
  | "prop-admin"
  | "platform-admin"
  | "system"
  | (string & {});

export type LifecycleEntityKind =
  | "kyc"
  | "payout"
  | "payout-method"
  | "purchase"
  | "provisioning"
  | "account"
  | "competition"
  | "trade"
  | "comms"
  | "user"
  | "feature-flag"
  | (string & {});

export type LifecycleEventName = string;

export interface LifecycleEvent {
  id: string;
  seq: number;
  name: LifecycleEventName;
  actor: LifecycleActor;
  entity: {
    kind: LifecycleEntityKind;
    id: string;
  };
  at: string;
  key?: string;
  payload?: Record<string, unknown>;
}

export interface EmitLifecycleInput {
  entity: {
    kind: LifecycleEntityKind;
    id: string;
  };
  name: LifecycleEventName;
  actor: LifecycleActor;
  key?: string;
  payload?: Record<string, unknown>;
  at?: string;
}

export const LIFECYCLE_LOG_KEY = "pfaas:lifecycle:log";
const STORAGE_KEY = LIFECYCLE_LOG_KEY;
const EMPTY_LOG: LifecycleEvent[] = [];

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedLog: LifecycleEvent[] = EMPTY_LOG;
let memoryLog: LifecycleEvent[] = [];

function parseLog(raw: string | null): LifecycleEvent[] {
  if (!raw) return EMPTY_LOG;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LifecycleEvent[]) : EMPTY_LOG;
  } catch {
    return EMPTY_LOG;
  }
}

export function readLifecycleLog(): LifecycleEvent[] {
  if (typeof window === "undefined") return memoryLog;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedLog;
    cachedRaw = raw;
    cachedLog = parseLog(raw);
    return cachedLog;
  } catch {
    return memoryLog;
  }
}

function writeLifecycleLog(next: LifecycleEvent[]): void {
  memoryLog = next;
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(next);
    cachedRaw = raw;
    cachedLog = next;
    window.localStorage.setItem(STORAGE_KEY, raw);
    window.dispatchEvent(new CustomEvent("pfaas:lifecycle"));
  } catch {
    cachedLog = next;
  }
  listeners.forEach((cb) => cb());
}

export function emitLifecycle(input: EmitLifecycleInput): LifecycleEvent {
  const current = readLifecycleLog();
  if (input.key) {
    const existing = current.find((e) => e.key === input.key);
    if (existing) return existing;
  }
  const nextSeq =
    current.length > 0
      ? Math.max(...current.map((e) => Number(e.seq) || 0)) + 1
      : 1;
  const event: LifecycleEvent = {
    id: String(nextSeq),
    seq: nextSeq,
    name: input.name,
    actor: input.actor,
    entity: input.entity,
    at: input.at ?? new Date().toISOString(),
    key: input.key,
    payload: input.payload,
  };
  writeLifecycleLog([...current, event]);
  return event;
}

export function clearLifecycleLog(): void {
  writeLifecycleLog([]);
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(cb);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      cachedRaw = null;
      cb();
    }
  };
  const onCustom = () => cb();
  window.addEventListener("storage", onStorage);
  window.addEventListener("pfaas:lifecycle", onCustom);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pfaas:lifecycle", onCustom);
  };
}

export function useLifecycleLog(): LifecycleEvent[] {
  return useSyncExternalStore(
    subscribe,
    readLifecycleLog,
    () => EMPTY_LOG,
  );
}
