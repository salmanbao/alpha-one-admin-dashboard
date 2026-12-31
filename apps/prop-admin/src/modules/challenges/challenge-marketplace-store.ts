"use client";

/**
 * Challenge Marketplace Ops Store — persists hero copy, promo banner,
 * offer merchandising overrides (visibility, badge, order, markdown, platforms,
 * geo restrictions), FAQs, and audit history under
 * `pfaas:demo:challenge-marketplace-ops`.
 */

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import {
  DEFAULT_MARKETPLACE_FAQS,
  DEFAULT_MARKETPLACE_HERO,
  type MarketplaceAuditItem,
  type MarketplaceFaqItem,
  type MarketplaceHeroConfig,
  type MarketplaceMerchandisingOverride,
  type MarketplaceVisibility,
} from "@/modules/challenges/challenge-marketplace-logic";

const heroSchema: z.ZodType<MarketplaceHeroConfig> = z.object({
  headline: z.string(),
  subheadline: z.string(),
  promoBannerEnabled: z.boolean(),
  promoBannerText: z.string(),
  highlightCouponCode: z.string(),
});

const overrideSchema: z.ZodType<MarketplaceMerchandisingOverride> = z.object({
  visibility: z.enum(["live", "hidden", "coming-soon"]).optional(),
  badge: z.enum(["none", "popular", "best-value", "new", "limited"]).optional(),
  displayOrder: z.number().optional(),
  promoDiscountPct: z.number().optional(),
  tagline: z.string().optional(),
  platforms: z.array(z.string()).optional(),
  maxConcurrentAccounts: z.number().optional(),
  restrictedCountries: z.array(z.string()).optional(),
  updatedBy: z.string(),
  updatedAt: z.string(),
});

const faqSchema: z.ZodType<MarketplaceFaqItem> = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  category: z.enum(["rules", "payouts", "billing", "general"]),
});

const auditSchema: z.ZodType<MarketplaceAuditItem> = z.object({
  id: z.string(),
  action: z.string(),
  summary: z.string(),
  actor: z.string(),
  at: z.string(),
  severity: z.enum(["info", "warning", "critical"]),
});

const storeSchema = z.object({
  hero: heroSchema,
  overridesById: z.record(z.string(), overrideSchema),
  faqs: z.array(faqSchema),
  auditHistory: z.array(auditSchema),
});

export interface ChallengeMarketplaceState {
  hero: MarketplaceHeroConfig;
  overridesById: Record<string, MarketplaceMerchandisingOverride>;
  faqs: MarketplaceFaqItem[];
  auditHistory: MarketplaceAuditItem[];
}

const SLOT = "challenge-marketplace-ops";
const DEFAULT_STATE: ChallengeMarketplaceState = {
  hero: DEFAULT_MARKETPLACE_HERO,
  overridesById: {},
  faqs: DEFAULT_MARKETPLACE_FAQS,
  auditHistory: [],
};

let state: ChallengeMarketplaceState = loadDemoState(
  SLOT,
  storeSchema,
  DEFAULT_STATE,
);
const listeners = new Set<() => void>();

function emit(): void {
  saveDemoState(SLOT, state);
  listeners.forEach((l) => l());
}

