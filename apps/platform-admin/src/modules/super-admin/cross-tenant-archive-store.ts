"use client";
/**
 * R2-11 — Cross-Tenant Message Archive / e-Discovery store (round-3 uplift).
 *
 * Replaces the narrated "export bundle (dummy)" toasts (R3-F05) with sealed
 * export bundle generation: a bundle ID, a deterministic SHA-256 seal over
 * the case label + sorted message scope, and real downloadable content
 * (PDF evidence book or JSON manifest) carrying consent-receipt refs (N10),
 * campaign approval trails (N6) and hold state. Case folders persist their
 * last seal so a reviewer can see what was handed over and re-export to the
 * same seal.
 *
 * Service contract:
 *  • listMessages / getMessage — archive corpus (tenant + text filters)
 *  • createCase / listCases / getCase — case folders with seal history
 *  • exportSelection / exportCaseBundle — sealed bundles (pdf | manifest)
 */
import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { readTenants } from "@/lib/platform/tenant-store";
import { sha256Hex, buildPdf } from "./bundle-utils";

export interface ArchivedMsg {
  id: string; tenant: string; channel: string; to: string; campaign: string;
  status: string; snapshot: string; sentAt: string; legalHold: boolean;
  /** Consent receipt reference (N10) shipped inside every bundle. */
  consentRef: string;
  /** Campaign approval trail reference (N6) shipped inside every bundle. */
  approvalRef: string;
  /** Rendered snapshot text (the evidence body). */
  body: string;
}

const CANONICAL_TENANTS = ["Alpha Capital", "Beta Trading", "Gamma Futures", "Delta Equities"];

/**
 * R13 TM-17 — source the tenant filter from the live roster instead of
 * a hard-coded three-name list, so new tenants are visible to eDiscovery.
 */
function liveTenantNames(): string[] {
  try {
    const tenants = readTenants();
    const names = tenants.filter((t) => t.id !== "platform").map((t) => t.name);
    return names.length > 0 ? names : CANONICAL_TENANTS;
  } catch {
    return CANONICAL_TENANTS;
  }
}

const ARCHIVE_BASE_MS = Date.UTC(2026, 11, 25, 9, 0, 0);

const MSGS: ArchivedMsg[] = Array.from({ length: 30 }, (_, i) => {
  const tenant = CANONICAL_TENANTS[i % CANONICAL_TENANTS.length];
  const campaign = ["Q4 Scale", "Win-back"][i % 2];
  return {
    id: `xt-${100 + i}`,
    tenant,
    channel: ["email", "sms", "push"][i % 3],
    to: `u${i}@ex.com`,
    campaign,
    status: i % 5 === 0 ? "bounced" : "delivered",
    snapshot: `snp-${100 + i}`,
    sentAt: new Date(ARCHIVE_BASE_MS - i * 7_200_000).toISOString(),
    legalHold: i === 4 || i === 11,
    consentRef: `rcpt-xt-${100 + i}`,
    approvalRef: `appr-${campaign.toLowerCase().replace(/\s+/g, "-")}-v${(i % 3) + 1}`,
    body: `Exact rendered content for ${tenant} — ${campaign} (${["email", "sms", "push"][i % 3]} to u${i}@ex.com), snapshot snp-${100 + i}.`,
  };
});

export function listMessages(filter: {
  tenant?: string;
  text?: string;
  channel?: string;
  legalHoldOnly?: boolean;
} = {}): ArchivedMsg[] {
  const t = (filter.text ?? "").trim().toLowerCase();
  return MSGS.filter(
    (m) =>
      (!filter.tenant || m.tenant === filter.tenant) &&
      (!filter.channel || m.channel === filter.channel) &&
      (!filter.legalHoldOnly || m.legalHold) &&
      (!t || `${m.to} ${m.campaign} ${m.tenant} ${m.id} ${m.body}`.toLowerCase().includes(t)),
  );
}

/**
 * R13 TM-17 — returns the list of tenant names available for filtering.
 * Sources from the live roster when possible; falls back to seed names.
 */
export function getTenantFilterOptions(): string[] {
  const live = liveTenantNames();
  // Merge with any tenant names already in the corpus
  const corpusTenants = Array.from(new Set(MSGS.map(m => m.tenant)));
  return Array.from(new Set([...live, ...corpusTenants]));
}
export function getMessage(id: string): ArchivedMsg | undefined { return MSGS.find(m => m.id === id); }

/* ------------------------------------------------------------------ */
/* Case folders                                                        */
/* ------------------------------------------------------------------ */

export interface CaseSeal {
  bundleId: string;
  seal: string;
  format: BundleFormat;
  at: string;
  bytes: number;
}
export interface CaseFolder {
  id: string;
  name: string;
  ids: string[];
  legalHold?: boolean;
  createdAt: string;
  createdBy: string;
  /** Last export of this case — what was handed over, and its seal. */
  sealed?: CaseSeal;
}

