"use client";

import { useEffect, useState } from "react";
import type { SupportTicket } from "@/lib/platform/mock-data";
import { supportTickets as seedTickets } from "@/lib/platform/mock-data";
import { setNavBadge } from "@/lib/platform/nav-badges";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { demoTicketsSchema } from "@/lib/platform/validation";

/**
 * Session-scoped support ticket store.
 *
 * Resolve / Escalate / Reply actions from the ticket drawer mutate this
 * store; the tickets table, KPI strip and drawer all render from the
 * effective values so actions have observable effects instead of
 * toast-only feedback.
 */
// Rehydrate ticket actions from a previous visit (demo persistence).
const persistedTickets = loadDemoState("tickets", demoTicketsSchema, {
  statuses: {},
  replies: {},
});
const statusOverrides = new Map<string, "resolved" | "in-progress">(
  Object.entries(persistedTickets.statuses),
);
const replyCounts = new Map<string, number>(
  Object.entries(persistedTickets.replies),
);
const createdTickets: SupportTicket[] = [];
const listeners = new Set<() => void>();
let version = 0;

function emit() {
  version += 1;
  saveDemoState("tickets", {
    statuses: Object.fromEntries(statusOverrides),
    replies: Object.fromEntries(replyCounts),
  });
  syncBadge();
  listeners.forEach((l) => l());
}

/**
 * PRD §4.6.2 open_tickets sidebar badge — every ticket not yet
 * resolved/closed counts, across all tenants.
 */
function syncBadge() {
  let n = 0;
  for (const t of [...createdTickets, ...seedTickets]) {
    const s = effectiveTicketStatus(t);
    if (s !== "resolved" && s !== "closed") n += 1;
  }
  setNavBadge("support", n);
}

/** Create a new support ticket in this session and return it. */
export function createSupportTicket(input: {
  tenantId: string;
  subject: string;
  traderName: string;
  accountName?: string;
  category: SupportTicket["category"];
  priority: SupportTicket["priority"];
}): SupportTicket {
  const next: SupportTicket = {
    id: `tkt-${Date.now().toString(36)}`,
    tenantId: input.tenantId,
    subject: input.subject.trim(),
    traderName: input.traderName,
    accountName: input.accountName ?? "Self-Service Trader",
    category: input.category,
    priority: input.priority,
    status: "open",
    assignee: "Support Desk",
    createdAt: new Date().toISOString(),
    messages: 1,
  };
  createdTickets.unshift(next);
  emit();
  return next;
}

/** Return newly created in-session tickets for a tenant. */
export function getCreatedTickets(tenantId: string): SupportTicket[] {
  return createdTickets.filter(
    (t) => t.tenantId === tenantId || tenantId === "platform",
  );
}

/** Mark a ticket resolved for this session. */
export function resolveTicket(id: string) {
  statusOverrides.set(id, "resolved");
  emit();
}

/** Escalate a ticket (moves it to the in-progress Tier-2 state). */
export function escalateTicket(id: string) {
  statusOverrides.set(id, "in-progress");
  emit();
}

/** Record that an agent reply was posted to a ticket. */
export function appendTicketReply(id: string) {
  replyCounts.set(id, (replyCounts.get(id) ?? 0) + 1);
  emit();
}

/** Effective status of a ticket, honoring session actions. */
export function effectiveTicketStatus(
  t: Pick<SupportTicket, "id" | "status">,
): SupportTicket["status"] {
  const o = statusOverrides.get(t.id);
  return o ?? t.status;
}

/** Effective message count (seeded thread + in-session replies). */
export function effectiveTicketMessages(
  t: Pick<SupportTicket, "id" | "messages">,
): number {
  return t.messages + (replyCounts.get(t.id) ?? 0);
}

/** Subscribe the calling component to store mutations. */
export function useTicketVersion(): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const l = () => setV(version);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return v;
}

// Seed the sidebar badge at boot (this module is imported by the support
// manifest, which module-bootstrap loads eagerly).
syncBadge();
