/**
 * SAP Business One Service Layer integration scaffold.
 *
 * SAP B1 Service Layer is a RESTful OData API (port 50000/50001) that provides
 * access to the SAP Business One database. All calls require a session cookie
 * obtained via POST /b1s/v1/Login.
 *
 * To activate this integration:
 * 1. Set the environment variables below in your .env file.
 * 2. Implement the stub methods with real HTTP calls to your SAP B1 server.
 * 3. Set up the cron/background job to run syncAll() on a schedule.
 *
 * Required .env variables:
 *   SAP_B1_URL      = https://your-sap-server:50000
 *   SAP_B1_COMPANY  = YourCompanyDB
 *   SAP_B1_USER     = manager
 *   SAP_B1_PASSWORD = yourpassword
 */

import axios, { AxiosInstance } from "axios";

export interface SapConfig {
  baseUrl: string;
  companyDb: string;
  username: string;
  password: string;
}

export interface SapItem {
  ItemCode: string;
  ItemName: string;
  ItemsGroupCode?: number;
  SalesUnitOfMeasure?: string;
  SalesCurrencyCode?: string;
  ItemPrices?: Array<{ PriceList: number; Price: number; Currency: string }>;
}

export interface SapBusinessPartner {
  CardCode: string;
  CardName: string;
  CardType: "cCustomer" | "cSupplier" | "cLead";
  Phone1?: string;
  EmailAddress?: string;
  FederalTaxID?: string;
}

export interface SapInvoiceLine {
  ItemCode: string;
  Quantity: number;
  Price: number;
  TaxCode?: string;
}

export interface SapInvoice {
  CardCode: string;
  DocDate: string; // YYYY-MM-DD
  DocDueDate: string;
  Comments?: string;
  DocumentLines: SapInvoiceLine[];
}

export interface SapSyncResult {
  entity: string;
  created: number;
  updated: number;
  failed: number;
  errors: string[];
}

function getSapConfig(): SapConfig | null {
  const { SAP_B1_URL, SAP_B1_COMPANY, SAP_B1_USER, SAP_B1_PASSWORD } = process.env;
  if (!SAP_B1_URL || !SAP_B1_COMPANY || !SAP_B1_USER || !SAP_B1_PASSWORD) return null;
  return { baseUrl: SAP_B1_URL, companyDb: SAP_B1_COMPANY, username: SAP_B1_USER, password: SAP_B1_PASSWORD };
}

class SapClient {
  private http: AxiosInstance;
  private sessionId: string | null = null;

  constructor(private config: SapConfig) {
    this.http = axios.create({
      baseURL: `${config.baseUrl}/b1s/v1`,
      httpsAgent: new (require("https").Agent)({ rejectUnauthorized: false }), // SAP B1 often uses self-signed certs
      timeout: 30000,
    });
  }

  async login(): Promise<void> {
    const res = await this.http.post("/Login", {
      CompanyDB: this.config.companyDb,
      UserName: this.config.username,
      Password: this.config.password,
    });
    this.sessionId = res.data.SessionId;
    this.http.defaults.headers.common["Cookie"] = `B1SESSION=${this.sessionId}`;
  }

  async logout(): Promise<void> {
    try { await this.http.post("/Logout"); } catch { /* ignore */ }
    this.sessionId = null;
  }

  async getItems(skip = 0, top = 100): Promise<SapItem[]> {
    const res = await this.http.get("/Items", { params: { $skip: skip, $top: top, $select: "ItemCode,ItemName,ItemsGroupCode,SalesUnitOfMeasure,ItemPrices" } });
    return res.data.value ?? [];
  }

  async getBusinessPartners(type: "cCustomer" | "cSupplier", skip = 0, top = 100): Promise<SapBusinessPartner[]> {
    const res = await this.http.get("/BusinessPartners", {
      params: { $skip: skip, $top: top, $filter: `CardType eq '${type}'`, $select: "CardCode,CardName,CardType,Phone1,EmailAddress,FederalTaxID" },
    });
    return res.data.value ?? [];
  }

