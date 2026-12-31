import { describe, it, expect } from "vitest";
import { r2, calcTotals } from "../../lib/invoiceCalc";

// ─── r2 ───────────────────────────────────────────────────────────────────────

describe("r2 — 2-decimal rounding", () => {
  it("rounds at the 2nd decimal place", () => {
    // Note: 1.005 in IEEE 754 is actually 1.00499..., so Math.round gives 1.00 (not 1.01).
    // Use values that don't hit the float boundary.
    expect(r2(1.006)).toBe(1.01);
    expect(r2(1.004)).toBe(1.00);
    expect(r2(1.995)).toBe(2.00);
  });

  it("fixes floating-point drift", () => {
    expect(r2(0.1 + 0.2)).toBe(0.30);
  });

  it("passes through whole numbers and zero", () => {
    expect(r2(100)).toBe(100);
    expect(r2(0)).toBe(0);
  });

  it("handles negative values", () => {
    expect(r2(-1.005)).toBe(-1.00); // Math.round(-1.005 * 100) / 100 = -1.00
  });
});

// ─── calcTotals ───────────────────────────────────────────────────────────────

const item = (overrides: Partial<Parameters<typeof calcTotals>[0][0]> = {}) => ({
  itemId: "test-item",
  quantity: 1,
  unitPrice: 100,
  ...overrides,
});

describe("calcTotals — basic arithmetic", () => {
  it("single item, no tax, no discount", () => {
    const result = calcTotals([item()]);
    expect(result.subTotal).toBe(100);
    expect(result.discount).toBe(0);
    expect(result.taxAmount).toBe(0);
    expect(result.total).toBe(100);
    expect(result.invoiceDiscount).toBe(0);
  });

  it("quantity multiplied correctly", () => {
    const result = calcTotals([item({ quantity: 3, unitPrice: 50 })]);
    expect(result.subTotal).toBe(150);
    expect(result.total).toBe(150);
  });

  it("sums multiple lines", () => {
    const result = calcTotals([
      item({ itemId: "a", quantity: 2, unitPrice: 50 }),
      item({ itemId: "b", quantity: 1, unitPrice: 200 }),
    ]);
    expect(result.subTotal).toBe(300);
    expect(result.total).toBe(300);
    expect(result.lines).toHaveLength(2);
  });
});

describe("calcTotals — discounts", () => {
  it("applies line discount as percentage of gross", () => {
    const result = calcTotals([item({ discount: 10 })]);
    expect(result.discount).toBe(10);
    expect(result.total).toBe(90);
    expect(result.lines[0].discountAmt).toBe(10);
  });

  it("applies invoice-level discount after line totals", () => {
    const result = calcTotals([item()], 25);
    expect(result.total).toBe(75);
    expect(result.invoiceDiscount).toBe(25);
  });

  it("100% line discount yields zero total", () => {
    const result = calcTotals([item({ discount: 100 })]);
    expect(result.total).toBe(0);
    expect(result.discount).toBe(100);
  });

  it("invoice discount cannot push total below zero", () => {
    const result = calcTotals([item({ unitPrice: 10 })], 999);
    expect(result.total).toBe(0);
  });
});

describe("calcTotals — tax (VAT)", () => {
  it("applies 16% VAT on the full price (no discount)", () => {
    const result = calcTotals([item({ taxRate: 16 })]);
    expect(result.taxAmount).toBe(16);
    expect(result.total).toBe(116);
    expect(result.lines[0].taxAmount).toBe(16);
    expect(result.lines[0].lineTotal).toBe(116);
  });

  it("tax is calculated on after-discount amount", () => {
    // 100 gross - 10% disc = 90 taxable, then 16% VAT = 14.40, total = 104.40
    const result = calcTotals([item({ discount: 10, taxRate: 16 })]);
    expect(result.discount).toBe(10);
    expect(result.taxAmount).toBe(r2(90 * 0.16)); // 14.40
    expect(result.total).toBe(r2(90 + 90 * 0.16)); // 104.40
  });

  it("zero tax rate produces no tax", () => {
    const result = calcTotals([item({ taxRate: 0 })]);
    expect(result.taxAmount).toBe(0);
    expect(result.total).toBe(100);
  });
});

describe("calcTotals — rounding edge cases", () => {
  it("rounds per-line gross correctly (3 × 3.333 = 10.00)", () => {
    // r2(3 * 3.333) = r2(9.999) = 10.00
    const result = calcTotals([item({ quantity: 3, unitPrice: 3.333 })]);
    expect(result.subTotal).toBe(10.0);
    expect(result.total).toBe(10.0);
  });

  it("tax amount is rounded before accumulation", () => {
    // 100 × 10% = 10.00 exactly — no drift
    const result = calcTotals([item({ taxRate: 10 })]);
    expect(result.taxAmount).toBe(10.0);
    expect(result.total).toBe(110.0);
  });

  it("line totals match per-line data", () => {
    const result = calcTotals([item({ quantity: 2, unitPrice: 75, taxRate: 16 })]);
    const line = result.lines[0];
    // gross = 150, tax = r2(150 * 0.16) = 24, lineTotal = 174
    expect(line.lineTotal).toBe(174);
    expect(line.taxAmount).toBe(24);
    expect(line.discountAmt).toBe(0);
  });
});

describe("calcTotals — zero/empty edge cases", () => {
  it("handles zero unit price", () => {
    const result = calcTotals([item({ unitPrice: 0, quantity: 10 })]);
    expect(result.total).toBe(0);
    expect(result.subTotal).toBe(0);
    expect(result.taxAmount).toBe(0);
  });

  it("invoice discount of zero is a no-op", () => {
    const noDiscount = calcTotals([item()]);
    const zeroDiscount = calcTotals([item()], 0);
    expect(noDiscount.total).toBe(zeroDiscount.total);
  });
});
