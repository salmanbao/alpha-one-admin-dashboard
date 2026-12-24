/**
 * PFaaS Platform — Runtime Validation Schemas (zod)
 *
 * The app persists operator state in localStorage (audit session
 * entries, per-user profile patches) and accepts free-form input in
 * composers (announcements). Both cross trust boundaries — storage can
 * be corrupted or hand-edited, and form fields arrive as raw strings —
 * so every read/write validates against a schema instead of blind
 * `JSON.parse as T` casts.
 *
 * Invalid persisted payloads degrade gracefully: bad audit entries are
 * dropped (the trail keeps the valid ones), bad profile patches are
 * ignored (the seeded user wins).
 */

import { z } from "zod";
import type { AuditEntry, AuthUser } from "./types";

/* ------------------------------------------------------------------ */
/* Persisted state                                                     */
/* ------------------------------------------------------------------ */

/** One session audit entry as persisted by lib/audit.ts. */
export const auditEntrySchema = z.object({
  id: z.string().min(1),
  timestamp: z.string().min(1),
  actor: z.string().min(1),
  action: z.string().min(1),
  entity: z.string().min(1),
  entityId: z.string().optional(),
  summary: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
  module: z.string().optional(),
  tenantId: z.string().optional(),
});

/** The `pfaas:auditSession` payload — an array of entries. */
export const auditSessionSchema = z.array(auditEntrySchema);

/**
 * Parse a persisted audit-session payload, silently dropping entries
 * that don't match the schema (corrupt storage must not crash the
 * Audit page, and one bad entry must not discard the valid trail
 * around it — entries are validated individually, valid ones kept).
 */
export function parseAuditSession(raw: string): AuditEntry[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry) => {
      const result = auditEntrySchema.safeParse(entry);
      return result.success ? [result.data] : [];
    });
  } catch {
    return [];
  }
}

/** Fields an operator may edit on their own profile (profile page). */
export const userPatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().email().max(120).optional(),
  initials: z.string().trim().min(1).max(4).optional(),
  avatarUrl: z.string().trim().max(2048).optional(),
});

/** The `pfaas:userOverrides` payload — patch keyed by user id. */
export const userOverridesSchema = z.record(z.string(), userPatchSchema);

/**
 * Parse persisted profile overrides, dropping invalid user ids or
 * malformed patches. Never throws.
 */
export function parseUserOverrides(raw: string): Record<string, Partial<AuthUser>> {
  try {
    const parsed = userOverridesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/* ------------------------------------------------------------------ */
/* Announcement composer                                               */
/* ------------------------------------------------------------------ */

export const announcementTypeSchema = z.enum(["info", "warning", "success", "maintenance"]);
export const announcementAudienceSchema = z.enum(["all", "active", "funded", "challenge"]);

/**
 * Announcement composer input (raw datetime-local strings — "" means
 * draft / never-expires). The refined schema enforces the conditional
 * rule the manual check used: challenge-targeted announcements must
 * name the challenge.
 */
export const announcementInputSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(120),
    content: z.string().trim().min(1, "Content is required").max(2000),
    type: announcementTypeSchema,
    audience: announcementAudienceSchema,
    targetChallenge: z.string(),
    publishedAt: z.string(),
    expiresAt: z.string(),
    pinned: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.audience === "challenge" && !v.targetChallenge) {
      ctx.addIssue({
        code: "custom",
        path: ["targetChallenge"],
        message: "Pick the challenge this announcement targets",
      });
    }
  });

export type AnnouncementInput = z.infer<typeof announcementInputSchema>;

/** Collect the first validation message for a field ("" = valid). */
export function announcementFieldError(
  input: AnnouncementInput,
  field: keyof AnnouncementInput,
): string {
  const result = announcementInputSchema.safeParse(input);
  if (result.success) return "";
  const issue = result.error.issues.find((i) => i.path[0] === field);
  return issue ? issue.message : "";
}

/* ------------------------------------------------------------------ */
/* Demo-session store persistence (lib/platform/demo-persistence.ts)  */
/* ------------------------------------------------------------------ */

/*
 * The nine session-scoped stores (trader, crm, kyc, payout, breach,
 * risk-case, announcement, support, evaluation) mirror their mutation
 * state into localStorage under `pfaas:demo:*` so a demo survives a
 * refresh (gap analysis quick-win #12). Payloads are validated on read:
 * corrupt or hand-edited storage falls back to the seeded data instead
 * of crashing a store. Keep the enums here in sync with the union
 * types declared in each store.
 */

