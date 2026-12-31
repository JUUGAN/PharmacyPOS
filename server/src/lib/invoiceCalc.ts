/** Shared invoice calculation utilities — used by sales routes and unit tests. */

export const r2 = (n: number): number => Math.round(n * 100) / 100;

export interface InvoiceLineInput {
  itemId: string;
  uomId?: string;
  uomFactor?: number;
  quantity: number;
  unitPrice: number;
  discount?: number;
  taxRate?: number;
  batchNo?: string;
}

export interface CalcLine extends InvoiceLineInput {
  taxAmount: number;
  lineTotal: number;
  discountAmt: number;
}

export interface CalcResult {
  lines: CalcLine[];
  subTotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  invoiceDiscount: number;
}

/**
 * Calculate invoice totals from line items plus an optional invoice-level discount.
 * Tax is applied on the after-discount (net) amount per line.
 * All monetary values are rounded to 2 decimal places at every boundary.
 */
export function calcTotals(items: InvoiceLineInput[], invoiceDiscount = 0): CalcResult {
  let subTotal = 0, taxAmount = 0, discount = 0;
  const lines: CalcLine[] = items.map(i => {
    const gross     = r2(i.quantity * i.unitPrice);
    const discAmt   = r2(gross * ((i.discount ?? 0) / 100));
    const taxable   = r2(gross - discAmt);
    const tax       = r2(taxable * ((i.taxRate ?? 0) / 100));
    const lineTotal = r2(taxable + tax);
    subTotal  += gross;
    discount  += discAmt;
    taxAmount += tax;
    return { ...i, taxAmount: r2(tax), lineTotal, discountAmt: r2(discAmt) };
  });
  subTotal  = r2(subTotal);
  discount  = r2(discount);
  taxAmount = r2(taxAmount);
  const total = r2(Math.max(0, subTotal - discount + taxAmount - invoiceDiscount));
  return { lines, subTotal, discount, taxAmount, total, invoiceDiscount: r2(invoiceDiscount) };
}
