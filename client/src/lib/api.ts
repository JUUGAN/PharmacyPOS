import axios from "axios";

const api = axios.create({ baseURL: "/api", timeout: 30000 });

// Attach JWT from localStorage
api.interceptors.request.use(config => {
  try {
    const auth = localStorage.getItem("pharmacy-auth");
    if (auth) {
      const { state } = JSON.parse(auth);
      if (state?.token) config.headers.Authorization = `Bearer ${state.token}`;
    }
  } catch {}
  return config;
});

api.interceptors.response.use(
  r => r,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem("pharmacy-auth");
      window.location.href = "/login";
    }
    const msg = err.response?.data?.error ?? err.message ?? "Request failed";
    return Promise.reject(new Error(msg));
  }
);

export default api;

export const fetcher = (url: string) => api.get(url).then(r => r.data);

// ─── Types ───────────────────────────────────────────────────────────────────

export interface Branch {
  id: string; code: string; name: string; address?: string;
  phone?: string; email?: string; county?: string; isHQ: boolean; isActive: boolean;
  posPaymentsEnabled: boolean;
  _count?: { users: number; warehouses: number };
}

export interface BusinessPartner {
  id: string; code: string; name: string;
  type: "CUSTOMER" | "SUPPLIER" | "INSURANCE" | "BOTH";
  phone?: string; phone2?: string; email?: string; address?: string;
  county?: string; kraPin?: string; nhifNo?: string;
  creditLimit: number; balance: number;
  markup: number; useMarkup: boolean;
  isActive: boolean; notes?: string;
}

export interface ItemCategory {
  id: string; code: string; name: string; sector?: string;
  parentId?: string; children?: ItemCategory[]; isActive: boolean;
}

export interface UOM { id: string; code: string; name: string; }
export interface TaxGroup { id: string; code: string; name: string; rate: number; }

export interface Item {
  id: string; code: string; name: string; genericName?: string;
  categoryId: string; category?: ItemCategory;
  uomId: string; uom?: UOM;
  taxGroupId?: string; taxGroup?: TaxGroup;
  barcode?: string; sellingPrice: number; wholesalePrice: number;
  insurancePrice: number; reorderLevel: number;
  isControlled: boolean; requirePrescription: boolean; isActive: boolean;
}

export interface Account {
  id: string; code: string; name: string;
  type: "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE";
  parentId?: string; parent?: { code: string; name: string };
  isActive: boolean; _count?: { children: number };
}

export interface StockBatch {
  id: string; batchNo: string; itemId: string; item?: Item;
  warehouseId: string; warehouse?: { id: string; name: string; branch?: { name: string } };
  expiryDate?: string; quantity: number; costPrice: number;
}

export interface InvoiceItem {
  itemId: string; item?: Item;
  quantity: number; unitPrice: number;
  discount: number; taxRate: number; taxAmount: number; lineTotal: number;
  batchNo?: string;
}

export interface Invoice {
  id: string; invoiceNo: string;
  customerId?: string; customer?: { name: string; code: string };
  branchId: string; branch?: { name: string };
  date: string; prescriptionNo?: string; doctorName?: string;
  status: string; paymentStatus: string;
  subTotal: number; taxAmount: number; discount: number;
  total: number; paid: number; balance: number;
  items?: InvoiceItem[];
  payments?: Payment[];
}

export interface Payment {
  id: string; paymentNo: string; invoiceId?: string;
  method: "CASH" | "MPESA" | "INSURANCE" | "CREDIT" | "CHEQUE" | "CARD";
  amount: number; mpesaRef?: string; date: string;
}

export interface PurchaseOrder {
  id: string; poNo: string; supplierId: string;
  supplier?: { id: string; name: string; code: string };
  branchId: string; branch?: { id: string; name: string };
  date: string; expectedDate?: string;
  status: "DRAFT" | "SUBMITTED" | "PARTIAL" | "RECEIVED" | "CANCELLED";
  notes?: string;
  items?: POItem[];
  _count?: { items: number };
}

export interface POItem {
  id: string; itemId: string; item?: Item;
  quantity: number; unitCost: number; received: number;
}

export interface StockAdjustment {
  id: string; adjNo: string; date: string;
  type: "INCREASE" | "DECREASE" | "WRITEOFF" | "OPENING" | "COUNT_VARIANCE";
  reason?: string; branchId: string; branch?: { name: string };
  userId?: string; user?: { name: string };
  status: string; notes?: string;
  _count?: { items: number };
}

export interface StockCount {
  id: string; countNo: string; date: string;
  branchId: string; branch?: { name: string };
  status: "DRAFT" | "IN_PROGRESS" | "POSTED";
  notes?: string; _count?: { items: number };
  items?: StockCountItem[];
}

export interface StockCountItem {
  id: string; itemId: string; item?: Item;
  warehouseId: string; warehouse?: { name: string };
  batchNo?: string; systemQty: number; countedQty?: number; variance?: number;
}