function appendAudit(
  action: string,
  entityId: string,
  summary: string,
  actor: string,
  severity: "info" | "warning" | "critical" = "info",
): MarketplaceAuditItem {
  const item: MarketplaceAuditItem = {
    id: `mktaud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    action,
    summary,
    actor,
    at: new Date().toISOString(),
    severity,
  };
  recordAudit({
    action,
    entity: "challenge-marketplace",
    entityId,
    summary: `${summary} (by ${actor})`,
    severity,
    module: "challenges",
  });
  return item;
}

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

export function updateMarketplaceHero(
  hero: MarketplaceHeroConfig,
  actor: string,
): void {
  const audit = appendAudit(
    "marketplace.hero.updated",
    "hero",
    `Updated storefront hero "${hero.headline}" (banner ${hero.promoBannerEnabled ? "ON" : "OFF"})`,
    actor,
    "info",
  );
  state = {
    ...state,
    hero: { ...hero },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function updateOfferMerchandising(
  offerId: string,
  offerName: string,
  patch: Partial<
    Omit<MarketplaceMerchandisingOverride, "updatedBy" | "updatedAt">
  >,
  actor: string,
): void {
  const nowIso = new Date().toISOString();
  const prev = state.overridesById[offerId] ?? {
    updatedBy: actor,
    updatedAt: nowIso,
  };
  const next: MarketplaceMerchandisingOverride = {
    ...prev,
    ...patch,
    updatedBy: actor,
    updatedAt: nowIso,
  };
  const fields = Object.keys(patch).join(", ");
  const audit = appendAudit(
    "marketplace.offer.updated",
    offerId,
    `Updated ${offerName} merchandising (${fields})`,
    actor,
    patch.visibility === "hidden" ? "warning" : "info",
  );
  state = {
    ...state,
    overridesById: { ...state.overridesById, [offerId]: next },
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function moveOfferDisplayOrder(
  offerId: string,
  offerName: string,
  direction: "up" | "down",
  orderedOfferIds: string[],
  actor: string,
): void {
  const idx = orderedOfferIds.indexOf(offerId);
  if (idx === -1) return;
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= orderedOfferIds.length) return;

  const swapped = [...orderedOfferIds];
  [swapped[idx], swapped[targetIdx]] = [swapped[targetIdx], swapped[idx]];

  const nowIso = new Date().toISOString();
  const nextOverrides = { ...state.overridesById };
  swapped.forEach((id, pos) => {
    const prev = nextOverrides[id] ?? { updatedBy: actor, updatedAt: nowIso };
    nextOverrides[id] = {
      ...prev,
      displayOrder: pos + 1,
      updatedBy: actor,
      updatedAt: nowIso,
    };
  });

  const audit = appendAudit(
    "marketplace.offer.reordered",
    offerId,
    `Moved ${offerName} ${direction} to slot #${targetIdx + 1}`,
    actor,
    "info",
  );
  state = {
    ...state,
    overridesById: nextOverrides,
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function bulkSetOfferVisibility(
  items: Array<{ id: string; name: string }>,
  visibility: MarketplaceVisibility,
  actor: string,
): void {
  if (items.length === 0) return;
  const nowIso = new Date().toISOString();
  const nextOverrides = { ...state.overridesById };
  for (const item of items) {
    const prev = nextOverrides[item.id] ?? {
      updatedBy: actor,
      updatedAt: nowIso,
    };
    nextOverrides[item.id] = {
      ...prev,
      visibility,
      updatedBy: actor,
      updatedAt: nowIso,
    };
  }
  const audit = appendAudit(
    "marketplace.bulk.visibility",
    "bulk",
    `Set ${items.length} offer(s) visibility to "${visibility}"`,
    actor,
    visibility === "hidden" ? "warning" : "info",
  );
  state = {
    ...state,
    overridesById: nextOverrides,
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function upsertMarketplaceFaq(
  faq: MarketplaceFaqItem,
  actor: string,
): void {
  const exists = state.faqs.some((f) => f.id === faq.id);
  const nextFaqs = exists
    ? state.faqs.map((f) => (f.id === faq.id ? { ...faq } : f))
    : [...state.faqs, { ...faq }];
  const audit = appendAudit(
    exists ? "marketplace.faq.updated" : "marketplace.faq.created",
    faq.id,
    `${exists ? "Updated" : "Added"} FAQ "${faq.question}"`,
    actor,
    "info",
  );
  state = {
    ...state,
    faqs: nextFaqs,
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function deleteMarketplaceFaq(faqId: string, actor: string): void {
  const target = state.faqs.find((f) => f.id === faqId);
  if (!target) return;
  const audit = appendAudit(
    "marketplace.faq.deleted",
    faqId,
    `Deleted FAQ "${target.question}"`,
    actor,
    "warning",
  );
  state = {
    ...state,
    faqs: state.faqs.filter((f) => f.id !== faqId),
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

export function resetMarketplaceDefaults(actor: string): void {
  const audit = appendAudit(
    "marketplace.reset",
    "storefront",
    "Reset storefront hero, FAQs, and merchandising overrides to defaults",
    actor,
    "warning",
  );
  state = {
    hero: { ...DEFAULT_MARKETPLACE_HERO },
    overridesById: {},
    faqs: DEFAULT_MARKETPLACE_FAQS.map((f) => ({ ...f })),
    auditHistory: [audit, ...state.auditHistory].slice(0, 100),
  };
  emit();
}

/* ------------------------------------------------------------------ */
/* Subscription Hook                                                   */
/* ------------------------------------------------------------------ */

export function useChallengeMarketplaceState(): ChallengeMarketplaceState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => DEFAULT_STATE,
  );
}
