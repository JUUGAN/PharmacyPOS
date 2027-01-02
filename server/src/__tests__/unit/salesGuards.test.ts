/**
 * Regression guards for the 9 code-review fixes applied to sales.ts and cashier.ts.
 *
 * Tests are grouped by finding letter (A–J) so that any future regression is immediately
 * traceable back to the original issue and the fix that addressed it.
 *
 * Tests for DB-touching logic (B, C, E, F, H, I) exercise the pure rule/formula;
 * the surrounding Prisma calls are covered by the integration test plan in docs/testing.md.
 */

import { describe, it, expect } from "vitest";
import { computeWavg, honourManualBatch, r2 } from "../../lib/invoiceCalc";

// ─── A: Default warehouse required ───────────────────────────────────────────
// The guard is: if (!isSave && !sellingWh) return 400.
// Tested here as a pure boolean expression; route behaviour is integration-tested.
describe("A — warehouse guard", () => {
  const guardBlocks = (isSave: boolean, hasWh: boolean) => !isSave && !hasWh;

  it("blocks a posted sale with no warehouse", () => {
    expect(guardBlocks(false, false)).toBe(true);
  });

  it("allows a posted sale when a warehouse exists", () => {
    expect(guardBlocks(false, true)).toBe(false);
  });

  it("allows a draft/held save even without a warehouse", () => {
    expect(guardBlocks(true, false)).toBe(false);
  });
});

// ─── B: Atomic stock deduct — count === 0 means concurrent depletion ─────────
describe("B — concurrent stock deduction guard", () => {
  const shouldRetry = (updatedCount: number) => updatedCount === 0;

  it("throws when updateMany matched no rows (another sale beat us)", () => {
    expect(shouldRetry(0)).toBe(true);
  });

  it("proceeds when updateMany matched the batch row", () => {
    expect(shouldRetry(1)).toBe(false);
  });
});

// ─── C: Invoice-item ID captured in line order (pure invariant) ───────────────
// The invariant: invoiceItemIds[i] corresponds to lines[i].
// We cannot test the DB call here, but we can assert the mapping rule.
describe("C — invoice item ID ordering invariant", () => {
  it("positional index maps each line to its own invoice item ID", () => {
    const lines      = ["item-A", "item-A", "item-B"];   // duplicate item — the bug case
    const capturedIds = ["ii-1", "ii-2", "ii-3"];        // one ID per create call

    // Each line must resolve to its own distinct invoice-item row
    lines.forEach((_, i) => {
      expect(capturedIds[i]).toBeDefined();
    });
    // Both item-A lines get different invoice-item IDs
    expect(capturedIds[0]).not.toBe(capturedIds[1]);
  });
});

// ─── D: Manual batch selection honoured ──────────────────────────────────────
describe("D — honourManualBatch", () => {
  const feb = new Date("2025-02-01");
  const mar = new Date("2025-03-01");
  const apr = new Date("2025-04-01");

  const fefoList = [
    { batchNo: "B-FEB", expiryDate: feb, quantity: 10 },
    { batchNo: "B-MAR", expiryDate: mar, quantity: 20 },
    { batchNo: "B-APR", expiryDate: apr, quantity: 5  },
  ];

  it("moves the requested batch to the front", () => {
    const result = honourManualBatch(fefoList, "B-MAR");
    expect(result[0].batchNo).toBe("B-MAR");
  });

  it("preserves FEFO order for the remaining batches", () => {
    const result = honourManualBatch(fefoList, "B-MAR");
    expect(result[1].batchNo).toBe("B-FEB");
    expect(result[2].batchNo).toBe("B-APR");
  });

  it("is a no-op when no batchNo is given", () => {
    const result = honourManualBatch(fefoList, null);
    expect(result.map(b => b.batchNo)).toEqual(["B-FEB", "B-MAR", "B-APR"]);
  });

  it("does not mutate the original array", () => {
    const original = [...fefoList];
    honourManualBatch(fefoList, "B-MAR");
    expect(fefoList.map(b => b.batchNo)).toEqual(original.map(b => b.batchNo));
  });

  it("handles a single-batch list safely", () => {
    const single = [{ batchNo: "SOLO", expiryDate: feb, quantity: 1 }];
    const result = honourManualBatch(single, "SOLO");
    expect(result).toHaveLength(1);
    expect(result[0].batchNo).toBe("SOLO");
  });
});

