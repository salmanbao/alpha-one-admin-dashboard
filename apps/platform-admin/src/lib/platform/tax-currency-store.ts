"use client";
import { useMemo, useSyncExternalStore } from "react";

/**
 * Tax & Currency store — P0-4: wire fake write-path to store + audit.
 * Exchange rate saves, currency enable/disable, tax-rule edits persist under
 * pfaas:platform-admin:tax-currency.
 * Acceptance test: action → reload → state + audit row + toast agree.
 */

import { recordAudit } from "@/lib/platform/console-store";

const STORAGE_KEY = "pfaas:platform-admin:tax-currency";

export interface Currency {
  code: string;
  name: string;
  symbol: string;
  rate: number;
  enabled: boolean;
  isDefault: boolean;
  precision: number;
}

export interface TaxRule {
  id: string;
  region: string;
  type: string;
  rate: number;
  inclusive: boolean;
  appliesTo: string;
  status: "active" | "disabled";
}

const SEED_CURRENCIES: Currency[] = [
  { code: "USD", name: "US Dollar", symbol: "$", rate: 1.0, enabled: true, isDefault: true, precision: 2 },
  { code: "EUR", name: "Euro", symbol: "€", rate: 0.92, enabled: true, isDefault: false, precision: 2 },
  { code: "GBP", name: "British Pound", symbol: "£", rate: 0.79, enabled: true, isDefault: false, precision: 2 },
  { code: "AED", name: "UAE Dirham", symbol: "د.إ", rate: 3.67, enabled: true, isDefault: false, precision: 2 },
  { code: "AUD", name: "Australian Dollar", symbol: "A$", rate: 1.52, enabled: false, isDefault: false, precision: 2 },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", rate: 151.4, enabled: false, isDefault: false, precision: 0 },
];

const SEED_TAX_RULES: TaxRule[] = [
  { id: "tax-001", region: "European Union", type: "VAT", rate: 21, inclusive: true, appliesTo: "All subscription plans", status: "active" },
  { id: "tax-002", region: "United Kingdom", type: "VAT", rate: 20, inclusive: true, appliesTo: "All subscription plans", status: "active" },
  { id: "tax-003", region: "United States (CA)", type: "Sales Tax", rate: 8.5, inclusive: false, appliesTo: "All subscription plans", status: "active" },
  { id: "tax-004", region: "United States (NY)", type: "Sales Tax", rate: 8.0, inclusive: false, appliesTo: "All subscription plans", status: "active" },
  { id: "tax-005", region: "UAE", type: "VAT", rate: 5, inclusive: true, appliesTo: "All subscription plans", status: "active" },
  { id: "tax-006", region: "Australia", type: "GST", rate: 10, inclusive: true, appliesTo: "All subscription plans", status: "disabled" },
];

function readRaw(): { currencies: Currency[]; taxRules: TaxRule[]; lastSyncedAt?: string } {
  if (typeof window === "undefined") {
    return { currencies: SEED_CURRENCIES, taxRules: SEED_TAX_RULES, lastSyncedAt: "2026-11-29T08:00:00.000Z" };
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return { currencies: SEED_CURRENCIES, taxRules: SEED_TAX_RULES, lastSyncedAt: "2026-11-29T08:00:00.000Z" };
    }
    const parsed = JSON.parse(stored);
    if (parsed && Array.isArray(parsed.currencies) && Array.isArray(parsed.taxRules)) {
      return parsed;
    }
  } catch {
    /* fall through */
  }
  return { currencies: SEED_CURRENCIES, taxRules: SEED_TAX_RULES, lastSyncedAt: "2026-11-29T08:00:00.000Z" };
}

function writeRaw(next: { currencies: Currency[]; taxRules: TaxRule[]; lastSyncedAt?: string }): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  notify();
}

const SERVER_TAX_SNAPSHOT = {
  currencies: SEED_CURRENCIES,
  taxRules: SEED_TAX_RULES,
  lastSyncedAt: "2026-11-29T08:00:00.000Z",
};
const listeners = new Set<() => void>();
let cachedTaxSnapshot: { currencies: Currency[]; taxRules: TaxRule[]; lastSyncedAt?: string } | null = null;
function notify() {
  cachedTaxSnapshot = null;
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      cachedTaxSnapshot = null;
      cb();
    }
  };
  listeners.add(cb);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function readTaxCurrency() {
  return readRaw();
}

export function useTaxCurrency() {
  return useSyncExternalStore(
    subscribe,
    () => {
      if (!cachedTaxSnapshot) cachedTaxSnapshot = readRaw();
      return cachedTaxSnapshot;
    },
    () => SERVER_TAX_SNAPSHOT,
  );
}

