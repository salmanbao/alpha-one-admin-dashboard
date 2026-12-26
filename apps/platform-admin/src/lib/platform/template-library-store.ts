"use client";

/**
 * Persisted Shared Template Library store (Pillar 6).
 * Fixes imp-3 missing {{promo_code}} variable declaration when promoted,
 * persists creates/publishes/deprecations/promotions, and records audits.
 */

import { useMemo, useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";

const STORAGE_KEY = "pfaas:platform-admin:shared-template-library:v1";

export type SharedTemplateStatus = "Published" | "Draft" | "Deprecated";
export type SharedTemplateCategory = "Lifecycle" | "Campaign" | "Transactional" | "Digest";

export interface SharedTemplateVariable {
  variable: string;
  description: string;
  example: string;
}

export interface SharedTemplateRecord {
  id: string;
  name: string;
  category: SharedTemplateCategory;
  locales: string[];
  status: SharedTemplateStatus;
  adopters: Array<{ tenant: string; since: string }>;
  updated: string;
  version: number;
  content: Record<string, string>;
  variables: SharedTemplateVariable[];
  changelog: Array<{ version: number; note: string; at: string }>;
  successor?: string;
  importedFrom?: { tenant: string; author: string };
}

export interface EligibleTenantTemplate {
  id: string;
  name: string;
  tenant: string;
  author: string;
  category: SharedTemplateCategory;
  locales: string[];
  snippet: string;
}

export const ELIGIBLE_TENANT_TEMPLATES: EligibleTenantTemplate[] = [
  { id: "imp-1", name: "Prop Onboarding Drip", tenant: "Alpha Capital", author: "R. Okafor", category: "Lifecycle", locales: ["en", "de"], snippet: "Day 1–5 onboarding for new funded traders, {{firm_name}} branded." },
  { id: "imp-2", name: "KYC Reminder (3-step)", tenant: "Beta Trading", author: "S. Marchetti", category: "Lifecycle", locales: ["en"], snippet: "Document reminder ladder with compliance copy and {{currency}} payout hints." },
  { id: "imp-3", name: "Win-back Flash Sale", tenant: "Gamma Futures", author: "J. Park", category: "Campaign", locales: ["en", "es"], snippet: "48h re-engagement offer for lapsed traders with {{promo_code}}." },
];

const KNOWN_VAR_META: Record<string, { description: string; example: string }> = {
  "{{firm_name}}": { description: "Tenant trading firm name (terminology key)", example: "Alpha Capital" },
  "{{currency}}": { description: "Display currency ISO code (terminology key)", example: "USD" },
  "{{promo_code}}": { description: "Per-tenant discount code", example: "WINBACK20" },
  "{{trader_name}}": { description: "Trader full name", example: "Elena Rostova" },
  "{{amount}}": { description: "Formatted payout or balance amount", example: "$4,250.00" },
};

export function extractTemplateVariables(content: Record<string, string>): SharedTemplateVariable[] {
  const found = new Set<string>();
  const re = /\{\{[a-zA-Z0-9_]+\}\}/g;
  for (const body of Object.values(content)) {
    const matches = body.match(re) ?? [];
    for (const m of matches) found.add(m);
  }
  return Array.from(found).map((variable) => ({
    variable,
    description: KNOWN_VAR_META[variable]?.description ?? `Template variable ${variable}`,
    example: KNOWN_VAR_META[variable]?.example ?? "value",
  }));
}

const SEED_TEMPLATES: SharedTemplateRecord[] = [
  {
    id: "tpl-welcome",
    name: "Funded Trader Welcome",
    category: "Lifecycle",
    locales: ["en", "de", "es"],
    status: "Published",
    adopters: [
      { tenant: "Alpha Capital", since: "2026-08-12" },
      { tenant: "Beta Trading", since: "2026-09-02" },
      { tenant: "Gamma Futures", since: "2026-10-14" },
    ],
    updated: "2026-11-12",
    version: 3,
    content: {
      en: "Welcome to {{firm_name}}, {{trader_name}}! Your funded allocation is active in {{currency}}.",
      de: "Willkommen bei {{firm_name}}, {{trader_name}}! Ihr Konto ist in {{currency}} aktiv.",
      es: "Bienvenido a {{firm_name}}, {{trader_name}}. Tu cuenta está activa en {{currency}}.",
    },
    variables: extractTemplateVariables({
      en: "Welcome to {{firm_name}}, {{trader_name}}! Your funded allocation is active in {{currency}}.",
    }),
    changelog: [
      { version: 3, note: "Added Spanish locale and terminology checks.", at: "2026-11-12" },
      { version: 2, note: "Added currency terminology variable.", at: "2026-09-20" },
    ],
  },
  {
    id: "tpl-payout",
    name: "Payout Settlement Receipt",
    category: "Transactional",
    locales: ["en", "fr"],
    status: "Published",
    adopters: [
      { tenant: "Alpha Capital", since: "2026-07-04" },
      { tenant: "Beta Trading", since: "2026-08-19" },
    ],
    updated: "2026-10-30",
    version: 2,
    content: {
      en: "{{firm_name}} settled your payout of {{amount}} {{currency}}. Thank you for trading with us.",
      fr: "{{firm_name}} a versé votre paiement de {{amount}} {{currency}}.",
    },
    variables: extractTemplateVariables({
      en: "{{firm_name}} settled your payout of {{amount}} {{currency}}.",
    }),
    changelog: [{ version: 2, note: "Clarified settlement reference copy.", at: "2026-10-30" }],
  },
  {
    id: "tpl-bf",
    name: "Campaign: Black Friday Teaser",
    category: "Campaign",
    locales: ["en", "es"],
    status: "Draft",
    adopters: [],
    updated: "2026-11-06",
    version: 1,
    content: {
      en: "{{firm_name}} Black Friday: {{promo_code}} unlocks 40% off any challenge — priced in {{currency}}. Ends 30 Nov.",
      es: "Black Friday en {{firm_name}}: {{promo_code}} aplica 40% de descuento en cualquier reto — precios en {{currency}}. Termina el 30 nov.",
    },
    variables: [
      { variable: "{{firm_name}}", description: "Tenant trading firm name (terminology key)", example: "Alpha Capital" },
      { variable: "{{currency}}", description: "Display currency ISO code (terminology key)", example: "USD" },
      { variable: "{{promo_code}}", description: "Per-tenant discount code", example: "BF40" },
    ],
    changelog: [],
  },
  {
    id: "tpl-legacy",
    name: "Legacy Monthly Newsletter",
    category: "Digest",
    locales: ["en"],
    status: "Deprecated",
    adopters: [{ tenant: "Gamma Futures", since: "2025-11-10" }],
    updated: "2026-05-01",
    version: 4,
    content: {
      en: "{{firm_name}} monthly recap — view live performance in your portal.",
    },
    variables: extractTemplateVariables({ en: "{{firm_name}} monthly recap." }),
    changelog: [{ version: 4, note: "Deprecated in favor of Funded Trader Welcome.", at: "2026-05-01" }],
    successor: "tpl-welcome",
  },
];

function readRaw(): SharedTemplateRecord[] {
  if (typeof window === "undefined") return SEED_TEMPLATES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED_TEMPLATES;
    const parsed = JSON.parse(raw) as SharedTemplateRecord[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    /* ignore */
  }
  return SEED_TEMPLATES;
}

function writeRaw(next: SharedTemplateRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  notify();
}

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  if (typeof window !== "undefined") {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) cb();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    listeners.delete(cb);
  };
}