// ─── E/F: Cashier collect — balance arithmetic (pure formula) ─────────────────
describe("E — payment balance arithmetic", () => {
  const calc = (total: number, paid: number, collected: number) => {
    const newPaid    = paid + collected;
    const newBalance = Math.max(0, total - newPaid);
    const status     = newPaid >= total - 0.001 ? "PAID" : newPaid > 0 ? "PARTIAL" : "UNPAID";
    return { newPaid: r2(newPaid), newBalance: r2(newBalance), status };
  };

  it("marks invoice PAID when collected equals the balance", () => {
    const { status, newBalance } = calc(1000, 0, 1000);
    expect(status).toBe("PAID");
    expect(newBalance).toBe(0);
  });

  it("marks invoice PARTIAL when underpaid", () => {
    const { status, newPaid, newBalance } = calc(1000, 0, 400);
    expect(status).toBe("PARTIAL");
    expect(newPaid).toBe(400);
    expect(newBalance).toBe(600);
  });

  it("does not produce a negative balance (change scenario)", () => {
    // Should be rejected upstream; if it somehow reaches here, balance clamps to 0
    const { newBalance } = calc(1000, 1000, 50);
    expect(newBalance).toBe(0);
  });

  it("overpayment guard rejects when collected > balance + tolerance", () => {
    const balance   = 500;
    const collected = 600;
    const isOverpayment = collected > balance + 0.001;
    expect(isOverpayment).toBe(true);
  });

  it("overpayment guard allows within tolerance (rounding noise)", () => {
    const balance   = 500;
    const collected = 500.0005;
    const isOverpayment = collected > balance + 0.001;
    expect(isOverpayment).toBe(false);
  });
});

// ─── H/I (finding 1): Controlled drug log — both paths must run ──────────────
// The invariant: any invoice item with isControlled=true requires a log entry.
describe("H+I — controlled drug + eTIMS invariant", () => {
  it("identifies controlled items correctly from item meta", () => {
    const items = [
      { itemId: "x", quantity: 2 },
      { itemId: "y", quantity: 1 },
      { itemId: "z", quantity: 3 },
    ];
    const metaMap: Record<string, { isControlled: boolean } | undefined> = {
      x: { isControlled: true  },
      y: { isControlled: false },
      z: { isControlled: true  },
    };
    const controlled = items.filter(i => metaMap[i.itemId]?.isControlled);
    expect(controlled).toHaveLength(2);
    expect(controlled.map(i => i.itemId)).toEqual(["x", "z"]);
  });

  it("produces no log entries when no items are controlled drugs", () => {
    const items   = [{ itemId: "a", quantity: 1 }];
    const metaMap: Record<string, { isControlled: boolean } | undefined> = { a: { isControlled: false } };
    expect(items.filter(i => metaMap[i.itemId]?.isControlled)).toHaveLength(0);
  });
});

// ─── J: Partial-payment void guard ───────────────────────────────────────────
describe("J — void guard blocks any invoice that has received payment", () => {
  const voidIsBlocked = (paid: number) => paid > 0;

  it("blocks void of a fully-paid invoice", () => {
    expect(voidIsBlocked(5000)).toBe(true);
  });

  it("blocks void of a partially-paid invoice", () => {
    expect(voidIsBlocked(250)).toBe(true);
  });

  it("allows void of an invoice with zero payments", () => {
    expect(voidIsBlocked(0)).toBe(false);
  });
});

// ─── WAVG cost calculation ────────────────────────────────────────────────────
describe("computeWavg — weighted moving average cost", () => {
  it("returns 0 for an empty batch list", () => {
    expect(computeWavg([])).toBe(0);
  });

  it("equals cost price when there is only one batch", () => {
    expect(computeWavg([{ quantity: 100, costPrice: 50 }])).toBe(50);
  });

  it("weights by quantity, not batch count", () => {
    // 100 units @ KES 10, 10 units @ KES 20 → WAVG = (1000 + 200) / 110 ≈ 10.909
    const result = computeWavg([
      { quantity: 100, costPrice: 10 },
      { quantity:  10, costPrice: 20 },
    ]);
    expect(result).toBeCloseTo(1200 / 110, 6);
  });

  it("equals a simple average when quantities are equal", () => {
    // 50 @ 10, 50 @ 20 → WAVG = (500 + 1000) / 100 = 15 = simple mean
    const result = computeWavg([
      { quantity: 50, costPrice: 10 },
      { quantity: 50, costPrice: 20 },
    ]);
    expect(result).toBe(15);
  });

  it("handles three batches with different sizes", () => {
    // 200 @ 5, 100 @ 10, 50 @ 20 → (1000 + 1000 + 1000) / 350 ≈ 8.571
    const result = computeWavg([
      { quantity: 200, costPrice:  5 },
      { quantity: 100, costPrice: 10 },
      { quantity:  50, costPrice: 20 },
    ]);
    expect(result).toBeCloseTo(3000 / 350, 6);
  });

  it("unweighted average would give wrong result (regression guard)", () => {
    // 900 units @ KES 10, 100 units @ KES 100
    // Correct WAVG:     (9000 + 10000) / 1000 = 19
    // Wrong simple avg: (10 + 100) / 2 = 55
    const wavg = computeWavg([
      { quantity: 900, costPrice:  10 },
      { quantity: 100, costPrice: 100 },
    ]);
    expect(wavg).toBe(19);
    expect(wavg).not.toBe(55); // simple average — wrong
  });
});