// Mutations
export function saveExchangeRate(
  code: string,
  rate: number,
  actor = "Platform Operator",
): { ok: boolean; title: string; description: string } {
  const state = readRaw();
  const idx = state.currencies.findIndex((c) => c.code === code);
  if (idx < 0 || !Number.isFinite(rate) || rate <= 0) {
    return { ok: false, title: "Invalid rate", description: `Enter a positive exchange rate for ${code}.` };
  }
  if (state.currencies[idx].isDefault && rate !== 1) {
    return { ok: false, title: "Base currency locked", description: `${code} is the base settlement currency and must remain pegged at 1.0.` };
  }
  const updated = { ...state.currencies[idx], rate };
  const currencies = [...state.currencies.slice(0, idx), updated, ...state.currencies.slice(idx + 1)];
  writeRaw({ ...state, currencies });
  recordAudit({
    actor,
    action: "tax.exchange_rate_saved",
    target: code,
    severity: "info",
    detail: `${code} rate updated to ${rate}.`,
  });
  return { ok: true, title: "Exchange rate saved", description: `${code} rate updated to ${rate}.` };
}

export function addCurrency(
  input: {
    code: string;
    name: string;
    symbol: string;
    rate: number;
    precision: number;
  },
  actor = "Platform Operator",
): { title: string; description: string; ok: boolean } {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  const symbol = input.symbol.trim() || code;
  if (!/^[A-Z]{3}$/.test(code) || !name || !Number.isFinite(input.rate) || input.rate <= 0) {
    return { ok: false, title: "Validation failed", description: "Provide a 3-letter ISO code, name, and positive USD rate." };
  }
  const state = readRaw();
  if (state.currencies.some((c) => c.code === code)) {
    return { ok: false, title: "Duplicate currency", description: `${code} already exists in the currency registry.` };
  }
  const precision = Math.max(0, Math.min(4, Math.round(input.precision)));
  const created: Currency = {
    code,
    name,
    symbol,
    rate: Number(input.rate.toFixed(4)),
    precision,
    enabled: true,
    isDefault: false,
  };
  writeRaw({ ...state, currencies: [...state.currencies, created] });
  recordAudit({
    actor,
    action: "tax.currency_added",
    target: code,
    severity: "info",
    detail: `Added currency ${code} (${name}) at rate ${created.rate} USD.`,
  });
  return { ok: true, title: "Currency added", description: `${code} (${name}) is now active in the registry.` };
}

export function refreshExchangeRates(
  actor = "Platform Operator",
): { title: string; description: string; updatedCount: number } {
  const state = readRaw();
  const nowIso = new Date().toISOString();
  const nonDefaultCount = state.currencies.filter((c) => !c.isDefault).length;
  const currencies = state.currencies.map((cur) => {
    if (cur.isDefault) return cur;
    const step = cur.precision === 0 ? 0.1 : 0.002;
    const nextRate = Number((cur.rate + step).toFixed(cur.precision === 0 ? 2 : 4));
    return { ...cur, rate: nextRate };
  });
  writeRaw({ ...state, currencies, lastSyncedAt: nowIso });
  recordAudit({
    actor,
    action: "tax.exchange_rates_refreshed",
    target: "FX Registry",
    severity: "info",
    detail: `Refreshed ${nonDefaultCount} FX pairs against USD at ${nowIso}.`,
  });
  return {
    title: "Exchange rates synced",
    description: `${nonDefaultCount} currency pairs refreshed against USD.`,
    updatedCount: nonDefaultCount,
  };
}

export function toggleCurrency(
  code: string,
  enabled: boolean,
  actor = "Platform Operator",
): { ok: boolean; title: string; description: string } {
  const state = readRaw();
  const idx = state.currencies.findIndex((c) => c.code === code);
  if (idx < 0) {
    return { ok: false, title: "Currency not found", description: `${code} is not in the registry.` };
  }
  if (state.currencies[idx].isDefault && !enabled) {
    return { ok: false, title: "Base currency locked", description: `${code} is the default settlement currency and cannot be disabled.` };
  }
  const updated = { ...state.currencies[idx], enabled };
  const currencies = [...state.currencies.slice(0, idx), updated, ...state.currencies.slice(idx + 1)];
  writeRaw({ ...state, currencies });
  recordAudit({
    actor,
    action: enabled ? "tax.currency_enabled" : "tax.currency_disabled",
    target: code,
    severity: enabled ? "info" : "warning",
    detail: `${code} ${enabled ? "enabled" : "disabled"}.`,
  });
  return {
    ok: true,
    title: enabled ? "Currency enabled" : "Currency disabled",
    description: `${code} ${enabled ? "enabled" : "disabled"}.`,
  };
}

