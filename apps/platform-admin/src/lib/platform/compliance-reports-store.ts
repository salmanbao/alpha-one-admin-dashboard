"use client";

/**
 * R13 P1-1 — Compliance Reports store.
 *
 * Report generation, schedule creation, download, run-now, enable/disable
 * and regenerate all fired demo toasts over an inline array, so a report
 * an operator generated evaporated on reload. Each operation now has a
 * persisted write path plus an audit row, matching the proven pattern used
 * by feature-flags / deployments / incidents.
 *
 * Pattern: singleton state + listener set + version hook, persisted to
 * localStorage under a single key.
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { sha256Hex } from "@/modules/super-admin/bundle-utils";

export type ReportType = "soc2" | "gdpr" | "pci" | "hipaa" | "custom";
export type ReportStatus = "completed" | "generating" | "scheduled" | "failed";

export interface ComplianceReport {
  id: string;
  name: string;
  type: ReportType;
  period: string;
  status: ReportStatus;
  generatedAt: string | null;
  fileSize: string | null;
  checksum?: string;
  sections: string[];
  schedule: string | null;
}

export interface ComplianceSchedule {
  id: string;
  name: string;
  type: ReportType;
  frequency: string;
  nextRun: string;
  enabled: boolean;
  delivery: string;
}

interface ComplianceState {
  reports: ComplianceReport[];
  schedules: ComplianceSchedule[];
}

const STORAGE_KEY = "pfaas:platform-admin:compliance-reports";

const SEED_REPORTS: ComplianceReport[] = [
  { id: "rpt-001", name: "SOC2 Type II — Q4 2026", type: "soc2", period: "2026-07-01 to 2026-09-30", status: "completed", generatedAt: "2026-10-01T10:00:00Z", fileSize: "2.4 MB", sections: ["Access Controls", "Availability", "Confidentiality", "Security"], schedule: null },
  { id: "rpt-002", name: "GDPR Data Processing — Oct 2026", type: "gdpr", period: "2026-10-01 to 2026-10-31", status: "generating", generatedAt: null, fileSize: null, sections: ["Data Inventory", "Processing Activities", "Third Country Transfers"], schedule: null },
  { id: "rpt-003", name: "PCI DSS — Monthly Compliance", type: "pci", period: "2026-10-01 to 2026-10-31", status: "scheduled", generatedAt: null, fileSize: null, sections: ["Network Security", "Access Control", "Monitoring"], schedule: "Monthly, 1st day 02:00 UTC" },
  { id: "rpt-004", name: "Internal Audit — Security Controls", type: "custom", period: "2026-09-01 to 2026-09-30", status: "completed", generatedAt: "2026-10-01T14:30:00Z", fileSize: "1.8 MB", sections: ["Authentication", "Authorization", "Encryption", "Logging"], schedule: null },
  { id: "rpt-005", name: "SOC2 Type II — Q3 2026", type: "soc2", period: "2026-04-01 to 2026-06-30", status: "completed", generatedAt: "2026-07-01T10:00:00Z", fileSize: "2.3 MB", sections: ["Access Controls", "Availability", "Confidentiality", "Security"], schedule: null },
  { id: "rpt-006", name: "GDPR Data Processing — Sep 2026", type: "gdpr", period: "2026-09-01 to 2026-09-30", status: "completed", generatedAt: "2026-10-01T09:00:00Z", fileSize: "890 KB", sections: ["Data Inventory", "Processing Activities"], schedule: null },
];

const SEED_SCHEDULES: ComplianceSchedule[] = [
  { id: "sch-001", name: "Monthly PCI DSS", type: "pci", frequency: "Monthly", nextRun: "2026-11-01T02:00:00Z", enabled: true, delivery: "Email to compliance@" },
  { id: "sch-002", name: "Quarterly SOC2", type: "soc2", frequency: "Quarterly", nextRun: "2027-01-01T02:00:00Z", enabled: true, delivery: "Email + S3 Archive" },
  { id: "sch-003", name: "GDPR Monthly", type: "gdpr", frequency: "Monthly", nextRun: "2026-11-01T03:00:00Z", enabled: false, delivery: "Email to dpo@" },
];

function load(): ComplianceState {
  if (typeof window === "undefined") return { reports: SEED_REPORTS, schedules: SEED_SCHEDULES };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { reports: SEED_REPORTS, schedules: SEED_SCHEDULES };
    const parsed = JSON.parse(raw);
    return {
      reports: Array.isArray(parsed?.reports) ? parsed.reports : SEED_REPORTS,
      schedules: Array.isArray(parsed?.schedules) ? parsed.schedules : SEED_SCHEDULES,
    };
  } catch {
    return { reports: SEED_REPORTS, schedules: SEED_SCHEDULES };
  }
}

function persist(next: ComplianceState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* quota — state stays in memory for this session */
  }
}

