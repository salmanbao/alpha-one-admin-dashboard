import { beforeEach, describe, expect, it } from "vitest";
import {
  readTransactions,
  refundTransaction,
  retryTransaction,
} from "./transaction-store";

describe("platform transaction actions", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("records a linked negative refund and marks the original revenue refunded", () => {
    const result = refundTransaction("tx-005", "Platform Operator", "Duplicate charge");

    expect(result.ok).toBe(true);
    const transactions = readTransactions();
    const original = transactions.find((transaction) => transaction.id === "tx-005");
    const refunds = transactions.filter(
      (transaction) => transaction.relatedTransactionId === "tx-005",
    );

    expect(original?.status).toBe("refunded");
    expect(original?.amount).toBe(125000);
    expect(original?.refundTransactionId).toBe(refunds[0]?.id);
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({
      type: "refund",
      amount: -125000,
      currency: "USD",
      status: "completed",
      relatedTransactionId: "tx-005",
    });
  });

  it("rejects ineligible and duplicate refunds", () => {
    expect(refundTransaction("tx-001", "Platform Operator", "Invalid refund").ok).toBe(false);
    expect(refundTransaction("tx-005", "Platform Operator", "Duplicate charge").ok).toBe(true);
    expect(refundTransaction("tx-005", "Platform Operator", "Duplicate charge").ok).toBe(false);
    expect(
      readTransactions().filter((transaction) => transaction.relatedTransactionId === "tx-005"),
    ).toHaveLength(1);
  });

  it("only retries pending or failed transactions", () => {
    expect(retryTransaction("tx-001", "Platform Operator").ok).toBe(false);
    expect(retryTransaction("tx-004", "Platform Operator").ok).toBe(true);
    expect(readTransactions().find((transaction) => transaction.id === "tx-004")?.status)
      .toBe("processing");
  });
});
