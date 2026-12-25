"use client";

/**
 * PFaaS Platform — Console Mock Store (docs/21 CON-32/30/07/15)
 *
 * Shared, subscribable mock state for the console's *safety* surfaces —
 * the pieces that must behave like real state across screens:
 *
 *   - Two-operator approval requests (CON-32): initiator → `pending_approval`
 *     → second operator approves within 10 min → executes. Self-approval is
 *     a *structural* denial (403 semantics), not a warning.
 *   - Console sessions (CON-30): concurrent, revocable, 15-min idle copy.
 *   - Impersonation sessions (CON-07): 15-min countdown, renewable, with
 *     an audit trail on start/end/expiry.
 *   - Emergency controls (CON-15/28): halt / relay pause / maintenance /
 *     flag kill-switch state.
 *   - Operator audit trail: every 2FA'd action and approval decision
 *     appends a record (`console.operator_action`,
 *     `console.escalation_approved`, `console.impersonation_*`).
 *
 * Pattern mirrors prop-admin's `live-data.ts`: singleton state + listener
 * set + `useSyncExternalStore`. Pending approvals expire on a 1s sweeper;
 * impersonations auto-end at their deadline.
 */

import { useSyncExternalStore } from "react";
import {
  publishGlobalIncidentBanner,
  readGlobalIncidentBanners,
  resolveGlobalIncidentBanner,
  updatePlatformGovernance,
} from "@pfaas/platform-core";
import type { AuthUser } from "./types";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export interface OperatorRef {
  id: string;
  name: string;
}

export type ApprovalStatus =
  | "pending_approval"
  | "approved"
  | "rejected"
  | "expired"
  | "executed"
  | "unappliable";

export interface ApprovalRequest {
  id: string;
  /** Stable action key, e.g. `tenant.suspend`, `platform.halt`. */
  actionKey: string;
  /** Human label shown to the approver, e.g. "Suspend tenant Alpha Capital". */
  actionLabel: string;
  /** Blast-radius lines — the exact consequences the approver must see. */
  blastRadius: string[];
  /** Operator A. The approval token names A; A can never approve. */
  initiator: OperatorRef;
  tenantId?: string;
  createdAt: number;
  /** 10 minutes per CON-32 §3.5. */
  expiresAt: number;
  status: ApprovalStatus;
  approver?: OperatorRef;
  decidedAt?: number;
  executedAt?: number;
  /**
   * Provenance: "production" means a real operator action; "demo" means a
   * simulated request from the Approval Center demo button. Demo requests
   * must never engage controls or mutate tenant state.
   */
  origin: "production" | "demo";
  /**
   * Staged mutation payload (S-09 / P0-2): the exact change the initiator
   * asked for (role create/update/clone/delete, API-key create/rotate/
   * revoke, staff invite…). Persisted with the request, so the approval
   * bridge applies it from any page — even after a reload — the moment a
   * second operator approves.
   */
  payload?: unknown;
  /** Extra context for the approver's review card (runbook, severity…). */
  detail?: string;
  /** Optional justification captured when a peer rejects or the initiator withdraws. */
  decisionReason?: string;
  /** Structured before-state snapshot for Side-by-Side Maker-Checker diff review. */
  beforeState?: Record<string, unknown>;
  /** Structured after-state snapshot for Side-by-Side Maker-Checker diff review. */
  afterState?: Record<string, unknown>;
}

export type ApprovalDecisionResult =
  | { ok: true; request: ApprovalRequest }
  | {
      ok: false;
      code: "self_approval" | "expired" | "not_found" | "already_decided" | "demo_request";
      message: string;
    };

export interface ConsoleSession {
  id: string;
  device: string;
  browser: string;
  ip: string;
  location: string;
  createdAt: number;
  lastSeenAt: number;
  current: boolean;
}

export interface ImpersonationSession {
  id: string;
  tenantId: string;
  tenantName: string;
  /** S2/F3 — display persona being viewed (never the authorization identity). */
  persona?: { id: string; name: string };
  reason?: string;
  ticketId?: string;
  startedBy: OperatorRef;
  startedAt: number;
  /** 15 minutes per docs/21 CON-07. */
  expiresAt: number;
  renewCount: number;
  endedAt?: number;
  endReason?: "manual" | "expired" | "revoked";
}