/** trader-store: status overrides keyed by trader id. */
export const demoTradersSchema = z.record(
  z.string(),
  z.enum(["active", "invited", "suspended", "breached"]),
);

/** crm-store: contact patches (stage moves, notes) + deleted ids. */
export const demoCrmSchema = z.object({
  overrides: z.record(
    z.string(),
    z.object({
      stage: z.enum(["lead", "qualified", "opportunity", "customer", "churned"]).optional(),
      notes: z.string().optional(),
      owner: z.string().optional(),
      value: z.number().optional(),
      lastInteraction: z.string().optional(),
    }),
  ),
  deleted: z.array(z.string()),
});

/** kyc-store: decisions keyed by record id. */
export const demoKycSchema = z.record(
  z.string(),
  z.object({ status: z.enum(["approved", "rejected", "info-requested"]), at: z.string() }),
);

/** payout-store: decisions keyed by payout reference. */
export const demoPayoutsSchema = z.record(
  z.string(),
  z.object({
    status: z.enum([
      "approved",
      "pending-checker",
      "rejected",
      "info-requested",
      "processing",
      "paid",
      "escalated",
      "failed",
    ]),
    at: z.string(),
    // W8/W15 — execution + four-eyes fields persisted with the decision.
    providerTransactionId: z.string().optional(),
    statusHistory: z.array(z.string()).optional(),
    operatorName: z.string().optional(),
    makerOperatorName: z.string().optional(),
    clientIdempotencyKey: z.string().optional(),
  }),
);

/** payout-fraud-store: verdicts keyed by flag id (`pf-<reference>`). */
export const demoPayoutFraudSchema = z.object({
  verdicts: z.record(
    z.string(),
    z.object({
      status: z.enum(["cleared", "blocked", "escalated"]),
      reason: z.string().optional(),
      at: z.string(),
    }),
  ),
  /** R9 W4 — manually escalated flags (collusion workbench → fraud queue). */
  manualFlags: z
    .array(
      z.object({
        id: z.string().min(1),
        payoutRequestId: z.string(),
        reference: z.string(),
        traderId: z.string(),
        traderName: z.string(),
        accountLogin: z.string(),
        amount: z.number(),
        currency: z.string(),
        signals: z.array(z.union([z.literal("method-reuse"), z.literal("rapid-cycle"), z.literal("round-amount")])),
        evidence: z.array(z.string()),
        status: z.enum(["open", "cleared", "blocked", "escalated"]),
        openedAt: z.string(),
        verdictReason: z.string().optional(),
        decidedAt: z.string().optional(),
      }),
    )
    .optional(),
});

/** breach-store: resolved breach ids. */
export const demoBreachesSchema = z.array(z.string());

/** support-store: status overrides + in-session reply counts. */
export const demoTicketsSchema = z.object({
  statuses: z.record(z.string(), z.enum(["resolved", "in-progress"])),
  replies: z.record(z.string(), z.number().int().nonnegative()),
});

/** evaluation-store: the full effective evaluation list. */
export const demoEvaluationsSchema = z.array(
  z.object({
    id: z.string().min(1),
    traderName: z.string(),
    traderEmail: z.string(),
    accountLogin: z.string(),
    challengeName: z.string(),
    phase: z.string(),
    profitPct: z.number(),
    targetPct: z.number(),
    daysTraded: z.number().int().nonnegative(),
    minDays: z.number().int().nonnegative(),
    drawdownUsedPct: z.number(),
    requestedAt: z.string(),
    status: z.enum(["pending", "approved", "rejected", "overridden"]),
    reason: z.string().optional(),
    decidedAt: z.string().optional(),
    overrideOutcome: z.enum(["pass", "fail"]).optional(),
  }),
);

/** announcement-store: the full effective announcement list (CRUD). */
export const demoAnnouncementsSchema = z.array(
  z.object({
    id: z.string().min(1),
    title: z.string(),
    content: z.string(),
    type: z.enum(["info", "warning", "success", "maintenance"]),
    audience: z.enum(["all", "active", "funded", "challenge"]),
    targetChallenge: z.string().optional(),
    publishedAt: z.string().optional(),
    expiresAt: z.string().optional(),
    pinned: z.boolean(),
    impressions: z.number().nonnegative(),
    createdAt: z.string(),
  }),
);

