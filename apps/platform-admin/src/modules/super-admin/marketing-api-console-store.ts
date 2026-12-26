"use client";
/**
 * R2-12 — Marketing API Gateway Console store (depth uplift).
 *
 * Replaces the narrated "201 Created" / breach toasts with store-backed
 * behaviour: playground executions are persisted as a run log (sandbox
 * tenant, key, request, response, status) and rate-limit breaches are
 * recorded as first-class events the page surfaces and pushes to the
 * tenant alert subscription (AC-2).
 */
import { useEffect, useState } from "react";
import { recordAudit } from "@/lib/platform/console-store";

export interface PlaygroundRun {
  id: string;
  at: string;
  tenant: string;
  keyId: string;
  keyName: string;
  tier: "sandbox" | "standard" | "premium";
  request: string;
  status: 201 | 403 | 500;
  response: string;
  note: string;
}

export interface RateLimitBreach {
  id: string;
  at: string;
  keyId: string;
  keyName: string;
  tenant: string;
  count: number;
  severity: "warning" | "critical";
}

export interface MarketingApiKey {
  id: string;
  name: string;
  tenant: string;
  prefix: string;
  scopes: string[];
  tier: "sandbox" | "standard" | "premium";
  rateLimit: string;
  status: "active" | "revoked";
  createdAt: string;
  lastUsed: string;
}

const SEED_KEYS: MarketingApiKey[] = [
  { id: "mk-1", name: "Sandbox Integration", tenant: "Alpha Capital", prefix: "mk_sbx_91a2", scopes: ["events:write", "segments:read", "contacts:read"], tier: "sandbox", rateLimit: "60/min", status: "active", createdAt: "2026-09-01T00:00:00Z", lastUsed: "2m ago" },
  { id: "mk-2", name: "Campaign Orchestrator", tenant: "Beta Trading", prefix: "mk_live_44c8", scopes: ["events:write", "contacts:write", "segments:read"], tier: "standard", rateLimit: "600/min", status: "active", createdAt: "2026-08-14T00:00:00Z", lastUsed: "14m ago" },
  { id: "mk-3", name: "CRM Warehouse Sync", tenant: "Gamma Futures", prefix: "mk_live_77f1", scopes: ["events:write", "contacts:read", "contacts:write", "segments:read", "webhooks:manage"], tier: "premium", rateLimit: "3,000/min", status: "active", createdAt: "2026-07-20T00:00:00Z", lastUsed: "1h ago" },
];

/* R13 P1-2 — run log, breaches, and keys persist across reloads. */
const STORAGE_KEY = "pfaas:platform-admin:marketing-api-console";

function loadState(): { runs: PlaygroundRun[]; breaches: RateLimitBreach[]; keys: MarketingApiKey[] } {
  if (typeof window === "undefined") return { runs: [], breaches: [], keys: SEED_KEYS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { runs: [], breaches: [], keys: SEED_KEYS };
    const parsed = JSON.parse(raw);
    return {
      runs: Array.isArray(parsed?.runs) ? parsed.runs : [],
      breaches: Array.isArray(parsed?.breaches) ? parsed.breaches : [],
      keys: Array.isArray(parsed?.keys) ? parsed.keys : SEED_KEYS,
    };
  } catch {
    return { runs: [], breaches: [], keys: SEED_KEYS };
  }
}

function saveState() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ runs: RUNS, breaches: BREACHES, keys: KEYS }));
  } catch {
    /* quota — state stays in memory for this session */
  }
}

const loaded = loadState();
let RUNS: PlaygroundRun[] = loaded.runs;
let BREACHES: RateLimitBreach[] = loaded.breaches;
let KEYS: MarketingApiKey[] = loaded.keys;

export function listRuns(): PlaygroundRun[] { return [...RUNS].sort((a, b) => b.at.localeCompare(a.at)); }
export function listBreaches(): RateLimitBreach[] { return [...BREACHES].sort((a, b) => b.at.localeCompare(a.at)); }
export function listMarketingKeys(): MarketingApiKey[] { return [...KEYS]; }