export type ControlKey =
  | "platform_halt"
  | "relay_pause"
  | "maintenance_mode"
  | "flag_kill_switches";

export type ControlState = "normal" | "pending_approval" | "engaged";

export interface AuditRecord {
  id: string;
  at: number;
  actor: string;
  /** Event name per docs/21 §4 (`console.*`). */
  action: string;
  target?: string;
  severity: "info" | "warning" | "critical";
  detail?: string;
  /**
   * Tenant scope of the event. Set when the action happened in the context
   * of a specific tenant (lifecycle change, saga, support assist…); omit for
   * platform-wide events. The Platform Audit Log uses this to resolve the
   * tenant badge — including runtime-created tenants.
   */
  tenantId?: string;
}

export interface ConsoleState {
  approvals: ApprovalRequest[];
  sessions: ConsoleSession[];
  /** Live + ended history (`endedAt` set when finished). */
  impersonations: ImpersonationSession[];
  controls: Record<ControlKey, ControlState>;
  audit: AuditRecord[];
}

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

export const APPROVAL_TTL_MS = 10 * 60 * 1000; // CON-32 §3.5 — 10 minutes
export const IMPERSONATION_TTL_MS = 15 * 60 * 1000; // CON-07 — 15 minutes
export const SESSION_IDLE_MIN = 15; // CON-30 — 15-minute idle timeout

const now = () => Date.now();
const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/* ------------------------------------------------------------------ */
/* Initial state                                                       */
/* ------------------------------------------------------------------ */