/* R13 P1-2 — case folders persist across reloads (they carry seals a
 * reviewer must be able to compare against what was handed over). */
const CASES_STORAGE_KEY = "pfaas:platform-admin:archive-cases";

function loadCases(): CaseFolder[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CASES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CaseFolder[]) : [];
  } catch {
    return [];
  }
}

function saveCases(next: CaseFolder[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CASES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* quota — cases stay in memory for this session */
  }
}

let CASES: CaseFolder[] = loadCases();

export function listCases(): CaseFolder[] { return CASES; }
export function getCase(id: string): CaseFolder | undefined { return CASES.find(c => c.id === id); }

export function createCase(
  name: string,
  ids: string[],
  actor = "operator",
  legalHold = true,
): CaseFolder | null {
  const cleanName = name.trim();
  const cleanIds = Array.from(new Set(ids)).sort();
  if (!cleanName || cleanIds.length === 0) return null;
  const rec: CaseFolder = {
    id: `case-${CASES.length + 1}-${Date.now().toString(36)}`,
    name: cleanName,
    ids: cleanIds,
    legalHold,
    createdAt: new Date().toISOString(),
    createdBy: actor,
  };
  CASES = [rec, ...CASES];
  saveCases(CASES);
  recordAudit({
    actor,
    action: "archive.case.create",
    target: cleanName,
    detail: `e-discovery case folder "${cleanName}" created with ${cleanIds.length} message(s)${legalHold ? " under legal hold" : ""}`,
    severity: "info",
  });
  emit();
  return rec;
}

export function toggleCaseLegalHold(caseId: string, actor = "operator"): CaseFolder | undefined {
  const existing = getCase(caseId);
  if (!existing) return undefined;
  const nextHold = !(existing.legalHold ?? false);
  const updated: CaseFolder = { ...existing, legalHold: nextHold };
  CASES = CASES.map((c) => (c.id === caseId ? updated : c));
  saveCases(CASES);
  recordAudit({
    actor,
    action: nextHold ? "archive.case.hold_enabled" : "archive.case.hold_released",
    target: existing.name,
    severity: nextHold ? "warning" : "critical",
    detail: `${nextHold ? "Enabled" : "Released"} legal hold on e-discovery case "${existing.name}" (${existing.ids.length} message(s))`,
  });
  emit();
  return updated;
}

export function deleteCase(caseId: string, actor = "operator"): boolean {
  const existing = getCase(caseId);
  if (!existing) return false;
  CASES = CASES.filter((c) => c.id !== caseId);
  saveCases(CASES);
  recordAudit({
    actor,
    action: "archive.case.delete",
    target: existing.name,
    severity: "warning",
    detail: `Removed e-discovery case folder "${existing.name}"`,
  });
  emit();
  return true;
}

export function isMessageUnderLegalHold(msg: ArchivedMsg, cases = CASES): boolean {
  return msg.legalHold || cases.some((c) => c.legalHold && c.ids.includes(msg.id));
}

/* ------------------------------------------------------------------ */
/* Sealed export bundles                                               */
/* ------------------------------------------------------------------ */

export type BundleFormat = "pdf" | "manifest";

export interface BundleResult {
  ok: boolean;
  bundleId: string;
  /** SHA-256 over the canonical scope (label + sorted ids) — deterministic. */
  seal: string;
  filename: string;
  mime: string;
  content: string;
  count: number;
  generatedAt: string;
}

/**
 * Deterministic scope digest: same label + same message set ⇒ same seal,
 * so a re-export can be compared byte-for-byte against what was handed
 * over (timestamps live outside the sealed scope).
 */
function sealScope(label: string, msgs: ArchivedMsg[]): string {
  const canonical = `${label}\n${[...msgs].sort((a, b) => a.id.localeCompare(b.id)).map(m => m.id).join("\n")}`;
  return sha256Hex(canonical);
}

function manifestJson(label: string, bundleId: string, seal: string, msgs: ArchivedMsg[], generatedAt: string): string {
  return JSON.stringify({
    bundleId,
    kind: "cross-tenant-e-discovery",
    label,
    generatedAt,
    sealAlgorithm: "sha256",
    seal,
    deterministic: "seal covers label + sorted message ids only — re-exporting the same scope reproduces it",
    messageCount: msgs.length,
    tenants: [...new Set(msgs.map(m => m.tenant))].sort(),
    messages: [...msgs].sort((a, b) => a.id.localeCompare(b.id)).map(m => ({
      id: m.id, tenant: m.tenant, channel: m.channel, recipient: m.to,
      campaign: m.campaign, status: m.status, sentAt: m.sentAt, snapshot: m.snapshot,
      consentReceipt: m.consentRef, approvalTrail: m.approvalRef, legalHold: m.legalHold,
    })),
    notice: "Access audit-logged; tenant-side purge is blocked while a message is under legal hold.",
  }, null, 2);
}

