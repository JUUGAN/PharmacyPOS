import axios from "axios";
import prisma from "../lib/prisma";

async function getSetting(key: string) {
  const s = await prisma.setting.findUnique({ where: { key } });
  return s?.value ?? "";
}

interface InvoiceForEtr {
  id: string;
  invoiceNo: string;
  total: number;
  taxAmount: number;
  subTotal: number;
  items: Array<{
    item: { name: string; barcode?: string | null; genericName?: string | null };
    quantity: number;
    unitPrice: number;
    taxRate: number;
    taxAmount: number;
    lineTotal: number;
    discount: number;
  }>;
}

export async function submitToTIMS(invoice: InvoiceForEtr): Promise<{ controlNo: string; qrCode: string } | null> {
  const pin = await getSetting("kra_pin");
  const bhfId = await getSetting("kra_branch_id");
  const sandboxRaw = await getSetting("kra_sandbox");
  const sandbox = sandboxRaw !== "false";

  if (!pin || !bhfId) return null;

  const baseUrl = sandbox
    ? "https://etims-sbx.kra.go.ke/etims-api"
    : "https://etims-api.kra.go.ke/etims-api";

  const taxableB = invoice.subTotal;
  const taxAmtB = invoice.taxAmount;

  const body = {
    tin: pin,
    bhfId,
    orgInvcNo: 0,
    cisInvcNo: invoice.invoiceNo.replace(/\D/g, ""),
    taxblAmtA: 0,
    taxblAmtB: parseFloat(taxableB.toFixed(2)),
    taxRtA: 0,
    taxRtB: 16,
    taxAmtA: 0,
    taxAmtB: parseFloat(taxAmtB.toFixed(2)),
    totTaxblAmt: parseFloat(taxableB.toFixed(2)),
    totTaxAmt: parseFloat(taxAmtB.toFixed(2)),
    totAmt: parseFloat(invoice.total.toFixed(2)),
    prchrAcptcYn: "N",
    remark: "",
    itemList: invoice.items.map((line, idx) => {
      const taxable = line.lineTotal / (1 + line.taxRate / 100);
      return {
        itemSeq: idx + 1,
        itemClsCd: "5020230000",
        itemNm: line.item.name,
        bcd: line.item.barcode ?? "",
        pkg: 1,
        pkgUnitCd: "NT",
        qty: line.quantity,
        qtyUnitCd: "U",
        prc: line.unitPrice,
        splyAmt: parseFloat((line.quantity * line.unitPrice).toFixed(2)),
        dcRt: line.discount,
        dcAmt: 0,
        isrccCd: "",
        isrccNm: "",
        isrcRt: 0,
        isrcAmt: 0,
        taxTyCd: line.taxRate > 0 ? "B" : "E",
        taxblAmt: parseFloat(taxable.toFixed(2)),
        taxAmt: parseFloat(line.taxAmount.toFixed(2)),
        totAmt: parseFloat(line.lineTotal.toFixed(2)),
      };
    }),
  };

  try {
    const res = await axios.post(`${baseUrl}/saveorUpdateTrnsSendReqBody`, body, {
      headers: { tinKEY: pin, "Content-Type": "application/json" },
      timeout: 10000,
    });
    const data = res.data;
    if (data?.resultCd === "000" || data?.resultMsg === "Successfully Processed") {
      const controlNo = data?.data?.rcptNo ?? data?.rcptNo ?? invoice.invoiceNo;
      const qrCode = data?.data?.qrCode ?? data?.qrCode ?? `${baseUrl}/qr/${controlNo}`;
      return { controlNo, qrCode };
    }
    throw new Error(data?.resultMsg ?? "TIMS submission failed");
  } catch (err: any) {
    throw new Error(err.response?.data?.resultMsg ?? err.message);
  }
}