/**
 * affiliate-pages: the operator's custom KPI rows on the Performance
 * page (audit #5) — label + metric key + target, persisted to the demo
 * session so a reload doesn't wipe a configured target list.
 */
export const demoAffiliateKpisSchema = z.array(
  z.object({
    id: z.string().min(1),
    label: z.string().min(1).max(80),
    metric: z.enum(["referrals", "activeReferrals", "conversions", "commissionEarned", "revenue"]),
    target: z.number().positive().finite(),
  }),
);

export type DemoAffiliateKpi = z.infer<typeof demoAffiliateKpisSchema>[number];

/** challenge-funding-store: persisted funding decisions keyed by challenge id (R3-02). */
export const demoChallengeFundingSchema = z.record(
  z.string(),
  z.object({
    challengeId: z.string(),
    status: z.enum(["passed", "funding-requested", "funded"]),
    fundedAt: z.string().optional(),
    payoutRef: z.string().optional(),
  }),
);

/** provisioning-operator-store: per-record provisioning actions (R4-10). */
export const demoProvisioningOpsSchema = z.record(
  z.string(),
  z.object({
    status: z.enum(["in-progress", "credentials-delivered", "active", "failed", "retry"]),
    reason: z.string().optional(),
    startedAt: z.string(),
    credentialsDeliveredAt: z.string().optional(),
    activatedAt: z.string().optional(),
    failedAt: z.string().optional(),
    failedReason: z.string().optional(),
  }),
);

/** purchase-operator-store: per-order operator actions (R4-09). */
export const demoPurchaseOpsSchema = z.record(
  z.string(),
  z.object({
    assignment: z
      .object({
        productId: z.string(),
        productName: z.string(),
        assignedAt: z.string(),
        assignedBy: z.string(),
      })
      .optional(),
    refund: z
      .object({
        amount: z.number(),
        currency: z.string(),
        reason: z.string(),
        issuedAt: z.string(),
        issuedBy: z.string(),
      })
      .optional(),
    contacts: z
      .array(
        z.object({
          at: z.string(),
          subject: z.string(),
          by: z.string(),
        }),
      )
      .optional(),
    provisioning: z
      .object({
        triggeredAt: z.string(),
        triggeredBy: z.string(),
      })
      .optional(),
  }),
);

/** risk-case-store: per-tenant case lists + the id sequence counter. */
export const demoRiskCasesSchema = z.object({
  byTenant: z.record(
    z.string(),
    z.array(
      z.object({
        id: z.string().min(1),
        severity: z.enum(["critical", "high", "medium", "low"]),
        status: z.enum(["open", "investigating", "escalated", "action-required", "resolved", "dismissed"]),
        traderId: z.string(),
        traderName: z.string(),
        accountIds: z.array(z.string()),
        signal: z.string(),
        signalDetail: z.string(),
        currentExposure: z.number(),
        payoutHold: z.boolean(),
        payoutHoldAmount: z.number(),
        opened: z.string(),
        age: z.string(),
        assignedTo: z.string(),
        evidence: z.array(z.string()),
        notes: z.array(z.string()),
        resolution: z.string().optional(),
        actionTaken: z.enum(["warned", "account_closed", "payout_blocked", "none"]).optional(),
        resolvedAt: z.string().optional(),
      }),
    ),
  ),
  seq: z.number().int().positive(),
});

/**
 * connector-store (M1): the configured connector records mirrored into
 * the demo session. Corrupt or hand-edited storage degrades to the
 * seeded registry instead of crashing the Integrations Hub.
 */
export const demoConnectorsSchema = z.array(
  z.object({
    id: z.string().min(1),
    definitionId: z.string().min(1),
    status: z.enum(["connected", "degraded", "error", "disconnected"]),
    active: z.boolean(),
    eventLogging: z.boolean(),
    config: z.record(z.string(), z.string()),
    connectedAt: z.string().optional(),
    lastSync: z.string().optional(),
    nextSync: z.string().optional(),
    lastError: z.string().optional(),
    lastErrorAt: z.string().optional(),
    events24h: z.number().nonnegative(),
    eventsPrev24h: z.number().nonnegative(),
    health: z.enum(["ok", "warn", "fail", "idle"]),
    latencyMs: z.number().optional(),
    accountLabel: z.string().optional(),
    syncFrequency: z.enum(["15m", "hourly", "daily"]).optional(),
    audienceTarget: z.string().optional(),
    ownershipMode: z.enum(["platform_pool", "tenant_byok"]).optional(),
    environment: z.enum(["sandbox", "live"]).optional(),
    failoverPriority: z.number().int().min(1).max(10).optional(),
    webhookSecretFingerprint: z.string().optional(),
    subscribedEvents: z.array(z.string()).optional(),
  }),
);