export function issueMarketingKey(
  input: { name: string; tenant: string; scopes: string[]; tier: MarketingApiKey["tier"] },
  actor = "operator",
): MarketingApiKey {
  const rateLimit = input.tier === "premium" ? "3,000/min" : input.tier === "standard" ? "600/min" : "60/min";
  const prefix = `mk_${input.tier === "sandbox" ? "sbx" : "live"}_${Math.random().toString(36).slice(2, 6)}`;
  const rec: MarketingApiKey = {
    id: `mk-${Date.now().toString(36)}`,
    name: input.name.trim(),
    tenant: input.tenant,
    prefix,
    scopes: input.scopes,
    tier: input.tier,
    rateLimit,
    status: "active",
    createdAt: new Date().toISOString(),
    lastUsed: "Never",
  };
  KEYS = [rec, ...KEYS];
  saveState();
  recordAudit({
    actor,
    action: "marketing_api.key_issued",
    target: rec.id,
    detail: `Issued ${rec.tier} marketing key "${rec.name}" for ${rec.tenant} (${rec.scopes.length} scopes)`,
    severity: "info",
  });
  emit();
  return rec;
}

export function revokeMarketingKey(id: string, actor = "operator", reason?: string): MarketingApiKey | undefined {
  const target = KEYS.find((k) => k.id === id);
  if (!target || target.status === "revoked") return undefined;
  KEYS = KEYS.map((k) => (k.id === id ? { ...k, status: "revoked" as const } : k));
  saveState();
  recordAudit({
    actor,
    action: "marketing_api.key_revoked",
    target: id,
    detail: `Revoked marketing key "${target.name}" (${target.tenant})${reason ? ` · Reason: ${reason}` : ""}`,
    severity: "warning",
  });
  emit();
  return KEYS.find((k) => k.id === id);
}

export function rotateMarketingKey(id: string, actor = "operator", reason?: string): MarketingApiKey | undefined {
  const target = KEYS.find((k) => k.id === id);
  if (!target || target.status === "revoked") return undefined;
  const prefix = `mk_${target.tier === "sandbox" ? "sbx" : "live"}_${Math.random().toString(36).slice(2, 6)}`;
  KEYS = KEYS.map((k) => (k.id === id ? { ...k, prefix, lastUsed: "Rotated just now" } : k));
  saveState();
  recordAudit({
    actor,
    action: "marketing_api.key_rotated",
    target: id,
    detail: `Rotated marketing key "${target.name}" (${target.tenant})${reason ? ` · Reason: ${reason}` : ""}`,
    severity: "warning",
  });
  emit();
  return KEYS.find((k) => k.id === id);
}

export function recordRun(run: Omit<PlaygroundRun, "id" | "at">, actor = "operator"): PlaygroundRun {
  const rec: PlaygroundRun = { ...run, id: `run-${Date.now().toString(36)}`, at: new Date().toISOString() };
  RUNS = [rec, ...RUNS].slice(0, 50);
  saveState();
  recordAudit({ actor, action: "api.playground", target: run.keyId, detail: `Playground run on ${run.tenant} via ${run.keyName}: ${run.status} ${run.note}`, severity: "info" });
  emit();
  return rec;
}

export function recordBreach(b: Omit<RateLimitBreach, "id" | "at">): RateLimitBreach {
  const rec: RateLimitBreach = { ...b, id: `br-${Date.now().toString(36)}`, at: new Date().toISOString() };
  BREACHES = [rec, ...BREACHES].slice(0, 50);
  saveState();
  recordAudit({ actor: "system", action: "api.rate_limit_breach", target: b.keyId, detail: `${b.keyName} (${b.tenant}) breached rate limit — ${b.count} hit(s)`, severity: b.severity });
  emit();
  return rec;
}

const listeners = new Set<() => void>();
let version = 0;
function emit() { version += 1; listeners.forEach(l => l()); }

export function useApiConsoleVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const next = loadState();
        RUNS = next.runs;
        BREACHES = next.breaches;
        KEYS = next.keys;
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
