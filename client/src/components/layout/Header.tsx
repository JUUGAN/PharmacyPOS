import { Bell, Search } from "lucide-react";
import { Input } from "@/components/ui";
import { useLocation } from "react-router-dom";

const TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/pos": "Point of Sale",
  "/cashier": "Cashier",
  "/inventory/stock": "Stock Overview",
  "/inventory/grn": "Goods Received Notes",
  "/inventory/goods-receipt": "Goods Receipt",
  "/inventory/goods-issue": "Goods Issue",
  "/inventory/expiry": "Expiry Alerts",
  "/inventory/adjustment": "Stock Adjustments",
  "/inventory/count": "Stock Count",
  "/purchasing/orders": "Purchase Orders (LPO)",
  "/purchasing/grn": "Goods Received Notes",
  "/purchasing/supplier-invoices": "Supplier Invoices",
  "/purchasing/ap-credit-memos": "A/P Credit Memos",
  "/sales/invoices": "Sales Invoices",
  "/sales/quotations": "Quotations",
  "/sales/credit-memos": "A/R Credit Memos",
  "/masters/branches": "Branches",
  "/masters/business-partners": "Business Partners",
  "/masters/items": "Items / Drug Catalog",
  "/masters/accounts": "Chart of Accounts",
  "/admin/import": "Data Import",
  "/reports/daily": "Daily Sales Report",
  "/reports/sales": "Sales History",
  "/reports/purchases": "Purchases Report",
  "/reports/stock-ledger": "Item Ledger",
  "/reports/stock": "Stock Report",
  "/settings": "Settings",
};

export default function Header() {
  const { pathname } = useLocation();
  const title = TITLES[pathname] ?? "Pharmacy POS";
  return (
    <header className="h-14 bg-white border-b flex items-center justify-between px-6 shrink-0">
      <h1 className="text-base font-semibold text-gray-900">{title}</h1>
      <div className="flex items-center gap-3">
        <div className="relative hidden md:block">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9 w-56 h-8 text-sm" placeholder="Search…" />
        </div>
        <button className="relative p-2 rounded-lg hover:bg-muted">
          <Bell className="h-4 w-4 text-muted-foreground" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500" />
        </button>
        <div className="text-xs text-muted-foreground">
          {new Date().toLocaleDateString("en-KE", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
        </div>
      </div>
    </header>
  );
}