let state: ComplianceState = load();

function commit(next: ComplianceState) {
  state = next;
  persist(state);
  emit();
}

export function listReports(): ComplianceReport[] {
  return state.reports;
}

export function listComplianceSchedules(): ComplianceSchedule[] {
  return state.schedules;
}

const TYPE_LABEL: Record<ReportType, string> = {
  soc2: "SOC2",
  gdpr: "GDPR",
  pci: "PCI DSS",
  hipaa: "HIPAA",
  custom: "Custom",
};

function computeNextRunIso(frequency: string, baseDate = new Date()): string {
  const d = new Date(baseDate.getTime());
  const f = frequency.toLowerCase();
  if (f.includes("daily")) d.setUTCDate(d.getUTCDate() + 1);
  else if (f.includes("weekly")) d.setUTCDate(d.getUTCDate() + 7);
  else if (f.includes("quarter")) d.setUTCMonth(d.getUTCMonth() + 3);
  else if (f.includes("annual") || f.includes("year")) d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString();
}

/**
 * Generate a report immediately (persists as completed with SHA-256 checksum + audits).
 */
export function generateReport(
  input: { type: ReportType; period: string; sections: string[] },
  actor = "operator",
): ComplianceReport {
  const sections = input.sections.length > 0 ? input.sections : ["Security"];
  const nowIso = new Date().toISOString();
  const id = `rpt-${Date.now().toString(36)}`;
  const checksum = sha256Hex(`${id}|${input.type}|${input.period}|${sections.join(",")}|${nowIso}`);
  const sizeKb = 480 + sections.length * 340;
  const fileSize = sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
  const report: ComplianceReport = {
    id,
    name: `${TYPE_LABEL[input.type]} — ${input.period.split(" to ")[0]}`,
    type: input.type,
    period: input.period,
    status: "completed",
    generatedAt: nowIso,
    fileSize,
    checksum,
    sections,
    schedule: null,
  };
  commit({ ...state, reports: [report, ...state.reports] });
  recordAudit({
    actor,
    action: "compliance.report_generate",
    target: report.id,
    detail: `Generated ${TYPE_LABEL[input.type]} report for ${input.period} — ${sections.length} section(s), sha256:${checksum.slice(0, 12)}…`,
    severity: "info",
  });
  return report;
}

/** Record a download of a completed report (persists an audit row). */
export function downloadReport(id: string, actor = "operator"): ComplianceReport | undefined {
  const target = state.reports.find((r) => r.id === id);
  if (!target || target.status !== "completed") return undefined;
  recordAudit({
    actor,
    action: "compliance.report_download",
    target: id,
    detail: `Downloaded "${target.name}" (${target.fileSize ?? "unknown size"})`,
    severity: "info",
  });
  return target;
}

/** Re-run a report (materializes completed snapshot + checksum + audits). */
export function runReport(id: string, actor = "operator"): ComplianceReport | undefined {
  const target = state.reports.find((r) => r.id === id);
  if (!target) return undefined;
  const nowIso = new Date().toISOString();
  const checksum = sha256Hex(`${target.id}|${target.type}|${target.period}|${nowIso}`);
  const sizeKb = 480 + target.sections.length * 340;
  const fileSize = sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
  const next: ComplianceReport = {
    ...target,
    status: "completed",
    generatedAt: nowIso,
    fileSize,
    checksum,
  };
  commit({ ...state, reports: state.reports.map((r) => (r.id === id ? next : r)) });
  recordAudit({
    actor,
    action: "compliance.report_run",
    target: id,
    detail: `Re-generated "${target.name}" (sha256:${checksum.slice(0, 12)}…)`,
    severity: "info",
  });
  return next;
}