function seedState(): ConsoleState {
  const t = now();
  return {
    approvals: [
      {
        id: "apr-seed-pending",
        actionKey: "tenant.suspend",
        actionLabel: "Suspend tenant Gamma Futures",
        blastRadius: [
          "All 12 trading accounts stop opening new positions immediately",
          "9 traders lose console access; open positions remain but cannot be closed manually",
          "Payout queue (3 requests, $11,400) freezes until reactivation",
          "Estimated blast radius: $182k monthly volume",
        ],
        initiator: { id: "op-priya", name: "Priya Shah" },
        tenantId: "tenant-gamma",
        createdAt: t - 3 * 60 * 1000,
        expiresAt: t - 3 * 60 * 1000 + APPROVAL_TTL_MS,
        status: "pending_approval",
        origin: "production",
        detail: "Runbook TEN-04 · abuse investigation AB-118",
        beforeState: {
          tenant: "Gamma Futures",
          status: "active",
          tradingEnabled: true,
          payoutQueue: "open",
          activeAccounts: 12,
        },
        afterState: {
          tenant: "Gamma Futures",
          status: "suspended",
          tradingEnabled: false,
          payoutQueue: "frozen",
          activeAccounts: 0,
        },
      },
      {
        id: "apr-seed-pending-contract",
        actionKey: "tenant.contract_override",
        actionLabel: "Override profit-split & MSA terms — Alpha Capital",
        blastRadius: [
          "Trader profit-split ceiling rises from 80% to 90% on funded accounts",
          "Monthly MSA price override adjusts from $10,000 to $8,500 (−15% discount)",
          "API quota doubles from 250,000 to 500,000 calls/day with Enterprise 24x7 SLA",
        ],
        initiator: { id: "op-priya", name: "Priya Shah" },
        tenantId: "tenant-alpha",
        createdAt: t - 2 * 60 * 1000,
        expiresAt: t - 2 * 60 * 1000 + APPROVAL_TTL_MS,
        status: "pending_approval",
        origin: "production",
        detail: "Enterprise renewal MSA-2026-AC · finance sign-off required",
        beforeState: {
          plan: "growth",
          profitSplitCapPct: 80,
          monthlyPriceOverrideUsd: 10000,
          discountPct: 10,
          apiCallsPerDay: 250000,
          supportTier: "priority",
        },
        afterState: {
          plan: "enterprise",
          profitSplitCapPct: 90,
          monthlyPriceOverrideUsd: 8500,
          discountPct: 15,
          apiCallsPerDay: 500000,
          supportTier: "enterprise_24x7",
        },
      },
      {
        id: "apr-seed-approved",
        actionKey: "control.relay_pause",
        actionLabel: "Pause MetaApi relay (eu-west)",
        blastRadius: ["Market data stalls for tenants on eu-west", "Auto-trading bots pause"],
        initiator: { id: "op-alex", name: "Alex Morgan" },
        createdAt: t - 95 * 60 * 1000,
        expiresAt: t - 85 * 60 * 1000,
        status: "executed",
        origin: "production",
        approver: { id: "op-priya", name: "Priya Shah" },
        decidedAt: t - 92 * 60 * 1000,
        executedAt: t - 92 * 60 * 1000,
        beforeState: {
          relayRegion: "eu-west",
          relayState: "streaming",
          orderRoutingEnabled: true,
        },
        afterState: {
          relayRegion: "eu-west",
          relayState: "paused",
          orderRoutingEnabled: false,
        },
      },
      {
        id: "apr-seed-rejected",
        actionKey: "control.flag_kill_switches",
        actionLabel: "Kill-switch: disable challenge_payouts flag fleet-wide",
        blastRadius: ["All tenants' payout automation halts"],
        initiator: { id: "op-marcus", name: "Marcus Webb" },
        createdAt: t - 5 * 60 * 60 * 1000,
        expiresAt: t - 5 * 60 * 60 * 1000 + APPROVAL_TTL_MS,
        status: "rejected",
        origin: "production",
        approver: { id: "op-priya", name: "Priya Shah" },
        decidedAt: t - 4.9 * 60 * 60 * 1000,
        detail: "Rejected — insufficient blast-radius justification",
        beforeState: {
          featureFlag: "challenge_payouts",
          enabled: true,
          rolloutPct: 100,
          scope: "fleet-wide",
        },
        afterState: {
          featureFlag: "challenge_payouts",
          enabled: false,
          rolloutPct: 0,
          scope: "fleet-wide",
        },
      },
    ],
    sessions: [
      {
        id: "sess-current",
        device: "MacBook Pro",
        browser: "Chrome 141 · macOS",
        ip: "203.0.113.24",
        location: "London, UK",
        createdAt: t - 42 * 60 * 1000,
        lastSeenAt: t,
        current: true,
      },
      {
        id: "sess-office",
        device: "ThinkPad X1",
        browser: "Firefox 132 · Windows",
        ip: "198.51.100.7",
        location: "London, UK",
        createdAt: t - 26 * 60 * 60 * 1000,
        lastSeenAt: t - 14 * 60 * 1000,
        current: false,
      },
      {
        id: "sess-mobile",
        device: "iPhone 16",
        browser: "Safari · iOS 19",
        ip: "192.0.2.144",
        location: "Manchester, UK",
        createdAt: t - 3 * 24 * 60 * 60 * 1000,
        lastSeenAt: t - 2 * 24 * 60 * 60 * 1000,
        current: false,
      },
    ],
    impersonations: [],
    controls: {
      platform_halt: "normal",
      relay_pause: "normal",
      maintenance_mode: "normal",
      flag_kill_switches: "normal",
    },
    audit: [
      {
        id: "aud-seed-1",
        at: t - 92 * 60 * 1000,
        actor: "Priya Shah",
        action: "console.escalation_approved",
        target: "control.relay_pause",
        severity: "critical",
        detail: "Two-operator approval satisfied; relay pause executed",
      },
      {
        id: "aud-seed-2",
        at: t - 95 * 60 * 1000,
        actor: "Alex Morgan",
        action: "console.operator_action",
        target: "control.relay_pause",
        severity: "warning",
        detail: "Initiated two-operator approval (2FA verified)",
      },
      {
        id: "aud-seed-3",
        at: t - 4.9 * 60 * 60 * 1000,
        actor: "Priya Shah",
        action: "console.escalation_rejected",
        target: "control.flag_kill_switches",
        severity: "warning",
        detail: "Rejected: insufficient blast-radius justification",
      },
      {
        id: "aud-seed-4",
        at: t - 26 * 60 * 60 * 1000,
        actor: "Alex Morgan",
        action: "console.session_revoked",
        target: "sess-mobile",
        severity: "info",
        detail: "Revoked stale mobile session",
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Store plumbing                                                      */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "pfaas:platform-admin:console-store";
function loadState(): ConsoleState {
  if (typeof window === "undefined") return seedState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedState();
    const parsed = JSON.parse(raw) as ConsoleState;
    if (!parsed || !Array.isArray(parsed.audit)) return seedState();
    const currentNow = now();
    return {
      ...parsed,
      sessions: Array.isArray(parsed.sessions)
        ? parsed.sessions.map((s) => (s.current ? { ...s, lastSeenAt: currentNow } : s))
        : seedState().sessions,
    };
  } catch {
    return seedState();
  }
}
let state: ConsoleState = loadState();
// Stable server snapshot (same reference every call) — required by
// useSyncExternalStore during SSR/hydration.
const SERVER_STATE: ConsoleState = seedState();
const listeners = new Set<() => void>();
let sweeper: ReturnType<typeof setInterval> | null = null;

function emit(next: ConsoleState) {
  state = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  ensureSweeper();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ConsoleState {
  return state;
}

function getServerSnapshot(): ConsoleState {
  return SERVER_STATE;
}

/** 1s sweep: expire pending approvals past their 10-min window and
 *  auto-end impersonations past their 15-min deadline (both audit-logged). */
function ensureSweeper() {
  if (sweeper || typeof window === "undefined") return;
  sweeper = setInterval(() => {
    const t = now();
    let changed = false;
    let approvals = state.approvals;
    let impersonations = state.impersonations;
    let audit = state.audit;
    let controls = state.controls;

    for (const a of approvals) {
      if (a.status === "pending_approval" && a.expiresAt <= t) {
        approvals = approvals.map((x) =>
          x.id === a.id ? { ...x, status: "expired" as const } : x,
        );
        const controlKey = parseControlAction(a.actionKey);
        if (controlKey) {
          controls = { ...controls, [controlKey]: "normal" as const };
          audit = [
            {
              id: uid("aud"),
              at: t,
              actor: "System",
              action: "console.escalation_expired",
              target: a.actionKey,
              severity: "warning",
              detail: `Approval window (10 min) elapsed for "${a.actionLabel}"; control "${controlKey}" returned to normal`,
            },
            ...audit,
          ];
        } else {
          audit = [
            {
              id: uid("aud"),
              at: t,
              actor: "System",
              action: "console.escalation_expired",
              target: a.actionKey,
              severity: "warning",
              detail: `Approval window (10 min) elapsed for "${a.actionLabel}"`,
            },
            ...audit,
          ];
        }
        changed = true;
      }
    }

    for (const imp of impersonations) {
      if (!imp.endedAt && imp.expiresAt <= t) {
        impersonations = impersonations.map((x) =>
          x.id === imp.id
            ? { ...x, endedAt: t, endReason: "expired" as const }
            : x,
        );
        audit = [
          {
            id: uid("aud"),
            at: t,
            actor: imp.startedBy.name,
            action: "console.impersonation_ended",
            target: imp.tenantName,
            severity: "warning",
            detail: "Session auto-ended after the 15-minute deadline",
          },
          ...audit,
        ];
        changed = true;
      }
    }

    if (changed) emit({ ...state, approvals, impersonations, audit });
  }, 1000);
}

function syncControlsToGovernance(
  prevControls: Record<ControlKey, ControlState>,
  nextControls: Record<ControlKey, ControlState>,
  actor: string,
  detail?: string,
) {
  updatePlatformGovernance((g) => ({
    ...g,
    platformHalt: nextControls.platform_halt === "engaged",
    maintenanceMode: nextControls.maintenance_mode === "engaged",
    relayPaused: nextControls.relay_pause === "engaged",
    haltReason:
      nextControls.platform_halt === "engaged"
        ? (detail ?? g.haltReason ?? "Platform Halt engaged by Super-Admin")
        : undefined,
  }));

  if (prevControls.platform_halt !== "engaged" && nextControls.platform_halt === "engaged") {
    publishGlobalIncidentBanner({
      incidentId: "CTRL-PLATFORM-HALT",
      title: "EMERGENCY: Platform Halt Engaged",
      message:
        detail ??
        "Platform Super-Admin engaged an emergency Platform Halt. Trading, evaluations, and payouts are temporarily paused.",
      category: "security",
      severity: "critical",
      target: "all",
      publishedBy: actor,
    });
  } else if (prevControls.platform_halt === "engaged" && nextControls.platform_halt !== "engaged") {
    for (const b of readGlobalIncidentBanners()) {
      if (b.active && b.incidentId === "CTRL-PLATFORM-HALT") {
        resolveGlobalIncidentBanner(b.id);
      }
    }
  }

  if (prevControls.maintenance_mode !== "engaged" && nextControls.maintenance_mode === "engaged") {
    publishGlobalIncidentBanner({
      incidentId: "CTRL-MAINTENANCE-MODE",
      title: "Platform Maintenance Mode Active",
      message:
        detail ??
        "Scheduled platform maintenance is active. Existing trading continues while new purchases and account sign-ups are paused.",
      category: "maintenance",
      severity: "warning",
      target: "all",
      publishedBy: actor,
    });
  } else if (
    prevControls.maintenance_mode === "engaged" &&
    nextControls.maintenance_mode !== "engaged"
  ) {
    for (const b of readGlobalIncidentBanners()) {
      if (b.active && b.incidentId === "CTRL-MAINTENANCE-MODE") {
        resolveGlobalIncidentBanner(b.id);
      }
    }
  }
}

/** Test/demo helper — restore the seeded state. */
export function resetConsoleStore() {
  const prev = state.controls;
  const seeded = seedState();
  emit(seeded);
  syncControlsToGovernance(prev, seeded.controls, "System");
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

function pushAudit(entry: Omit<AuditRecord, "id" | "at">): AuditRecord[] {
  const rec: AuditRecord = { id: uid("aud"), at: now(), ...entry };
  return [rec, ...state.audit];
}

/**
 * Operator A initiates a nuclear-set action (already 2FA-verified at the
 * dialog layer). Returns the `pending_approval` request that operator B
 * must approve within 10 minutes.
 */
export function initiateApproval(input: {
  actionKey: string;
  actionLabel: string;
  blastRadius: string[];
  initiator: OperatorRef;
  tenantId?: string;
  detail?: string;
  /** Staged mutation applied by the approval bridge when approved. */
  payload?: unknown;
  /** Provenance: "production" (default) or "demo". Demo requests never
   *  engage controls or mutate tenant state when approved. */
  origin?: "production" | "demo";
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
}): ApprovalRequest {
  const controlKey = parseControlAction(input.actionKey);
  const t = now();
  const origin = input.origin ?? "production";
  const request: ApprovalRequest = {
    id: uid("apr"),
    actionKey: input.actionKey,
    actionLabel: input.actionLabel,
    blastRadius: input.blastRadius,
    initiator: input.initiator,
    tenantId: input.tenantId,
    createdAt: t,
    expiresAt: t + APPROVAL_TTL_MS,
    status: "pending_approval",
    origin,
    payload: input.payload,
    detail: input.detail,
    beforeState: input.beforeState,
    afterState: input.afterState,
  };
  const nextControls = controlKey && origin === "production"
    ? { ...state.controls, [controlKey]: "pending_approval" as const }
    : state.controls;
  const verifiedClause = input.origin === "demo" ? "" : " (2FA verified)";
  emit({
    ...state,
    approvals: [request, ...state.approvals],
    controls: nextControls,
    audit: pushAudit({
      actor: input.initiator.name,
      action: "console.operator_action",
      target: input.actionKey,
      severity: "warning",
      detail: `Initiated two-operator approval for "${input.actionLabel}"${verifiedClause}`,
    }),
  });
  return request;
}

/**
 * Operator B decides. Called only *after* B's 2FA verifies at the UI
 * layer. Structural CON-32 rule: B must not be A — the approval token
 * names A, so a self-approval returns `self_approval` (403 semantics),
 * never a warning-then-proceed.
 *
 * Additional safety: demo requests (`origin === "demo"`) are refused
 * from engaging controls or writing executed state; the approver must
 * re-initiate a real (production) request instead.
 */
export function decideApproval(
  id: string,
  approver: OperatorRef,
  decision: "approve" | "reject",
  reason?: string,
): ApprovalDecisionResult {
  const request = state.approvals.find((a) => a.id === id);
  if (!request) {
    return { ok: false, code: "not_found", message: "Approval request not found." };
  }
  if (request.status !== "pending_approval") {
    return {
      ok: false,
      code: "already_decided",
      message: `This request was already ${request.status.replace("_", " ")}.`,
    };
  }
  if (now() >= request.expiresAt) {
    return {
      ok: false,
      code: "expired",
      message: "The 10-minute approval window has elapsed. The initiator must re-run the action.",
    };
  }
  if (request.initiator.id === approver.id) {
    // Structural self-approval deny (CON-32 §3.5): 403, not a warning.
    return {
      ok: false,
      code: "self_approval",
      message:
        "Self-approval denied — the approval token names you as the initiator. A different platform operator must approve (403).",
    };
  }
  // Demo requests cannot engage controls or mutate tenant state.
  if (request.origin === "demo") {
    return {
      ok: false,
      code: "demo_request",
      message: `This is a demo request — it cannot engage platform controls or mutate tenant state. Re-initiate a production request instead.`,
    };
  }

  const t = now();
  const trimmedReason = reason?.trim() || undefined;
  const decided: ApprovalRequest = {
    ...request,
    status: decision === "approve" ? "approved" : "rejected",
    approver,
    decidedAt: t,
    decisionReason: trimmedReason,
    origin: request.origin, // preserve provenance
  };
  // Approved control actions execute immediately; rejecting a pending control
  // releases it back to "normal" so it never gets stuck in pending_approval.
  const controlKey = parseControlAction(request.actionKey);
  const prevControls = state.controls;
  const nextControls = controlKey
    ? decision === "approve"
      ? { ...state.controls, [controlKey]: "engaged" as const }
      : state.controls[controlKey] === "pending_approval"
        ? { ...state.controls, [controlKey]: "normal" as const }
        : state.controls
    : state.controls;
  emit({
    ...state,
    approvals: state.approvals.map((a) =>
      a.id === id ? (controlKey && decision === "approve" ? { ...decided, status: "executed" as const, executedAt: t } : decided) : a,
    ),
    controls: nextControls,
    audit: [
      {
        id: uid("aud"),
        at: t,
        actor: approver.name,
        action:
          decision === "approve"
            ? "console.escalation_approved"
            : "console.escalation_rejected",
        target: request.actionKey,
        severity: decision === "approve" ? "critical" : "warning",
        detail:
          decision === "approve"
            ? `Approved "${request.actionLabel}" initiated by ${request.initiator.name}${controlKey ? "; control engaged" : ""}`
            : `Rejected "${request.actionLabel}" initiated by ${request.initiator.name}${trimmedReason ? ` — Reason: ${trimmedReason}` : ""}`,
      },
      ...state.audit,
    ],
  });
  if (controlKey && decision === "approve") {
    syncControlsToGovernance(prevControls, nextControls, approver.name, request.detail ?? request.actionLabel);
  }
  return { ok: true, request: decided };
}

/**
 * Allows the initiator to withdraw/cancel their own pending request without
 * triggering a 403 self-approval error, and resets any pending emergency
 * control back to "normal".
 */
export function withdrawApproval(
  id: string,
  actor: OperatorRef,
  reason?: string,
): ApprovalDecisionResult {
  const request = state.approvals.find((a) => a.id === id);
  if (!request) {
    return { ok: false, code: "not_found", message: "Approval request not found." };
  }
  if (request.status !== "pending_approval") {
    return {
      ok: false,
      code: "already_decided",
      message: `This request was already ${request.status.replace("_", " ")}.`,
    };
  }
  if (request.initiator.id !== actor.id) {
    return {
      ok: false,
      code: "self_approval",
      message: "Only the initiator can withdraw their own request.",
    };
  }
  const t = now();
  const trimmedReason = reason?.trim() || "Withdrawn by initiator";
  const withdrawn: ApprovalRequest = {
    ...request,
    status: "rejected",
    approver: actor,
    decidedAt: t,
    decisionReason: trimmedReason,
    origin: request.origin,
  };
  const controlKey = parseControlAction(request.actionKey);
  const nextControls =
    controlKey && state.controls[controlKey] === "pending_approval"
      ? { ...state.controls, [controlKey]: "normal" as const }
      : state.controls;
  emit({
    ...state,
    approvals: state.approvals.map((a) => (a.id === id ? withdrawn : a)),
    controls: nextControls,
    audit: [
      {
        id: uid("aud"),
        at: t,
        actor: actor.name,
        action: "console.escalation_withdrawn",
        target: request.actionKey,
        severity: "info",
        detail: `Withdrew "${request.actionLabel}" — ${trimmedReason}`,
      },
      ...state.audit,
    ],
  });
  return { ok: true, request: withdrawn };
}

/** `control.relay_pause.engage` → `relay_pause`; null for non-control actions. */
function parseControlAction(actionKey: string): ControlKey | null {
  if (!actionKey.startsWith("control.")) return null;
  const candidate = actionKey.split(".")[1];
  const valid: ControlKey[] = ["platform_halt", "relay_pause", "maintenance_mode", "flag_kill_switches"];
  if (valid.includes(candidate as ControlKey)) return candidate as ControlKey;
  return null;
}

/** Mark an approved request as executed (called after the action runs). */
export function markApprovalExecuted(id: string) {
  const t = now();
  emit({
    ...state,
    approvals: state.approvals.map((a) =>
      a.id === id && a.status === "approved"
        ? { ...a, status: "executed" as const, executedAt: t }
        : a,
    ),
  });
}

/** Mark an approved request as unappliable (no execution path registered). */
export function markApprovalUnappliable(id: string) {
  const t = now();
  emit({
    ...state,
    approvals: state.approvals.map((a) =>
      a.id === id && a.status === "approved"
        ? { ...a, status: "unappliable" as const, decidedAt: t }
        : a,
    ),
  });
}

/** CON-30 — revoke a console session (current session can't be revoked here). */
export function revokeSession(id: string, by: OperatorRef) {
  const session = state.sessions.find((s) => s.id === id);
  if (!session || session.current) return;
  emit({
    ...state,
    sessions: state.sessions.filter((s) => s.id !== id),
    audit: pushAudit({
      actor: by.name,
      action: "console.session_revoked",
      target: id,
      severity: "info",
      detail: `Revoked ${session.device} (${session.browser})`,
    }),
  });
}

/** Atomically revoke all non-current console sessions. */
export function revokeOtherSessions(by: OperatorRef): number {
  const others = state.sessions.filter((s) => !s.current);
  if (others.length === 0) return 0;
  emit({
    ...state,
    sessions: state.sessions.filter((s) => s.current),
    audit: pushAudit({
      actor: by.name,
      action: "console.sessions_revoked_bulk",
      target: "my-sessions",
      severity: "warning",
      detail: `Revoked ${others.length} other console session(s): ${others.map((s) => s.device).join(", ")}`,
    }),
  });
  return others.length;
}

/** Refresh current session heartbeat timestamp. */
export function touchCurrentSession(): void {
  const current = state.sessions.find((s) => s.current);
  if (!current) return;
  const t = now();
  if (t - current.lastSeenAt < 60_000) return;
  emit({
    ...state,
    sessions: state.sessions.map((s) => (s.current ? { ...s, lastSeenAt: t } : s)),
  });
}

/** CON-07 — start a 15-minute impersonation (view-as) session. */
export function startImpersonation(input: {
  tenantId: string;
  tenantName: string;
  operator: OperatorRef;
  /** S2/F3 — persona being viewed (display identity). Audit records both
   * the operator (initiator, `operator`) and the persona so the trail
   * stays complete even though runtime.user never swaps. */
  persona?: { id: string; name: string };
  reason?: string;
  ticketId?: string;
}): ImpersonationSession {
  const t = now();
  const session: ImpersonationSession = {
    id: uid("imp"),
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    persona: input.persona,
    reason: input.reason?.trim() || undefined,
    ticketId: input.ticketId?.trim() || undefined,
    startedBy: input.operator,
    startedAt: t,
    expiresAt: t + IMPERSONATION_TTL_MS,
    renewCount: 0,
  };
  const reasonSuffix = [
    session.reason ? `Reason: ${session.reason}` : null,
    session.ticketId ? `Ticket: ${session.ticketId}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  emit({
    ...state,
    impersonations: [session, ...state.impersonations],
    audit: pushAudit({
      actor: input.operator.name,
      action: "console.impersonation_started",
      target: input.tenantName,
      severity: "critical",
      detail: `${
        input.persona
          ? `View-as session opened as ${input.persona.name} on ${input.tenantName} (15-minute limit, read-only) — operator ${input.operator.name} retains authorization`
          : "View-as session opened (15-minute limit, read-only)"
      }${reasonSuffix ? ` · ${reasonSuffix}` : ""}`,
    }),
  });
  return session;
}

const IMPERSONATION_MAX_MS = 24 * 60 * 60 * 1000;

/** CON-07 — renew for another 15 minutes (capped at 24h cumulative max). */
export function renewImpersonation(id: string): ImpersonationSession | null {
  const session = state.impersonations.find((s) => s.id === id && !s.endedAt);
  if (!session) return null;
  const t = now();
  if (t - session.startedAt >= IMPERSONATION_MAX_MS) return null;
  const nextExpires = Math.min(t + IMPERSONATION_TTL_MS, session.startedAt + IMPERSONATION_MAX_MS);
  const renewed: ImpersonationSession = {
    ...session,
    expiresAt: nextExpires,
    renewCount: session.renewCount + 1,
  };
  emit({
    ...state,
    impersonations: state.impersonations.map((s) => (s.id === id ? renewed : s)),
    audit: pushAudit({
      actor: session.startedBy.name,
      action: "console.impersonation_renewed",
      target: session.tenantName,
      severity: "warning",
      detail: `Extended by 15 minutes (renewal #${renewed.renewCount})`,
    }),
  });
  return renewed;
}

export function endImpersonation(
  id: string,
  reason: ImpersonationSession["endReason"] = "manual",
) {
  const session = state.impersonations.find((s) => s.id === id && !s.endedAt);
  if (!session) return;
  const t = now();
  emit({
    ...state,
    impersonations: state.impersonations.map((s) =>
      s.id === id ? { ...s, endedAt: t, endReason: reason } : s,
    ),
    audit: pushAudit({
      actor: session.startedBy.name,
      action: "console.impersonation_ended",
      target: session.tenantName,
      severity: "info",
      detail:
        reason === "manual"
          ? "Session ended by operator"
          : `Session ended (${reason})`,
    }),
  });
}

/** Emergency control state change — the caller has already 2FA'd. */
export function setControl(
  key: ControlKey,
  value: ControlState,
  by: OperatorRef,
  detail?: string,
) {
  const prevControls = state.controls;
  const nextControls = { ...state.controls, [key]: value };
  emit({
    ...state,
    controls: nextControls,
    audit: pushAudit({
      actor: by.name,
      action: "console.operator_action",
      target: key,
      severity: value === "engaged" ? "critical" : "warning",
      detail: detail ?? `${key} → ${value}`,
    }),
  });
  syncControlsToGovernance(prevControls, nextControls, by.name, detail);
}

/** Append an arbitrary console audit record (e.g. from screen-level flows). */
export function recordAudit(entry: Omit<AuditRecord, "id" | "at">) {
  emit({ ...state, audit: pushAudit(entry) });
}

/**
 * S6/F2 — synchronous boot-time read of the active (non-ended,
 * non-expired) impersonation session. PlatformProvider's tenant initial
 * state runs before any React subscription exists, so the boot restore
 * guard needs a plain function, not useConsoleStore(). Expired sessions
 * are treated as absent (the 1s sweeper may not have run yet at boot).
 */
export function readActiveImpersonation(): ImpersonationSession | null {
  const t = now();
  return state.impersonations.find((i) => !i.endedAt && i.expiresAt > t) ?? null;
}

/* ------------------------------------------------------------------ */
/* React binding                                                       */
/* ------------------------------------------------------------------ */

/** Subscribe to the whole console store (stable snapshot semantics). */
export function useConsoleStore(): ConsoleState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Operators eligible to approve (any super-admin distinct from the initiator). */
export function isEligibleApprover(
  user: AuthUser | undefined,
  initiator: OperatorRef,
): boolean {
  if (!user) return false;
  if (user.application !== "super-admin") return false;
  return user.id !== initiator.id;
}