export function addTaxRule(
  input: Omit<TaxRule, "id" | "status">,
  actor = "Platform Operator",
): { title: string; description: string; ok: boolean } {
  const region = input.region.trim();
  const type = input.type.trim();
  if (!region || !type || !Number.isFinite(input.rate) || input.rate < 0 || input.rate > 100) {
    return { ok: false, title: "Validation failed", description: "Provide region, tax type, and a rate between 0% and 100%." };
  }
  const state = readRaw();
  if (
    state.taxRules.some(
      (r) => r.region.toLowerCase() === region.toLowerCase() && r.type.toLowerCase() === type.toLowerCase(),
    )
  ) {
    return { ok: false, title: "Duplicate tax rule", description: `${region} (${type}) already exists in the tax schedule.` };
  }
  const created: TaxRule = {
    id: `tax-${String(state.taxRules.length + 1).padStart(3, "0")}-${Date.now().toString(36).slice(-3)}`,
    region,
    type,
    rate: Number(input.rate.toFixed(2)),
    inclusive: input.inclusive,
    appliesTo: input.appliesTo.trim() || "All subscription plans",
    status: "active",
  };
  writeRaw({ ...state, taxRules: [created, ...state.taxRules] });
  recordAudit({
    actor,
    action: "tax.rule_created",
    target: created.id,
    severity: "info",
    detail: `Created ${created.region} ${created.type} (${created.rate}%, ${created.inclusive ? "inclusive" : "exclusive"}).`,
  });
  return { ok: true, title: "Tax rule created", description: `${created.region} ${created.type} (${created.rate}%) added.` };
}

export function saveTaxRule(
  rule: TaxRule,
  actor = "Platform Operator",
): { ok: boolean; title: string; description: string } {
  const state = readRaw();
  const idx = state.taxRules.findIndex((r) => r.id === rule.id);
  if (idx < 0) {
    return { ok: false, title: "Rule not found", description: `Tax rule for ${rule.region} was not found.` };
  }
  const updated = { ...rule };
  const taxRules = [...state.taxRules.slice(0, idx), updated, ...state.taxRules.slice(idx + 1)];
  writeRaw({ ...state, taxRules });
  recordAudit({
    actor,
    action: "tax.rule_saved",
    target: rule.id,
    severity: "warning",
    detail: `${rule.region} ${rule.type}: ${rule.rate}% ${rule.inclusive ? "inclusive" : "exclusive"}.`,
  });
  return { ok: true, title: "Tax rule saved", description: `${rule.region} ${rule.type} updated to ${rule.rate}%.` };
}

export function toggleTaxRule(
  ruleId: string,
  status: "active" | "disabled",
  actor = "Platform Operator",
): { ok: boolean; title: string; description: string } {
  const state = readRaw();
  const idx = state.taxRules.findIndex((r) => r.id === ruleId);
  if (idx < 0) {
    return { ok: false, title: "Rule not found", description: `Tax rule ${ruleId} was not found.` };
  }
  const updated = { ...state.taxRules[idx], status };
  const taxRules = [...state.taxRules.slice(0, idx), updated, ...state.taxRules.slice(idx + 1)];
  writeRaw({ ...state, taxRules });
  recordAudit({
    actor,
    action: status === "active" ? "tax.rule_enabled" : "tax.rule_disabled",
    target: ruleId,
    severity: status === "active" ? "info" : "warning",
    detail: `${updated.region} ${updated.type} ${status}.`,
  });
  return {
    ok: true,
    title: status === "active" ? "Tax rule enabled" : "Tax rule disabled",
    description: `${updated.region} ${updated.type} ${status}.`,
  };
}

export function deleteTaxRule(
  ruleId: string,
  actor = "Platform Operator",
): { ok: boolean; title: string; description: string } {
  const state = readRaw();
  const target = state.taxRules.find((r) => r.id === ruleId);
  if (!target) {
    return { ok: false, title: "Rule not found", description: `Tax rule ${ruleId} was not found.` };
  }
  writeRaw({ ...state, taxRules: state.taxRules.filter((r) => r.id !== ruleId) });
  recordAudit({
    actor,
    action: "tax.rule_deleted",
    target: ruleId,
    severity: "warning",
    detail: `Deleted tax rule ${target.region} ${target.type} (${target.rate}%).`,
  });
  return { ok: true, title: "Tax rule deleted", description: `Removed ${target.region} ${target.type}.` };
}
