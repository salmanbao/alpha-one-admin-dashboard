import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PurchaseRecord } from "@/lib/platform/cross-app-intake";
import type { Breach, Trader } from "@/lib/platform/mock-data";
import {
  buildPurchaseQueueCsvRows,
  buildQueuePurchases,
  computePurchaseQueueKpis,
  enrichPurchaseQueueRows,
  filterAndSortPurchaseQueue,
  validateQueueAuditReason,
} from "@/modules/challenges/purchase-queue-logic";

const NOW_MS = Date.parse("2026-12-31T02:00:00.000Z");

const SAMPLE_TRADERS: Trader[] = [
  {
    id: "tr-1",
    tenantId: "tenant-alpha",
    name: "Liam Smith",
    email: "liam@example.com",
    country: "UK",
    status: "active",
    joinedAt: "2026-01-01T00:00:00.000Z",
    challengePhase: "phase-1",
    accountBalance: 100000,
    equity: 102000,
    totalPnl: 2000,
    winRate: 60,
    trades: 18,
  },
  {
    id: "tr-2",
    tenantId: "tenant-alpha",
    name: "Emma Wilson",
    email: "emma@example.com",
    country: "US",
    status: "suspended",
    joinedAt: "2026-02-01T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 50000,
    equity: 48000,
    totalPnl: -2000,
    winRate: 45,
    trades: 12,
  },
];

const SAMPLE_BREACHES: Breach[] = [
  {
    id: "br-1",
    tenantId: "tenant-alpha",
    traderId: "tr-2",
    traderName: "Emma Wilson",
    accountId: "acc-2",
    type: "daily-drawdown",
    rule: "5% daily DD",
    triggeredAt: "2026-12-30T00:00:00.000Z",
    severity: "critical",
    status: "open",
  },
];

describe("purchase-queue-logic", () => {
  it("merges live cross-app intake ahead of seeded orders without duplicate orderIds", () => {
    const live: PurchaseRecord[] = [
      {
        id: "intake:1",
        tenantId: "tenant-alpha",
        traderId: "tr-1",
        traderName: "Liam Smith",
        accountName: "100K Pro",
        status: "pending",
        orderId: "ORD-88412",
        amount: 549,
        currency: "USD",
        challengeType: "2-Step Pro",
        method: "Card",
        createdAt: new Date(NOW_MS - 5 * 60_000).toISOString(),
        source: "cross-app-intake",
      },
    ];

    const built = buildQueuePurchases({
      tenantId: "tenant-alpha",
      livePurchases: live,
      traders: SAMPLE_TRADERS,
      nowMs: NOW_MS,
    });

    const matches = built.filter((b) => b.orderId === "ORD-88412");
    assert.equal(matches.length, 1);
    assert.equal(matches[0].queueSource, "cross-app-intake");
    assert.equal(built.length, 6);
  });

  it("enriches SLA statuses, compliance flags, holds, stages, and readyForProvisioning", () => {
    const items = buildQueuePurchases({
      tenantId: "tenant-alpha",
      livePurchases: [],
      traders: SAMPLE_TRADERS,
      nowMs: NOW_MS,
    });

    const enriched = enrichPurchaseQueueRows({
      items,
      allOps: {
        "ORD-88374": {
          provisioning: {
            triggeredAt: new Date(NOW_MS - 10 * 60_000).toISOString(),
            triggeredBy: "Sarah Chen",
          },
        },
        "ORD-88361": {
          refund: {
            amount: 549,
            currency: "USD",
            reason: "Duplicate charge",
            issuedAt: new Date(NOW_MS - 5 * 60_000).toISOString(),
            issuedBy: "Sarah Chen",
          },
        },
      },
      holdsByOrderId: {
        "ORD-88399": {
          orderId: "ORD-88399",
          reason: "Awaiting KYC document verification",
          heldBy: "Marcus Webb",
          heldAt: new Date(NOW_MS - 2 * 60_000).toISOString(),
        },
      },
      traders: SAMPLE_TRADERS,
      kyc: [{ traderId: "tr-1", status: "approved" }],
      breaches: SAMPLE_BREACHES,
      nowMs: NOW_MS,
    });

    const held = enriched.find((r) => r.item.orderId === "ORD-88399")!;
    assert.equal(held.stage, "on_hold");
    assert.equal(held.readyForProvisioning, false);

    const emma = enriched.find((r) => r.item.orderId === "ORD-88388")!;
    assert.ok(emma.riskFlags.includes("high_ticket_kyc"));
    assert.ok(emma.riskFlags.includes("open_breach"));
    assert.ok(emma.riskFlags.includes("suspended_trader"));
    assert.equal(emma.readyForProvisioning, false);

    const slaBreached = enriched.find((r) => r.item.orderId === "ORD-88388")!;
    assert.equal(slaBreached.slaStatus, "breached");
    assert.ok(slaBreached.riskFlags.includes("sla_breach"));

    const provisioned = enriched.find((r) => r.item.orderId === "ORD-88374")!;
    assert.equal(provisioned.stage, "provisioned");

    const refunded = enriched.find((r) => r.item.orderId === "ORD-88361")!;
    assert.equal(refunded.stage, "refunded");

    const kpis = computePurchaseQueueKpis(enriched);
    assert.equal(kpis.totalCount, 6);
    assert.equal(kpis.onHoldCount, 1);
    assert.equal(kpis.provisionedCount, 1);
    assert.equal(kpis.refundedCount, 1);
    assert.equal(kpis.needsActionCount, 3);
    assert.ok(kpis.slaBreachedCount >= 1);

    const byAmount = filterAndSortPurchaseQueue(enriched, {
      stage: "all",
      riskOnly: false,
      query: "",
      sortBy: "amount_desc",
    });
    assert.equal(byAmount[0].item.orderId, "ORD-88399");

    const riskOnly = filterAndSortPurchaseQueue(enriched, {
      stage: "all",
      riskOnly: true,
      query: "",
      sortBy: "risk_desc",
    });
    assert.ok(riskOnly.every((r) => r.riskFlags.length > 0));

    assert.ok(validateQueueAuditReason("short") !== null);
    assert.equal(validateQueueAuditReason("Awaiting passport copy"), null);

    const csv = buildPurchaseQueueCsvRows(enriched);
    assert.equal(csv.length, 6);
    assert.ok("Order ID" in csv[0]);
  });
});