  async postInvoice(invoice: SapInvoice): Promise<{ DocEntry: number; DocNum: number }> {
    const res = await this.http.post("/Invoices", invoice);
    return { DocEntry: res.data.DocEntry, DocNum: res.data.DocNum };
  }

  async postCreditNote(creditNote: SapInvoice): Promise<{ DocEntry: number; DocNum: number }> {
    const res = await this.http.post("/CreditNotes", creditNote);
    return { DocEntry: res.data.DocEntry, DocNum: res.data.DocNum };
  }

  async postGoodsReceipt(grn: { CardCode: string; DocDate: string; Lines: Array<{ ItemCode: string; Quantity: number; UnitPrice: number; WarehouseCode: string }> }): Promise<{ DocEntry: number }> {
    const res = await this.http.post("/PurchaseDeliveryNotes", {
      CardCode: grn.CardCode,
      DocDate: grn.DocDate,
      DocumentLines: grn.Lines.map(l => ({
        ItemCode: l.ItemCode,
        Quantity: l.Quantity,
        UnitPrice: l.UnitPrice,
        WarehouseCode: l.WarehouseCode,
      })),
    });
    return { DocEntry: res.data.DocEntry };
  }
}

// ── Sync functions (call from routes/sap.ts) ─────────────────────────────────

/**
 * Sync items from SAP B1 → MediFlow POS.
 * Updates existing items (matched by SAP ItemCode stored in item.code) and creates new ones.
 */
export async function syncItemsFromSap(): Promise<SapSyncResult> {
  const result: SapSyncResult = { entity: "Items", created: 0, updated: 0, failed: 0, errors: [] };
  const cfg = getSapConfig();
  if (!cfg) { result.errors.push("SAP B1 not configured (missing env vars)"); return result; }

  // ── Stub: replace with real implementation ─────────────────────────────
  // const client = new SapClient(cfg);
  // await client.login();
  // try {
  //   const items = await client.getItems();
  //   for (const sapItem of items) {
  //     // upsert into POS: match on item.code = sapItem.ItemCode
  //   }
  // } finally { await client.logout(); }
  result.errors.push("SAP B1 syncItemsFromSap: not yet implemented — configure SAP_B1_* env vars and implement the stub");
  return result;
}

/**
 * Sync customers from SAP B1 → MediFlow POS business partners.
 */
export async function syncCustomersFromSap(): Promise<SapSyncResult> {
  const result: SapSyncResult = { entity: "Customers", created: 0, updated: 0, failed: 0, errors: [] };
  const cfg = getSapConfig();
  if (!cfg) { result.errors.push("SAP B1 not configured"); return result; }

  // ── Stub ───────────────────────────────────────────────────────────────
  result.errors.push("SAP B1 syncCustomersFromSap: not yet implemented");
  return result;
}

/**
 * Post a MediFlow invoice to SAP B1 as an A/R Invoice.
 * Returns the SAP DocNum on success.
 */
export async function postInvoiceToSap(invoiceId: string): Promise<{ docNum?: number; error?: string }> {
  const cfg = getSapConfig();
  if (!cfg) return { error: "SAP B1 not configured" };

  // ── Stub ───────────────────────────────────────────────────────────────
  // 1. Fetch invoice from POS DB (prisma.invoice.findUniqueOrThrow)
  // 2. Map to SapInvoice (CardCode = customer.sapCardCode, lines from invoiceItems)
  // 3. client.postInvoice(sapInvoice)
  // 4. Store DocNum back on the POS invoice (needs a sapDocNum field)
  return { error: "SAP B1 postInvoiceToSap: not yet implemented" };
}

/**
 * Post a GRN to SAP B1 as a Goods Receipt PO (Purchase Delivery Note).
 */
export async function postGrnToSap(grnId: string): Promise<{ docEntry?: number; error?: string }> {
  const cfg = getSapConfig();
  if (!cfg) return { error: "SAP B1 not configured" };

  return { error: "SAP B1 postGrnToSap: not yet implemented" };
}

export function isSapConfigured(): boolean {
  return !!getSapConfig();
}
