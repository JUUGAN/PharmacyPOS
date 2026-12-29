import { NavLink, useNavigate, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard, ShoppingCart, Package,
  BookOpen, BarChart3, ChevronDown, Truck, Settings, LogOut,
  FileText, DollarSign, TrendingDown, Layers, ClipboardList, BoxSelect,
} from "lucide-react";
import { useState, useEffect } from "react";
import { useAuthStore } from "@/stores/authStore";
import { ROLE_NAV_ACCESS, type Role } from "@/lib/permissions";

function MediFlowLogo({ size = 32 }: { size?: number }) {
  const id = "mfg";
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={id} x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0DD4C2" />
          <stop offset="100%" stopColor="#0A8E83" />
        </linearGradient>
      </defs>
      <rect x="11" y="4" width="14" height="28" rx="4" fill={`url(#${id})`} />
      <rect x="4" y="11" width="28" height="14" rx="4" fill={`url(#${id})`} />
      <path d="M12 24 C14 20 17 15 20 18 C23 21 26 15 28 12" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.9" />
      <path d="M10 26 C12 22 15 17 18 20 C21 23 24 17 26 14" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.45" />
    </svg>
  );
}

interface NavChild { label: string; href: string; section?: string; }

interface NavItem {
  label: string; icon: React.ElementType; href?: string;
  navKey?: keyof typeof ROLE_NAV_ACCESS;
  children?: NavChild[];
}

const NAV: NavItem[] = [
  { label: "Dashboard",  icon: LayoutDashboard, href: "/",        navKey: "dashboard" },
  { label: "POS",        icon: ShoppingCart,    href: "/pos",     navKey: "pos" },
  {
    label: "Cashier", icon: DollarSign, navKey: "cashier",
    children: [
      { label: "Cashier",          href: "/cashier" },
      { label: "Payment Register", href: "/sales/payments" },
    ],
  },
  {
    label: "Sales", icon: FileText, navKey: "sales",
    children: [
      { label: "Quotations",       href: "/sales/quotations" },
      { label: "Invoices",         href: "/sales/invoices" },
      { label: "A/R Credit Memos", href: "/sales/ar-credit-memos" },
    ],
  },
  {
    label: "Inventory", icon: Package, navKey: "inventory",
    children: [
      { label: "Stock Overview",   href: "/inventory/stock" },
      { label: "Goods Receipt",    href: "/inventory/goods-receipt" },
      { label: "Goods Issue",      href: "/inventory/goods-issue" },
      { label: "Expiry Alerts",    href: "/inventory/expiry" },
      { label: "Stock Adjustment", href: "/inventory/adjustment" },
      { label: "Stock Count",      href: "/inventory/count" },
      { label: "Stock Valuation",  href: "/reports/stock-valuation", section: "Reports" },
      { label: "Stock Audit",      href: "/reports/stock-audit" },
      { label: "Stock Aging",      href: "/reports/stock-aging" },
      { label: "Batch Details",    href: "/reports/batch-details" },
    ],
  },
  {
    label: "Purchasing", icon: Truck, navKey: "purchasing",
    children: [
      { label: "Purchase Orders (LPO)", href: "/purchasing/orders" },
      { label: "Goods Received (GRN)",  href: "/purchasing/grn" },
      { label: "Supplier Invoices",     href: "/purchasing/supplier-invoices" },
      { label: "A/P Credit Memos",      href: "/purchasing/ap-credit-memos" },
      { label: "Suppliers",             href: "/masters/business-partners?type=SUPPLIER" },
    ],
  },
  {
    label: "Masters", icon: BookOpen, navKey: "masters",
    children: [
      { label: "Branches",          href: "/masters/branches" },
      { label: "Business Partners", href: "/masters/business-partners" },
      { label: "Items / Drugs",     href: "/masters/items" },
      { label: "Chart of Accounts", href: "/masters/accounts" },
      { label: "Data Import",       href: "/admin/import" },
    ],
  },
  {
    label: "Reports", icon: BarChart3, navKey: "reports",
    children: [
      { label: "General Ledger",    href: "/reports/general-ledger", section: "Financials" },
      { label: "Payment Register",  href: "/sales/payments" },
      { label: "Customer Statement", href: "/sales/customer-statement" },
      { label: "Asset Register",    href: "/reports/asset-register" },
      { label: "Daily Sales",       href: "/reports/daily",          section: "Sales" },
      { label: "Sales History",     href: "/reports/sales" },
      { label: "Purchases Report",  href: "/reports/purchases",      section: "Purchasing" },
      { label: "Item Ledger",       href: "/reports/stock-ledger",   section: "Inventory" },
      { label: "Stock Valuation",   href: "/reports/stock-valuation" },
      { label: "Stock Audit",       href: "/reports/stock-audit" },
      { label: "Stock Aging",       href: "/reports/stock-aging" },
      { label: "Batch Details",     href: "/reports/batch-details" },
    ],
  },
  { label: "Settings", icon: Settings, href: "/settings", navKey: "settings" },
];