/** Create an automated schedule (persists + audits). */
export function addSchedule(
  input: { name: string; type: ReportType; frequency: string; nextRun: string; delivery: string },
  actor = "operator",
): ComplianceSchedule {
  const schedule: ComplianceSchedule = {
    id: `sch-${Date.now().toString(36)}`,
    name: input.name,
    type: input.type,
    frequency: input.frequency,
    nextRun: input.nextRun,
    enabled: true,
    delivery: input.delivery,
  };
  commit({ ...state, schedules: [...state.schedules, schedule] });
  recordAudit({
    actor,
    action: "compliance.schedule_create",
    target: schedule.id,
    detail: `Created schedule "${schedule.name}" (${schedule.frequency}) → ${schedule.delivery}`,
    severity: "info",
  });
  return schedule;
}

/** Update an existing schedule (persists + audits). */
export function updateSchedule(
  id: string,
  patch: Partial<Pick<ComplianceSchedule, "name" | "type" | "frequency" | "delivery" | "nextRun">>,
  actor = "operator",
): ComplianceSchedule | undefined {
  const target = state.schedules.find((s) => s.id === id);
  if (!target) return undefined;
  const next: ComplianceSchedule = { ...target, ...patch };
  commit({ ...state, schedules: state.schedules.map((s) => (s.id === id ? next : s)) });
  recordAudit({
    actor,
    action: "compliance.schedule_update",
    target: id,
    detail: `Updated schedule "${next.name}" (${next.frequency})`,
    severity: "info",
  });
  return next;
}

/** Delete a schedule (persists + audits). */
export function deleteSchedule(id: string, actor = "operator"): boolean {
  const target = state.schedules.find((s) => s.id === id);
  if (!target) return false;
  commit({ ...state, schedules: state.schedules.filter((s) => s.id !== id) });
  recordAudit({
    actor,
    action: "compliance.schedule_delete",
    target: id,
    detail: `Deleted schedule "${target.name}"`,
    severity: "warning",
  });
  return true;
}

/** Enable/disable a schedule (persists + audits). */
export function toggleSchedule(id: string, actor = "operator"): ComplianceSchedule | undefined {
  const target = state.schedules.find((s) => s.id === id);
  if (!target) return undefined;
  const next: ComplianceSchedule = { ...target, enabled: !target.enabled };
  commit({ ...state, schedules: state.schedules.map((s) => (s.id === id ? next : s)) });
  recordAudit({
    actor,
    action: `compliance.schedule_${next.enabled ? "enable" : "disable"}`,
    target: id,
    detail: `Schedule "${target.name}" ${next.enabled ? "enabled" : "disabled"}`,
    severity: next.enabled ? "info" : "warning",
  });
  return next;
}

/** Run a schedule immediately — materializes a completed report and advances nextRun. */
export function runScheduleNow(id: string, actor = "operator"): ComplianceReport | undefined {
  const target = state.schedules.find((s) => s.id === id);
  if (!target) return undefined;
  const now = new Date();
  const start = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const end = now.toISOString().slice(0, 10);
  const checksum = sha256Hex(`${target.id}|${target.type}|${now.toISOString()}`);
  const report: ComplianceReport = {
    id: `rpt-${Date.now().toString(36)}`,
    name: `${target.name} — Out-of-cycle (${end})`,
    type: target.type,
    period: `${start} to ${end}`,
    status: "completed",
    generatedAt: now.toISOString(),
    fileSize: "1.4 MB",
    checksum,
    sections: ["Access Controls", "Monitoring", "Evidence Attestation"],
    schedule: `${target.frequency} (${target.delivery})`,
  };
  const nextRun = computeNextRunIso(target.frequency, now);
  commit({
    reports: [report, ...state.reports],
    schedules: state.schedules.map((s) => (s.id === id ? { ...s, nextRun } : s)),
  });
  recordAudit({
    actor,
    action: "compliance.schedule_run",
    target: id,
    detail: `Ran schedule "${target.name}" out of cycle — produced report ${report.id}`,
    severity: "info",
  });
  return report;
}

/* ------------------------------------------------------------------ */

const listeners = new Set<() => void>();
let version = 0;
let storageBound = false;
function bindStorage() {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      state = load();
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

/** Subscribe the calling component to compliance-report mutations. */
export function useComplianceVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}