/**
 * kyc-provider-config (R2-W3-04): the KYC providers edit sheet's saved
 * form values per provider plus the fallback order — the Save button on
 * the settings page used to be toast-only (it claimed a save that died
 * with the tab). Mirrored under the demo prefix like every other store.
 */
export const kycEditValuesSchema = z.object({
  apiKey: z.string(),
  webhookUrl: z.string(),
  sandboxMode: z.boolean(),
  autoApproveThreshold: z.number().min(0).max(100),
  fallbackPriority: z.enum(["primary", "fallback-1", "fallback-2", "inactive"]),
});

export type KycEditValues = z.infer<typeof kycEditValuesSchema>;

export const demoKycProviderConfigSchema = z.object({
  values: z.record(z.string(), kycEditValuesSchema),
  fallbackOrder: z.array(z.string()),
});

export type DemoKycProviderConfig = z.infer<typeof demoKycProviderConfigSchema>;

/**
 * competitions-operator-store (R7 I3): the operator's full competition
 * list (CRUD + prize tiers + entrants/winners). One bad field degrades
 * the whole array to the seeded list (house behavior) instead of
 * half-loading a broken roster.
 */
export const demoCompetitionsOpsSchema = z.array(
  z.object({
    id: z.string().min(1),
    name: z.string(),
    tagline: z.string(),
    status: z.enum(["upcoming", "active", "completed"]),
    templateId: z.string(),
    participants: z.number().int().nonnegative(),
    participantCap: z.number().int().positive().optional(),
    prizePool: z.number().nonnegative(),
    payoutPlaces: z.number().int().min(3).max(100),
    split: z.object({ first: z.number(), second: z.number(), third: z.number() }),
    prizeTiers: z
      .array(
        z.object({
          rankFrom: z.number().int().min(1),
          rankTo: z.number().int().min(1),
          kind: z.enum(["cash", "funded-account", "physical", "promo-credit"]),
          label: z.string().min(1),
          valueUsd: z.number().optional(),
          detail: z.string().optional(),
        }),
      )
      .optional(),
    entryFeeUsd: z.number().nonnegative().optional(),
    startingBalanceUsd: z.number().positive().optional(),
    allowedSymbols: z.array(z.string()).optional(),
    allowResets: z.boolean().optional(),
    maxResetsPerEntrant: z.number().int().nonnegative().optional(),
    resetFeeUsd: z.number().nonnegative().optional(),
    warRoomEntrants: z
      .array(
        z.object({
          id: z.string(),
          trader: z.string(),
          login: z.string(),
          equity: z.number(),
          returnPct: z.number(),
          drawdownPct: z.number(),
          trades: z.number(),
          suspiciousFlags: z.array(z.string()),
          disqualified: z.boolean().optional(),
          disqualifyReasonCode: z.string().optional(),
          disqualifyNote: z.string().optional(),
          disqualifiedBy: z.string().optional(),
          disqualifiedAt: z.string().optional(),
        }),
      )
      .optional(),
    prizeSettlement: z
      .object({
        settledAt: z.string(),
        settledBy: z.string(),
        allocations: z.array(
          z.object({
            rank: z.number(),
            trader: z.string(),
            kind: z.string(),
            rewardLabel: z.string(),
            cashUsd: z.number(),
          }),
        ),
      })
      .optional(),
    startDate: z.string(),
    endDate: z.string(),
    rules: z.array(z.string()),
    registrationOpen: z.boolean(),
    paused: z.boolean(),
    winnersAnnounced: z.boolean(),
    prizesDistributed: z.boolean(),
    entrants: z.array(
      z.object({
        id: z.string().min(1),
        trader: z.string(),
        status: z.enum(["pending", "approved", "rejected"]),
      }),
    ),
    leaderboard: z.array(
      z.object({
        rank: z.number(),
        trader: z.string(),
        score: z.number(),
        prizeAmount: z.number(),
      }),
    ),
    winners: z.array(
      z.object({
        place: z.string(),
        trader: z.string(),
        prizeAmount: z.number(),
      }),
    ),
  }),
);
