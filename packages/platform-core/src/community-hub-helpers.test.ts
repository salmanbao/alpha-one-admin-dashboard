import assert from "node:assert/strict";
import test from "node:test";
import {
  countAnnouncementsByTag,
  estimateRecurringCommission,
  filterAnnouncementsFeed,
  filterReferralLedger,
  resolvePartnerTier,
  type AnnouncementFeedRecord,
  type ReferralLedgerRecord,
} from "./community-hub-helpers";

test("resolvePartnerTier resolves current tier, next tier, and progression percentage", () => {
  const silver = resolvePartnerTier(18);
  assert.equal(silver.currentTier.id, "silver");
  assert.equal(silver.currentTier.ratePct, 15);
  assert.equal(silver.nextTier?.id, "gold");
  assert.equal(silver.referralsToNextTier, 7);
  assert.equal(silver.progressToNextPct, 53);

  const institutional = resolvePartnerTier(65);
  assert.equal(institutional.currentTier.id, "institutional");
  assert.equal(institutional.nextTier, null);
  assert.equal(institutional.progressToNextPct, 100);
});

test("estimateRecurringCommission computes monthly and annual partner payouts accurately", () => {
  const est = estimateRecurringCommission(10, 549, 15);
  assert.equal(est.monthlyCommissionUsd, 823.5);
  assert.equal(est.annualCommissionUsd, 9882);
  assert.equal(est.effectiveRatePct, 15);
});

test("filterReferralLedger filters by status and search query", () => {
  const sample: ReferralLedgerRecord[] = [
    {
      id: "REF-101",
      traderMask: "L. Mercer",
      country: "UK",
      planName: "$200K Prime Institutional",
      accountPhase: "Funded Live",
      orderUsd: 1049,
      commissionUsd: 157.35,
      payoutStatus: "Claimable",
      enrolledAt: "2026-12-02",
    },
    {
      id: "REF-102",
      traderMask: "K. Tanaka",
      country: "JP",
      planName: "$100K Pro Standard",
      accountPhase: "Evaluation",
      orderUsd: 549,
      commissionUsd: 82.35,
      payoutStatus: "Settled",
      enrolledAt: "2026-11-26",
    },
  ];

  assert.equal(filterReferralLedger(sample, "Claimable").length, 1);
  assert.equal(filterReferralLedger(sample, "ALL", "tanaka").length, 1);
  assert.equal(filterReferralLedger(sample, "Funded Live", "JP").length, 0);
});

test("filterAnnouncementsFeed and countAnnouncementsByTag order pinned items first and summarize counts", () => {
  const feed: AnnouncementFeedRecord[] = [
    {
      id: "a1",
      tag: "Risk Policy",
      title: "Holiday Margin Notice",
      summary: "Weekend protection reminder",
      date: "2026-11-22",
      pinned: false,
    },
    {
      id: "a2",
      tag: "Platform Upgrade",
      title: "Bridge Latency Upgrade",
      summary: "LD4 and NY4 updated",
      date: "2026-12-01",
      pinned: true,
    },
  ];

  const all = filterAnnouncementsFeed(feed, { tagFilter: "ALL" });
  assert.equal(all[0].id, "a2");
  assert.equal(filterAnnouncementsFeed(feed, { tagFilter: "ALL", pinnedOnly: true }).length, 1);
  assert.equal(filterAnnouncementsFeed(feed, { tagFilter: "Risk Policy", query: "weekend" }).length, 1);

  const counts = countAnnouncementsByTag(feed);
  assert.equal(counts.total, 2);
  assert.equal(counts.pinned, 1);
  assert.equal(counts.byTag["Platform Upgrade"], 1);
});