export function useSharedTemplates(): SharedTemplateRecord[] {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readRaw()),
    () => JSON.stringify(SEED_TEMPLATES),
  );
  return useMemo(() => {
    try {
      return JSON.parse(snapshot) as SharedTemplateRecord[];
    } catch {
      return SEED_TEMPLATES;
    }
  }, [snapshot]);
}

export function saveSharedTemplate(
  tpl: SharedTemplateRecord,
  actor = "operator",
  note?: string,
): SharedTemplateRecord {
  const list = readRaw();
  const normalized: SharedTemplateRecord = {
    ...tpl,
    variables: extractTemplateVariables(tpl.content),
    updated: new Date().toISOString().slice(0, 10),
  };
  const exists = list.some((t) => t.id === tpl.id);
  writeRaw(exists ? list.map((t) => (t.id === tpl.id ? normalized : t)) : [normalized, ...list]);
  recordAudit({
    actor,
    action: exists ? "template.library_updated" : "template.library_created",
    target: normalized.id,
    severity: "info",
    detail: `${exists ? "Updated" : "Created"} shared template "${normalized.name}" (v${normalized.version})${note ? ` · ${note}` : ""}`,
  });
  return normalized;
}

export function setSharedTemplateStatus(
  id: string,
  status: SharedTemplateStatus,
  actor = "operator",
  successor?: string,
): SharedTemplateRecord | undefined {
  const list = readRaw();
  const target = list.find((t) => t.id === id);
  if (!target) return undefined;
  const updated: SharedTemplateRecord = {
    ...target,
    status,
    ...(successor !== undefined ? { successor } : {}),
    updated: new Date().toISOString().slice(0, 10),
    changelog: [
      { version: target.version, note: `Status set to ${status}`, at: new Date().toISOString().slice(0, 10) },
      ...target.changelog,
    ],
  };
  writeRaw(list.map((t) => (t.id === id ? updated : t)));
  recordAudit({
    actor,
    action: `template.library_${status.toLowerCase()}`,
    target: id,
    severity: status === "Deprecated" ? "warning" : "info",
    detail: `Set shared template "${target.name}" to ${status}`,
  });
  return updated;
}

export function promoteTenantTemplate(
  imp: EligibleTenantTemplate,
  actor = "operator",
): SharedTemplateRecord {
  const content: Record<string, string> = {};
  for (const loc of imp.locales) content[loc] = imp.snippet;
  const variables = extractTemplateVariables(content);
  const rec: SharedTemplateRecord = {
    id: `tpl-${Date.now().toString(36)}`,
    name: imp.name,
    category: imp.category,
    locales: imp.locales,
    status: "Draft",
    adopters: [{ tenant: imp.tenant, since: new Date().toISOString().slice(0, 10) }],
    updated: new Date().toISOString().slice(0, 10),
    version: 1,
    content,
    variables,
    changelog: [{ version: 1, note: `Promoted from ${imp.tenant} (${imp.author})`, at: new Date().toISOString().slice(0, 10) }],
    importedFrom: { tenant: imp.tenant, author: imp.author },
  };
  return saveSharedTemplate(rec, actor, `Promoted from ${imp.tenant}`);
}