function NavGroup({ item }: { item: NavItem }) {
  const { pathname } = useLocation();
  const isAnyChildActive = item.children?.some(c => pathname.startsWith(c.href.split("?")[0])) ?? false;
  const [open, setOpen] = useState(isAnyChildActive);

  useEffect(() => {
    if (isAnyChildActive) setOpen(true);
  }, [isAnyChildActive]);

  return (
    <div>
      <button
        onClick={() => setOpen(o => !o)}
        className={cn("w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors", isAnyChildActive ? "text-primary font-medium hover:bg-primary/10" : "text-gray-700 hover:bg-gray-100")}
      >
        <item.icon className={cn("h-4 w-4 shrink-0", isAnyChildActive && "text-primary")} />
        <span className="flex-1 text-left">{item.label}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180", isAnyChildActive && "text-primary")} />
      </button>
      {open && (
        <div className="ml-7 mt-0.5 space-y-0.5">
          {item.children!.map(c => (
            <div key={c.href}>
              {c.section && (
                <div className="px-3 pt-2 pb-0.5 text-[10px] font-semibold uppercase tracking-widest text-gray-400 select-none">
                  {c.section}
                </div>
              )}
              <NavLink to={c.href}
                className={({ isActive }) => cn("block px-3 py-1.5 rounded-md text-sm transition-colors", isActive ? "bg-primary/10 text-primary font-medium" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900")}
              >
                {c.label}
              </NavLink>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Sidebar() {
  const user = useAuthStore(s => s.user);
  const logout = useAuthStore(s => s.logout);
  const navigate = useNavigate();

  const initials = user?.name?.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase() ?? "?";
  const userRole = (user?.role ?? "") as Role;

  const visibleNav = NAV.filter(item => {
    if (!item.navKey) return true;
    const allowed = ROLE_NAV_ACCESS[item.navKey] as readonly string[];
    return allowed.includes(userRole);
  });

  return (
    <aside className="w-60 shrink-0 bg-white border-r h-screen flex flex-col">
      <div className="p-4 border-b">
        <div className="flex items-center gap-2.5">
          <MediFlowLogo size={34} />
          <div>
            <p className="text-sm font-bold" style={{ color: "#1E3A5F" }}>
              <span>Medi</span><span style={{ color: "#0CB5A5" }}>Flow</span>
            </p>
            <p className="text-xs text-gray-400 tracking-wide uppercase">Pharmacy POS</p>
          </div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-0.5 no-scrollbar">
        {visibleNav.map(item =>
          item.href ? (
            <NavLink key={item.href} to={item.href} end={item.href === "/"}
              className={({ isActive }) => cn("flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors", isActive ? "bg-primary text-white shadow-sm" : "text-gray-700 hover:bg-gray-100")}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {item.label}
            </NavLink>
          ) : (
            <NavGroup key={item.label} item={item} />
          )
        )}
      </nav>
      <div className="p-3 border-t">
        <div className="flex items-center gap-2 px-2 py-1.5">
          <div className="h-7 w-7 rounded-full bg-primary/20 flex items-center justify-center text-xs font-bold text-primary">{initials}</div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium truncate">{user?.name}</p>
            <p className="text-xs text-gray-400 truncate">{user?.branch?.name ?? user?.role}</p>
          </div>
          <button
            onClick={() => { logout(); navigate("/login"); }}
            className="text-gray-400 hover:text-red-500 transition-colors"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
