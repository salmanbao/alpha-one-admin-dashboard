import { beforeEach, describe, expect, it } from "vitest";
import {
  readPayouts,
  runPayoutOperation,
} from "./payout-store";

describe("payout operation dispatch", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("applies only the selected transition", () => {
    const pending = readPayouts().find((payout) => payout.status === "pending");
    expect(pending).toBeDefined();
    if (!pending) return;

    const priorHistoryCount = pending.history?.length ?? 0;
    const result = runPayoutOperation("reject", pending.id, "Platform Operator", "Duplicate request");

    expect(result.ok).toBe(true);
    const updated = readPayouts().find((payout) => payout.id === pending.id);
    expect(updated?.status).toBe("rejected");
    expect(updated?.history).toHaveLength(priorHistoryCount + 1);
    expect(updated?.history?.at(-1)).toMatchObject({
      from: "pending",
      to: "rejected",
      reason: "Duplicate request",
    });
  });
});
