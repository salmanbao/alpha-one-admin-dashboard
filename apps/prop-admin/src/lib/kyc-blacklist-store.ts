/**
 * KYC Blacklist & Blocked Countries Store (Prop Firm Admin).
 *
 * Persists blocked identities (email, document hash, IP, device fingerprint)
 * and tenant-level restricted jurisdictions with mandatory audit reasons.
 */

import { useSyncExternalStore } from "react";
import { RESTRICTED_COUNTRIES } from "@pfaas/platform-core";

export type BlacklistEntryType =
  | "email"
  | "document_hash"
  | "ip_address"
  | "device_fingerprint";

export interface KycBlacklistEntry {
  id: string;
  type: BlacklistEntryType;
  value: string;
  reason: string;
  addedBy: string;
  addedAt: string;
}

interface KycBlacklistState {
  entries: KycBlacklistEntry[];
  blockedCountries: string[];
}

const STORAGE_KEY = "pfaas:prop-admin:kyc-blacklist:v1";

const SEED_STATE: KycBlacklistState = {
  entries: [
    {
      id: "bl-1",
      type: "email",
      value: "multi.acct.farm@protonmail.com",
      reason: "Confirmed multi-account hedging ring across 4 funded logins.",
      addedBy: "Compliance Lead",
      addedAt: "2026-11-12T10:15:00Z",
    },
    {
      id: "bl-2",
      type: "device_fingerprint",
      value: "fp_9c4e7a11b208f5d3",
      reason: "Shared hardware fingerprint linked to forged passport submission.",
      addedBy: "Sumsub Webhook / Ops",
      addedAt: "2026-11-28T16:40:00Z",
    },
    {
      id: "bl-3",
      type: "ip_address",
      value: "185.220.101.44",
      reason: "Repeated Tor exit node & credential stuffing attempts on checkout.",
      addedBy: "Risk Engine",
      addedAt: "2026-12-01T08:05:00Z",
    },
  ],
  blockedCountries: RESTRICTED_COUNTRIES.map((c) => c.name),
};

let cache: KycBlacklistState = {
  entries: [...SEED_STATE.entries],
  blockedCountries: [...SEED_STATE.blockedCountries],
};
let hydrated = false;
let version = 0;
const listeners = new Set<() => void>();

function notify(): void {
  version += 1;
  listeners.forEach((l) => l());
}

function hydrate(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<KycBlacklistState>;
      if (parsed && Array.isArray(parsed.entries)) {
        cache = {
          entries: parsed.entries,
          blockedCountries: Array.isArray(parsed.blockedCountries)
            ? parsed.blockedCountries
            : RESTRICTED_COUNTRIES.map((c) => c.name),
        };
      }
    }
  } catch {
    /* ignore */
  }
}

function persist(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    /* ignore */
  }
}

export function getKycBlacklistState(): KycBlacklistState {
  hydrate();
  return cache;
}

export function addBlacklistEntry(input: {
  type: BlacklistEntryType;
  value: string;
  reason: string;
  actor: string;
}): { ok: true; entry: KycBlacklistEntry } | { ok: false; error: string } {
  hydrate();
  const val = input.value.trim();
  const reason = input.reason.trim();
  if (val.length < 3) return { ok: false, error: "Enter a valid identifier value." };
  if (reason.length < 5) return { ok: false, error: "Enter a compliance reason (min 5 chars)." };
  if (cache.entries.some((e) => e.value.toLowerCase() === val.toLowerCase() && e.type === input.type)) {
    return { ok: false, error: "This identifier is already blacklisted." };
  }
  const entry: KycBlacklistEntry = {
    id: `bl-${Date.now().toString(36)}`,
    type: input.type,
    value: val,
    reason,
    addedBy: input.actor,
    addedAt: new Date().toISOString(),
  };
  cache = { ...cache, entries: [entry, ...cache.entries] };
  persist();
  notify();
  return { ok: true, entry };
}

export function removeBlacklistEntry(id: string): void {
  hydrate();
  cache = { ...cache, entries: cache.entries.filter((e) => e.id !== id) };
  persist();
  notify();
}

export function addBlockedCountry(country: string): { ok: boolean; error?: string } {
  hydrate();
  const clean = country.trim();
  if (clean.length < 2) return { ok: false, error: "Enter a country name." };
  if (cache.blockedCountries.some((c) => c.toLowerCase() === clean.toLowerCase())) {
    return { ok: false, error: "Country is already blocked." };
  }
  cache = { ...cache, blockedCountries: [...cache.blockedCountries, clean] };
  persist();
  notify();
  return { ok: true };
}

export function removeBlockedCountry(country: string): void {
  hydrate();
  cache = {
    ...cache,
    blockedCountries: cache.blockedCountries.filter((c) => c !== country),
  };
  persist();
  notify();
}

export function useKycBlacklistVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      hydrate();
      return version;
    },
    () => 0,
  );
}
