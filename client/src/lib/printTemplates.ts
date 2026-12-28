/* ─── Print Template Library ─────────────────────────────────────────────────
   All print functions open a new browser window with full standalone HTML.
   The window auto-prints after a short delay and also shows Print/Close buttons.
   ────────────────────────────────────────────────────────────────────────── */

export interface PrintSettings {
  pharmacyName: string;
  address: string;
  phone: string;
  email: string;
  county: string;
  vatRate: number;
  logo: string;
  currency: string;
}

function openPrintWindow(html: string): void {
  const w = window.open("", "_blank", "width=960,height=760");
  if (!w) { alert("Please allow pop-ups to print."); return; }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 450);
}

function fmt(n: number, cur = "KES") { return `${cur} ${n.toLocaleString("en-KE", { minimumFractionDigits: 2 })}`; }
function fmtDate(d: string | Date) { return new Date(d).toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" }); }
function fmtDateTime(d: string | Date) {
  const dt = new Date(d);
  return dt.toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" }) + "  " +
    dt.toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" });
}

// ─── Shared A4 CSS ─────────────────────────────────────────────────────────────
const A4_CSS = `
*{margin:0;padding:0;box-sizing:border-box;}
body{font-family:'Segoe UI',Arial,Helvetica,sans-serif;color:#1a1a2e;background:#fff;font-size:12px;line-height:1.5;}
.page{max-width:210mm;margin:0 auto;padding:14mm 18mm 10mm;}
h1,h2,h3{margin:0;}
table{width:100%;border-collapse:collapse;}
.no-print{padding:12px;background:#f1f5f9;text-align:center;border-top:1px solid #e2e8f0;}
.no-print button{padding:9px 22px;border:none;border-radius:7px;cursor:pointer;font-size:13px;font-weight:600;margin:0 6px;}
.btn-print{background:#0CB5A5;color:#fff;}
.btn-close{background:#e2e8f0;color:#374151;}
@media print{
  @page{size:A4;margin:0;}
  body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .page{padding:10mm 14mm;}
  .no-print{display:none!important;}
}`;

// ─── Shared Thermal CSS ────────────────────────────────────────────────────────
const THERMAL_CSS = `
*{margin:0;padding:0;box-sizing:border-box;}
body{font-family:'Courier New',Courier,monospace;color:#000;background:#fff;font-size:12px;}
.receipt{width:72mm;margin:0 auto;padding:3mm 2mm;}
.c{text-align:center;}.r{text-align:right;}.l{text-align:left;}
.b{font-weight:bold;}.lg{font-size:15px;font-weight:bold;}.sm{font-size:10px;}
.sep{border-top:1px dashed #000;margin:5px 0;}
.sep2{border-top:2px solid #000;margin:5px 0;}
.row{display:flex;justify-content:space-between;padding:1px 0;}
.no-print{padding:12px;background:#f1f5f9;text-align:center;border-top:1px solid #e2e8f0;width:100%;max-width:72mm;margin:0 auto;}
.no-print button{padding:7px 18px;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:600;margin:0 4px;}
.btn-print{background:#0CB5A5;color:#fff;}.btn-close{background:#e2e8f0;color:#374151;}
@media print{
  @page{size:80mm auto;margin:0;}
  body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .no-print{display:none!important;}
}`;

// ─── Company Header (A4) ───────────────────────────────────────────────────────
function companyHeader(ps: PrintSettings, docTitle: string, docNo: string, docDate: string, extra: string): string {
  const logoHtml = ps.logo
    ? `<img src="${ps.logo}" alt="Logo" style="max-height:64px;max-width:150px;object-fit:contain;" />`
    : `<div style="width:60px;height:60px;background:#1E3A5F;border-radius:10px;display:flex;align-items:center;justify-content:center;color:white;font-size:22px;font-weight:800;">${(ps.pharmacyName || "MP").slice(0, 2).toUpperCase()}</div>`;

  return `
  <div style="display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:16px;border-bottom:3px solid #0CB5A5;margin-bottom:20px;">
    <div style="display:flex;align-items:center;gap:14px;">
      ${logoHtml}
      <div>
        <div style="font-size:19px;font-weight:800;color:#1E3A5F;">${ps.pharmacyName || "MediFlow Pharmacy"}</div>
        ${ps.address ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${ps.address}${ps.county ? `, ${ps.county}` : ""}</div>` : ""}
        <div style="font-size:11px;color:#64748b;">${[ps.phone, ps.email].filter(Boolean).join("  ·  ")}</div>
      </div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:24px;font-weight:800;color:#1E3A5F;letter-spacing:-0.5px;">${docTitle}</div>
      <div style="font-size:15px;font-weight:700;color:#0CB5A5;margin-top:4px;">${docNo}</div>
      <div style="font-size:11px;color:#64748b;line-height:2;margin-top:3px;">${docDate}${extra}</div>
    </div>
  </div>`;
}

// ─── Status Badge HTML ─────────────────────────────────────────────────────────
function statusBadge(status: string): string {
  const map: Record<string, string> = {
    PAID: "background:#d1fae5;color:#065f46;",
    PARTIAL: "background:#fef3c7;color:#92400e;",
    UNPAID: "background:#fee2e2;color:#991b1b;",
    POSTED: "background:#dbeafe;color:#1e40af;",
    DRAFT: "background:#f3f4f6;color:#374151;",
    VOID: "background:#fee2e2;color:#991b1b;",
    SUBMITTED: "background:#dbeafe;color:#1e40af;",
    RECEIVED: "background:#d1fae5;color:#065f46;",
    CANCELLED: "background:#fee2e2;color:#991b1b;",
  };
  const style = map[status] ?? "background:#f3f4f6;color:#374151;";
  return `<span style="${style}padding:2px 10px;border-radius:999px;font-size:11px;font-weight:600;">${status}</span>`;
}

// ─── Info Grid (A4) ────────────────────────────────────────────────────────────
function infoGrid(left: string[][], right: string[][]): string {
  const col = (rows: string[][]) => rows.map(([k, v]) => v
    ? `<div style="font-size:12px;color:#374151;padding:2px 0;"><span style="color:#64748b;">${k}: </span><span style="font-weight:500;">${v}</span></div>`
    : ""
  ).join("");
  return `
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px;">
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;margin-bottom:8px;">BILL TO / DETAILS</div>
      ${col(left)}
    </div>
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;margin-bottom:8px;">DOCUMENT INFO</div>
      ${col(right)}
    </div>
  </div>`;
}

// ─── Totals Block (A4) ─────────────────────────────────────────────────────────
function totalsBlock(rows: Array<{ label: string; value: string; bold?: boolean; color?: string; divider?: boolean }>): string {
  return `
  <div style="display:flex;justify-content:flex-end;margin:16px 0;">
    <div style="width:290px;border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;background:#f8fafc;">
      ${rows.map(r => r.divider
        ? `<div style="border-top:${r.bold ? "2px solid #1E3A5F" : "1px solid #e2e8f0"};margin:7px 0;"></div>`
        : `<div style="display:flex;justify-content:space-between;padding:4px 0;font-size:${r.bold ? "14px" : "12px"};font-weight:${r.bold ? "700" : "400"};color:${r.color || (r.bold ? "#1E3A5F" : "#374151")};">
            <span>${r.label}</span><span>${r.value}</span>
           </div>`
      ).join("")}
    </div>
  </div>`;
}

// ─── Signatures Row (A4) ───────────────────────────────────────────────────────
function signaturesRow(labels: string[]): string {
  return `
  <div style="display:flex;justify-content:space-between;margin-top:38px;padding-top:14px;">
    ${labels.map(l => `
      <div style="text-align:center;">
        <div style="border-top:1px solid #cbd5e1;width:160px;padding-top:5px;font-size:10px;color:#64748b;">${l}</div>
      </div>`).join("")}
  </div>`;
}

// ─── Print Footer (A4) ────────────────────────────────────────────────────────
function printFooter(ps: PrintSettings, note?: string): string {
  return `
  <div style="margin-top:24px;padding-top:10px;border-top:1px solid #e2e8f0;text-align:center;font-size:10px;color:#94a3b8;">
    ${note ? `<div style="margin-bottom:4px;">${note}</div>` : ""}
    ${ps.pharmacyName} · ${ps.address} · ${ps.phone} · Printed ${new Date().toLocaleDateString("en-KE")}
  </div>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// SALES INVOICE — A4
// ─────────────────────────────────────────────────────────────────────────────
export function printSalesInvoiceA4(invoice: any, ps: PrintSettings): void {
  const cur = ps.currency || "KES";
  const fmtK = (n: number) => fmt(n, cur);

  const itemRows = (invoice.items ?? []).map((it: any, i: number) => `
    <tr>
      <td style="padding:9px 10px;text-align:center;color:#94a3b8;font-size:11px;">${i + 1}</td>
      <td style="padding:9px 10px;">
        <div style="font-weight:500;color:#1a1a2e;">${it.item?.name ?? ""}</div>
        ${it.item?.genericName ? `<div style="font-size:10px;color:#94a3b8;">${it.item.genericName}</div>` : ""}
      </td>
      <td style="padding:9px 10px;font-family:monospace;font-size:11px;color:#0CB5A5;">${it.item?.code ?? ""}</td>
      <td style="padding:9px 10px;text-align:center;color:#64748b;">${it.item?.uom?.code ?? ""}</td>
      <td style="padding:9px 10px;text-align:right;">${it.quantity}</td>
      <td style="padding:9px 10px;text-align:right;">${fmtK(it.unitPrice)}</td>
      <td style="padding:9px 10px;text-align:right;color:${(it.discount ?? 0) > 0 ? "#f59e0b" : "#94a3b8"};">${(it.discount ?? 0) > 0 ? `${it.discount}%` : "—"}</td>
      <td style="padding:9px 10px;text-align:right;font-weight:600;">${fmtK(it.lineTotal ?? it.quantity * it.unitPrice)}</td>
    </tr>
  `).join("");

  const paymentsHtml = (invoice.payments ?? []).length ? `
    <div style="margin-top:14px;padding:12px 16px;background:#f0fdf4;border-radius:8px;border:1px solid #bbf7d0;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#065f46;margin-bottom:8px;">Payment History</div>
      ${(invoice.payments ?? []).map((p: any) => `
        <div style="display:flex;justify-content:space-between;font-size:12px;padding:2px 0;color:#374151;">
          <span>${p.method}${p.mpesaRef ? " · " + p.mpesaRef : ""}${p.chequeNo ? " · Chq " + p.chequeNo : ""} — ${fmtDate(p.date)}</span>
          <span style="font-weight:600;">${fmtK(p.amount)}</span>
        </div>`).join("")}
    </div>` : "";

  const totals = [
    ...(((invoice.subTotal ?? 0) !== (invoice.total ?? 0) && (invoice.subTotal ?? 0) > 0)
      ? [{ label: "Subtotal", value: fmtK(invoice.subTotal ?? 0) }] : []),
    ...((invoice.discount ?? 0) > 0 ? [{ label: "Line Discounts", value: `-${fmtK(invoice.discount ?? 0)}`, color: "#f59e0b" }] : []),
    ...((invoice.invoiceDiscount ?? 0) > 0 ? [{ label: "Invoice Discount", value: `-${fmtK(invoice.invoiceDiscount ?? 0)}`, color: "#f59e0b" }] : []),
    ...((invoice.taxAmount ?? 0) > 0 ? [{ label: `VAT (${ps.vatRate || ""}%)`, value: fmtK(invoice.taxAmount ?? 0) }] : []),
    { divider: true, label: "", value: "", bold: true },
    { label: "TOTAL", value: fmtK(invoice.total ?? 0), bold: true },
    ...(((invoice.paid ?? 0) > 0) ? [{ label: "Amount Paid", value: fmtK(invoice.paid ?? 0), color: "#16a34a" }] : []),
    ...(((invoice.balance ?? 0) > 0.001) ? [{ label: "Balance Due", value: fmtK(invoice.balance ?? 0), bold: true, color: "#dc2626" }] : []),
  ];

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${invoice.invoiceNo}</title><style>${A4_CSS}</style></head><body>
<div class="page">
  ${companyHeader(ps, "TAX INVOICE", invoice.invoiceNo,
    `Date: ${fmtDate(invoice.date)}`,
    `${invoice.dueDate ? `<br/>Due: ${fmtDate(invoice.dueDate)}` : ""}<br/>${statusBadge(invoice.paymentStatus ?? "UNPAID")}`
  )}
  ${infoGrid(
    [["Customer", invoice.customer?.name ?? "Walk-in Customer"],
     ["Code", invoice.customer?.code ?? ""],
     ["Phone", invoice.customer?.phone ?? ""]],
    [["Branch", invoice.branch?.name ?? ""],
     ["Prescription", invoice.prescriptionNo ?? ""],
     ["Doctor", invoice.doctorName ?? ""]]
  )}
  <table>
    <thead>
      <tr style="background:#1E3A5F;color:#fff;">
        <th style="padding:10px;text-align:center;font-size:11px;width:34px;">#</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Description</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Code</th>
        <th style="padding:10px;text-align:center;font-size:11px;">UoM</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Qty</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Unit Price</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Disc</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Amount</th>
      </tr>
    </thead>
    <tbody style="background:#fff;">
      ${itemRows || `<tr><td colspan="8" style="padding:18px;text-align:center;color:#94a3b8;">No items</td></tr>`}
    </tbody>
  </table>
  ${totalsBlock(totals)}
  ${paymentsHtml}
  ${invoice.notes ? `<div style="margin-top:14px;padding:10px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:12px;color:#78350f;">📝 Notes: ${invoice.notes}</div>` : ""}
  ${signaturesRow(["Authorized Signature", "Cashier / Served By", "Received By / Date"])}
  ${printFooter(ps, "Thank you for choosing " + (ps.pharmacyName || "our pharmacy") + ". Please keep this receipt for your records.")}
</div>
<div class="no-print">
  <button class="btn-print" onclick="window.print()">🖨 Print</button>
  <button class="btn-close" onclick="window.close()">Close</button>
</div>
</body></html>`;
  openPrintWindow(html);
}

// ─────────────────────────────────────────────────────────────────────────────
// SALES INVOICE — 80mm Thermal Receipt
// ─────────────────────────────────────────────────────────────────────────────
export function printSalesInvoiceThermal(invoice: any, ps: PrintSettings): void {
  const cur = ps.currency || "KES";
  const fmtN = (n: number) => n.toLocaleString("en-KE", { minimumFractionDigits: 2 });

  const logoHtml = ps.logo
    ? `<img src="${ps.logo}" alt="" style="max-width:50mm;max-height:18mm;margin-bottom:3px;" />`
    : "";

  const itemRows = (invoice.items ?? []).map((it: any) => {
    const disc = it.discount > 0 ? ` (-${it.discount}%)` : "";
    return `
      <div>${it.item?.name ?? ""}${disc}</div>
      <div class="row sm"><span>  ${it.quantity} ${it.item?.uom?.code ?? ""} × ${fmtN(it.unitPrice)}</span><span>${fmtN(it.lineTotal ?? it.quantity * it.unitPrice)}</span></div>`;
  }).join("");

  const payments = (invoice.payments ?? []);
  const totalPaid = payments.reduce((s: number, p: any) => s + p.amount, 0);
  const cashPayment = payments.find((p: any) => p.method === "CASH");
  const change = cashPayment ? Math.max(0, totalPaid - (invoice.total ?? 0)) : 0;

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${invoice.invoiceNo}</title><style>${THERMAL_CSS}</style></head><body>
<div class="receipt">
  <div class="c">${logoHtml}
    <div class="lg">${ps.pharmacyName || "MediFlow Pharmacy"}</div>
    ${ps.address ? `<div class="sm">${ps.address}${ps.county ? `, ${ps.county}` : ""}</div>` : ""}
    ${ps.phone ? `<div class="sm">Tel: ${ps.phone}</div>` : ""}
    ${ps.email ? `<div class="sm">${ps.email}</div>` : ""}
  </div>
  <div class="sep"></div>
  <div class="c">
    <div class="b">RECEIPT</div>
    <div>${invoice.invoiceNo}</div>
    <div class="sm">${fmtDateTime(invoice.date)}</div>
  </div>
  <div class="sep"></div>
  <div class="sm">Customer: ${invoice.customer?.name ?? "Walk-in"}</div>
  ${invoice.prescriptionNo ? `<div class="sm">Rx: ${invoice.prescriptionNo}</div>` : ""}
  <div class="sep"></div>
  ${itemRows}
  <div class="sep"></div>
  ${((invoice.subTotal ?? 0) > 0 && (invoice.subTotal ?? 0) !== (invoice.total ?? 0)) ? `<div class="row"><span>Subtotal</span><span>${fmtN(invoice.subTotal)}</span></div>` : ""}
  ${(invoice.taxAmount ?? 0) > 0 ? `<div class="row sm"><span>VAT (${ps.vatRate}%)</span><span>${fmtN(invoice.taxAmount)}</span></div>` : ""}
  ${(invoice.discount ?? 0) > 0 ? `<div class="row sm"><span>Discount</span><span>-${fmtN(invoice.discount)}</span></div>` : ""}
  ${(invoice.invoiceDiscount ?? 0) > 0 ? `<div class="row sm"><span>Invoice Disc.</span><span>-${fmtN(invoice.invoiceDiscount)}</span></div>` : ""}
  <div class="sep2"></div>
  <div class="row b" style="font-size:14px;"><span>TOTAL</span><span>${cur} ${fmtN(invoice.total ?? 0)}</span></div>
  <div class="sep2"></div>
  ${payments.map((p: any) => `<div class="row"><span>${p.method}${p.mpesaRef ? " " + p.mpesaRef : ""}</span><span>${fmtN(p.amount)}</span></div>`).join("")}
  ${change > 0 ? `<div class="row b"><span>CHANGE</span><span>${fmtN(change)}</span></div>` : ""}
  <div class="sep"></div>
  <div class="c sm">
    <div>Thank you for your business!</div>
    <div>Please come again.</div>
    <div style="margin-top:5px;">This is your official receipt.</div>
    <div>${new Date().toLocaleDateString("en-KE")}</div>
  </div>
</div>
<div class="no-print">
  <button class="btn-print" onclick="window.print()">🖨 Print Thermal</button>
  <button class="btn-close" onclick="window.close()">Close</button>
</div>
</body></html>`;
  openPrintWindow(html);
}

// ─────────────────────────────────────────────────────────────────────────────
// PURCHASE ORDER — A4
// ─────────────────────────────────────────────────────────────────────────────
export function printPurchaseOrderA4(po: any, ps: PrintSettings): void {
  const cur = ps.currency || "KES";
  const fmtK = (n: number) => fmt(n, cur);
  const grandTotal = (po.items ?? []).reduce((s: number, it: any) => s + it.quantity * it.unitCost, 0);

  const itemRows = (po.items ?? []).map((it: any, i: number) => `
    <tr>
      <td style="padding:9px 10px;text-align:center;color:#94a3b8;font-size:11px;">${i + 1}</td>
      <td style="padding:9px 10px;">
        <div style="font-weight:500;">${it.item?.name ?? ""}</div>
      </td>
      <td style="padding:9px 10px;font-family:monospace;font-size:11px;color:#0CB5A5;">${it.item?.code ?? ""}</td>
      <td style="padding:9px 10px;text-align:center;color:#64748b;">${it.item?.uom?.code ?? ""}</td>
      <td style="padding:9px 10px;text-align:right;">${it.quantity}</td>
      <td style="padding:9px 10px;text-align:right;">${fmtK(it.unitCost)}</td>
      <td style="padding:9px 10px;text-align:right;font-weight:600;">${fmtK(it.quantity * it.unitCost)}</td>
      <td style="padding:9px 10px;text-align:right;color:#16a34a;">${it.received ?? 0}</td>
    </tr>
  `).join("");

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${po.poNo}</title><style>${A4_CSS}</style></head><body>
<div class="page">
  ${companyHeader(ps, "LOCAL PURCHASE ORDER", po.poNo,
    `Date: ${fmtDate(po.date)}`,
    `${po.expectedDate ? `<br/>Expected: ${fmtDate(po.expectedDate)}` : ""}<br/>${statusBadge(po.status)}`
  )}
  ${infoGrid(
    [["Supplier", po.supplier?.name ?? ""], ["Code", po.supplier?.code ?? ""]],
    [["Branch", po.branch?.name ?? ""], ["Our Ref", po.poNo], ["Delivery Date", po.expectedDate ? fmtDate(po.expectedDate) : "—"]]
  )}
  <table>
    <thead>
      <tr style="background:#1E3A5F;color:#fff;">
        <th style="padding:10px;text-align:center;font-size:11px;width:34px;">#</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Description</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Code</th>
        <th style="padding:10px;text-align:center;font-size:11px;">UoM</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Qty Ordered</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Unit Cost</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Amount</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Received</th>
      </tr>
    </thead>
    <tbody>${itemRows || `<tr><td colspan="8" style="padding:18px;text-align:center;color:#94a3b8;">No items</td></tr>`}</tbody>
  </table>
  ${totalsBlock([{ label: "GRAND TOTAL", value: fmtK(grandTotal), bold: true }])}
  ${po.notes ? `<div style="margin-top:14px;padding:10px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:12px;color:#78350f;">📝 Notes: ${po.notes}</div>` : ""}
  <div style="margin-top:16px;padding:10px 14px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:6px;font-size:11px;color:#075985;">
    <strong>Terms:</strong> Please supply goods as per specifications above. Any deviation must be approved in writing. Goods will be received at the branch address only with this LPO.
  </div>
  ${signaturesRow(["Requested By", "Authorized By", "Supplier Acknowledgement"])}
  ${printFooter(ps)}
</div>
<div class="no-print">
  <button class="btn-print" onclick="window.print()">🖨 Print</button>
  <button class="btn-close" onclick="window.close()">Close</button>
</div>
</body></html>`;
  openPrintWindow(html);
}

// ─────────────────────────────────────────────────────────────────────────────
// SUPPLIER INVOICE — A4
// ─────────────────────────────────────────────────────────────────────────────
export function printSupplierInvoiceA4(si: any, ps: PrintSettings): void {
  const cur = ps.currency || "KES";
  const fmtK = (n: number) => fmt(n, cur);

  const itemRows = (si.items ?? []).map((it: any, i: number) => `
    <tr>
      <td style="padding:9px 10px;text-align:center;color:#94a3b8;font-size:11px;">${i + 1}</td>
      <td style="padding:9px 10px;font-weight:500;">${it.item?.name ?? ""}</td>
      <td style="padding:9px 10px;font-family:monospace;font-size:11px;color:#0CB5A5;">${it.item?.code ?? ""}</td>
      <td style="padding:9px 10px;text-align:right;">${it.quantity}</td>
      <td style="padding:9px 10px;text-align:right;">${fmtK(it.unitCost)}</td>
      <td style="padding:9px 10px;text-align:right;color:${(it.discount ?? 0) > 0 ? "#f59e0b" : "#94a3b8"};">${(it.discount ?? 0) > 0 ? `${it.discount}%` : "—"}</td>
      <td style="padding:9px 10px;text-align:right;font-weight:600;">${fmtK(it.amount ?? it.quantity * it.unitCost)}</td>
      <td style="padding:9px 10px;font-family:monospace;font-size:11px;color:#64748b;">${it.batchNo ?? "—"}</td>
      <td style="padding:9px 10px;font-size:11px;color:${it.expiryDate && new Date(it.expiryDate) < new Date() ? "#dc2626" : "#64748b"};">${it.expiryDate ? fmtDate(it.expiryDate) : "—"}</td>
    </tr>
  `).join("");

  const totals = [
    ...((si.subTotal ?? 0) > 0 && (si.subTotal ?? 0) !== (si.total ?? 0) ? [{ label: "Subtotal", value: fmtK(si.subTotal) }] : []),
    ...((si.taxAmount ?? 0) > 0 ? [{ label: `VAT (${ps.vatRate}%)`, value: fmtK(si.taxAmount) }] : []),
    { divider: true, label: "", value: "", bold: true },
    { label: "TOTAL", value: fmtK(si.total ?? 0), bold: true },
  ];

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${si.invoiceNo}</title><style>${A4_CSS}</style></head><body>
<div class="page">
  ${companyHeader(ps, "SUPPLIER INVOICE", si.invoiceNo,
    `Date: ${fmtDate(si.date)}`,
    `${si.dueDate ? `<br/>Due: ${fmtDate(si.dueDate)}` : ""}<br/>${statusBadge(si.status)}`
  )}
  ${infoGrid(
    [["Supplier", si.supplier?.name ?? ""], ["Supplier Code", si.supplier?.code ?? ""]],
    [["Branch", si.branch?.name ?? ""], ["Payment Status", si.paymentStatus ?? "—"], ["Linked PO", si.po?.poNo ?? "—"]]
  )}
  <table>
    <thead>
      <tr style="background:#1E3A5F;color:#fff;">
        <th style="padding:10px;text-align:center;font-size:11px;width:34px;">#</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Description</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Code</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Qty</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Unit Cost</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Disc</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Amount</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Batch No</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Expiry</th>
      </tr>
    </thead>
    <tbody>${itemRows || `<tr><td colspan="9" style="padding:18px;text-align:center;color:#94a3b8;">No items</td></tr>`}</tbody>
  </table>
  ${totalsBlock(totals)}
  ${si.notes ? `<div style="margin-top:14px;padding:10px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;font-size:12px;color:#78350f;">📝 Notes: ${si.notes}</div>` : ""}
  ${signaturesRow(["Received By", "Verified By", "Accounts Approved"])}
  ${printFooter(ps)}
</div>
<div class="no-print">
  <button class="btn-print" onclick="window.print()">🖨 Print</button>
  <button class="btn-close" onclick="window.close()">Close</button>
</div>
</body></html>`;
  openPrintWindow(html);
}

// ─────────────────────────────────────────────────────────────────────────────
// CUSTOMER STATEMENT — A4
// ─────────────────────────────────────────────────────────────────────────────
export function printCustomerStatementA4(statement: any, ps: PrintSettings, dateFrom: string, dateTo: string): void {
  const cur = ps.currency || "KES";
  const fmtK = (n: number) => fmt(n, cur);
  const { customer, invoices = [], totalBalance, aging } = statement;

  const invoiceRows = invoices.map((inv: any) => `
    <tr>
      <td style="padding:9px 10px;font-weight:500;color:#0CB5A5;">${inv.invoiceNo}</td>
      <td style="padding:9px 10px;color:#64748b;">${fmtDate(inv.date)}</td>
      <td style="padding:9px 10px;color:${inv.daysPastDue > 0 ? "#dc2626" : "#64748b"};">${inv.dueDate ? fmtDate(inv.dueDate) : "—"}${inv.daysPastDue > 0 ? ` <span style="font-size:10px;">(${inv.daysPastDue}d)</span>` : ""}</td>
      <td style="padding:9px 10px;text-align:right;">${fmtK(inv.total)}</td>
      <td style="padding:9px 10px;text-align:right;color:#16a34a;">${fmtK(inv.paid)}</td>
      <td style="padding:9px 10px;text-align:right;font-weight:600;color:${inv.balance > 0 ? "#dc2626" : "#374151"};">${fmtK(inv.balance)}</td>
      <td style="padding:9px 10px;">${statusBadge(inv.paymentStatus)}</td>
    </tr>
  `).join("");

  const agingHtml = aging ? `
    <div style="margin-top:16px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;margin-bottom:10px;">Aging Analysis</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">
        ${[["Current", aging.current ?? 0, "#10b981"], ["1–30 Days", aging.days30 ?? 0, "#f59e0b"], ["31–60 Days", aging.days60 ?? 0, "#f97316"], ["60+ Days", aging.days90plus ?? 0, "#dc2626"]].map(([l, v, c]) => `
          <div style="text-align:center;padding:12px;border:1px solid #e2e8f0;border-radius:8px;">
            <div style="font-size:10px;color:#64748b;text-transform:uppercase;margin-bottom:4px;">${l}</div>
            <div style="font-size:15px;font-weight:700;color:${c};">${fmtK(v as number)}</div>
          </div>`).join("")}
      </div>
    </div>` : "";

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Statement - ${customer?.name}</title><style>${A4_CSS}</style></head><body>
<div class="page">
  ${companyHeader(ps, "CUSTOMER STATEMENT", customer?.code ?? "", `Period: ${fmtDate(dateFrom)} — ${fmtDate(dateTo)}`, "")}
  <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 18px;margin-bottom:20px;">
    <div style="font-size:17px;font-weight:700;color:#1E3A5F;">${customer?.name ?? ""}</div>
    ${customer?.phone ? `<div style="font-size:12px;color:#64748b;margin-top:3px;">📞 ${customer.phone}</div>` : ""}
    ${customer?.email ? `<div style="font-size:12px;color:#64748b;">✉ ${customer.email}</div>` : ""}
    ${customer?.address ? `<div style="font-size:12px;color:#64748b;">📍 ${customer.address}</div>` : ""}
  </div>
  <table>
    <thead>
      <tr style="background:#1E3A5F;color:#fff;">
        <th style="padding:10px;text-align:left;font-size:11px;">Invoice No</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Date</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Due Date</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Total</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Paid</th>
        <th style="padding:10px;text-align:right;font-size:11px;">Balance</th>
        <th style="padding:10px;text-align:left;font-size:11px;">Status</th>
      </tr>
    </thead>
    <tbody>${invoiceRows || `<tr><td colspan="7" style="padding:18px;text-align:center;color:#94a3b8;">No invoices in this period</td></tr>`}</tbody>
    <tfoot>
      <tr style="background:#1E3A5F;color:#fff;">
        <td colspan="5" style="padding:10px;text-align:right;font-weight:600;">Total Outstanding Balance</td>
        <td style="padding:10px;text-align:right;font-weight:800;font-size:14px;">${fmtK(totalBalance ?? 0)}</td>
        <td></td>
      </tr>
    </tfoot>
  </table>
  ${agingHtml}
  ${printFooter(ps, "This statement was generated electronically and is valid without a signature.")}
</div>
<div class="no-print">
  <button class="btn-print" onclick="window.print()">🖨 Print</button>
  <button class="btn-close" onclick="window.close()">Close</button>
</div>
</body></html>`;
  openPrintWindow(html);
}

// ─────────────────────────────────────────────────────────────────────────────
// GENERAL LEDGER — A4
// ─────────────────────────────────────────────────────────────────────────────
export function printGeneralLedgerA4(data: any, ps: PrintSettings, dateFrom: string, dateTo: string): void {
  const cur = ps.currency || "KES";
  const fmtK = (n: number) => fmt(n, cur);

  const accountBlocks = (data.result ?? []).map((acc: any) => {
    let runBal = acc.opening;
    const lineRows = (acc.lines ?? []).map((l: any) => {
      runBal += l.debit - l.credit;
      return `<tr>
        <td style="padding:7px 10px;font-size:11px;color:#64748b;">${fmtDate(l.date)}</td>
        <td style="padding:7px 10px;font-family:monospace;font-size:11px;color:#0CB5A5;">${l.entryNo}</td>
        <td style="padding:7px 10px;font-size:11px;">${l.description}${l.reference ? ` · ${l.reference}` : ""}</td>
        <td style="padding:7px 10px;text-align:right;color:#16a34a;">${l.debit > 0 ? fmtK(l.debit) : "—"}</td>
        <td style="padding:7px 10px;text-align:right;color:#dc2626;">${l.credit > 0 ? fmtK(l.credit) : "—"}</td>
        <td style="padding:7px 10px;text-align:right;font-weight:500;color:${runBal >= 0 ? "#1E3A5F" : "#dc2626"};">${fmtK(runBal)}</td>
      </tr>`;
    }).join("");

    return `
      <div style="margin-bottom:24px;page-break-inside:avoid;">
        <div style="display:flex;align-items:center;gap:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px 14px;margin-bottom:0;">
          <span style="font-family:monospace;font-size:12px;color:#0CB5A5;font-weight:600;">${acc.account.code}</span>
          <span style="font-weight:600;color:#1E3A5F;">${acc.account.name}</span>
          <span style="font-size:10px;padding:2px 8px;background:#e2e8f0;border-radius:999px;color:#64748b;">${acc.account.type}</span>
        </div>
        <table>
          <thead>
            <tr style="background:#334155;color:#fff;">
              <th style="padding:8px 10px;text-align:left;font-size:10px;width:90px;">Date</th>
              <th style="padding:8px 10px;text-align:left;font-size:10px;width:80px;">Entry No</th>
              <th style="padding:8px 10px;text-align:left;font-size:10px;">Description</th>
              <th style="padding:8px 10px;text-align:right;font-size:10px;width:110px;">Debit</th>
              <th style="padding:8px 10px;text-align:right;font-size:10px;width:110px;">Credit</th>
              <th style="padding:8px 10px;text-align:right;font-size:10px;width:120px;">Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr style="background:#fffbeb;">
              <td colspan="2" style="padding:7px 10px;font-size:11px;color:#78350f;">Opening Balance</td>
              <td colspan="2"></td>
              <td colspan="2" style="padding:7px 10px;text-align:right;font-weight:600;color:#78350f;">${fmtK(acc.opening)}</td>
            </tr>
            ${lineRows || `<tr><td colspan="6" style="padding:12px;text-align:center;color:#94a3b8;font-size:11px;">No transactions in this period</td></tr>`}
            <tr style="background:#f0fdf4;font-weight:600;">
              <td colspan="2" style="padding:8px 10px;font-size:11px;color:#065f46;">Closing Balance</td>
              <td style="padding:8px 10px;text-align:right;color:#16a34a;font-size:11px;">${fmtK(acc.periodDebit)}</td>
              <td style="padding:8px 10px;text-align:right;color:#dc2626;font-size:11px;">${fmtK(acc.periodCredit)}</td>
              <td></td>
              <td style="padding:8px 10px;text-align:right;font-size:13px;color:${acc.closing >= 0 ? "#1E3A5F" : "#dc2626"};">${fmtK(acc.closing)}</td>
            </tr>
          </tbody>
        </table>
      </div>`;
  }).join("");

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>General Ledger</title><style>${A4_CSS}
    div[style*="page-break"]{page-break-inside:avoid;}
  </style></head><body>
<div class="page">
  ${companyHeader(ps, "GENERAL LEDGER", "", `Period: ${fmtDate(dateFrom)} — ${fmtDate(dateTo)}`, "")}
  ${accountBlocks || `<p style="text-align:center;color:#94a3b8;padding:40px;">No journal entries found for this period.</p>`}
  ${printFooter(ps)}
</div>
<div class="no-print">
  <button class="btn-print" onclick="window.print()">🖨 Print</button>
  <button class="btn-close" onclick="window.close()">Close</button>
</div>
</body></html>`;
  openPrintWindow(html);
}