function bundlePdf(label: string, bundleId: string, seal: string, msgs: ArchivedMsg[], generatedAt: string): string {
  const lines: string[] = [
    `Bundle ID:   ${bundleId}`,
    `Scope:       ${label}`,
    `Messages:    ${msgs.length}`,
    `Tenants:     ${[...new Set(msgs.map(m => m.tenant))].sort().join(", ")}`,
    `Seal:        sha256:${seal}`,
    `Generated:   ${generatedAt}`,
    "",
    "Contents per message: rendered snapshot reference, consent receipt (N10),",
    "campaign approval trail (N6), delivery status and legal-hold state.",
    "",
  ];
  for (const m of [...msgs].sort((a, b) => a.id.localeCompare(b.id))) {
    lines.push(
      "────────────────────────────────────────────",
      `${m.id} — ${m.tenant} · ${m.channel}`,
      `recipient:  ${m.to}   status: ${m.status}`,
      `campaign:   ${m.campaign}   sent: ${new Date(m.sentAt).toUTCString()}`,
      `snapshot:   ${m.snapshot}`,
      `consent:    ${m.consentRef}   approval: ${m.approvalRef}`,
      `hold:       ${m.legalHold ? "LEGAL HOLD — tenant purge blocked" : "no hold"}`,
      `body:       ${m.body}`,
      "",
    );
  }
  lines.push("Seal covers label + sorted message ids (deterministic re-export).");
  return buildPdf(`Cross-tenant e-discovery bundle — ${label}`, lines);
}

/**
 * Build a sealed bundle for an explicit message scope. Pure: no audit, no
 * case mutation — callers (selection export / case export) layer that on.
 */
export function buildBundle(scope: { ids: string[]; label: string }, format: BundleFormat): BundleResult {
  const msgs = scope.ids.map(getMessage).filter((m): m is ArchivedMsg => !!m)
    .sort((a, b) => a.id.localeCompare(b.id));
  const generatedAt = new Date().toISOString();
  const bundleId = `bnd-${Date.now().toString(36)}`;
  if (!msgs.length) return { ok: false, bundleId: "", seal: "", filename: "", mime: "", content: "", count: 0, generatedAt };

  const seal = sealScope(scope.label, msgs);
  const stamp = generatedAt.slice(0, 10);
  const slug = scope.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "scope";
  return format === "manifest"
    ? {
        ok: true, bundleId, seal, count: msgs.length, generatedAt,
        filename: `${slug}-${bundleId}.json`, mime: "application/json",
        content: manifestJson(scope.label, bundleId, seal, msgs, generatedAt),
      }
    : {
        ok: true, bundleId, seal, count: msgs.length, generatedAt,
        filename: `${slug}-${stamp}.pdf`, mime: "application/pdf",
        content: bundlePdf(scope.label, bundleId, seal, msgs, generatedAt),
      };
}

/** Header action: export the current search selection as a sealed bundle. */
export function exportSelection(ids: string[], label: string, format: BundleFormat, actor = "operator"): BundleResult {
  const res = buildBundle({ ids, label }, format);
  if (!res.ok) return res;
  recordAudit({
    actor, action: "archive.bundle.export", target: label,
    detail: `Sealed bundle ${res.bundleId} (${res.count} message(s), ${format}) — sha256:${res.seal.slice(0, 16)}…`,
    severity: "info",
  });
  return res;
}

/** Case-folder export: seals the case and stores the seal on the folder. */
export function exportCaseBundle(caseId: string, format: BundleFormat, actor = "operator"): BundleResult {
  const c = getCase(caseId);
  if (!c) return { ok: false, bundleId: "", seal: "", filename: "", mime: "", content: "", count: 0, generatedAt: new Date().toISOString() };
  const res = buildBundle({ ids: c.ids, label: c.name }, format);
  if (!res.ok) return res;
  CASES = CASES.map(x => x.id === caseId
    ? { ...x, sealed: { bundleId: res.bundleId, seal: res.seal, format, at: res.generatedAt, bytes: res.content.length } }
    : x);
  saveCases(CASES);
  recordAudit({
    actor, action: "archive.case.export", target: c.name,
    detail: `Case bundle ${res.bundleId} (${res.count} message(s), ${format}) sealed sha256:${res.seal.slice(0, 16)}… — deterministic scope "${c.name}"`,
    severity: "info",
  });
  emit();
  return res;
}

/* ------------------------------------------------------------------ */

const listeners = new Set<() => void>();
let version = 0;
let storageBound = false;
function bindStorage() {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === CASES_STORAGE_KEY || e.key === null) {
      CASES = loadCases();
      version += 1;
      listeners.forEach((l) => l());
    }
  });
}
function emit() {
  version += 1;
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void): () => void {
  bindStorage();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribe the calling component to archive-store mutations (cases/seals). */
export function useArchiveStoreVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}
