// ─── Role Definitions ─────────────────────────────────────────────────────────

export const ROLES = {
  SUPER_ADMIN:    "SUPER_ADMIN",
  ADMIN:          "ADMIN",          // legacy alias for SUPER_ADMIN
  BUSINESS_ADMIN: "BUSINESS_ADMIN",
  PHARMACIST:     "PHARMACIST",
  SALES:          "SALES",
  CASHIER:        "CASHIER",
  STOCK_MANAGER:  "STOCK_MANAGER",
  REPORTS_VIEWER: "REPORTS_VIEWER",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN:    "Super Admin",
  ADMIN:          "Super Admin (Legacy)",
  BUSINESS_ADMIN: "Business Admin",
  PHARMACIST:     "Pharmacist",
  SALES:          "Sales Executive",
  CASHIER:        "Cashier",
  STOCK_MANAGER:  "Stock Manager",
  REPORTS_VIEWER: "Reports Viewer",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  SUPER_ADMIN:    "Full system access including system configuration, database and all integrations.",
  ADMIN:          "Full system access (legacy). Equivalent to Super Admin.",
  BUSINESS_ADMIN: "All business operations, masters setup and user management. Cannot change system configuration.",
  PHARMACIST:     "POS dispensing (including Rx & CD), inventory management, sales, purchase orders (read), basic reports.",
  SALES:          "Point of Sale, quotations, invoices and customer management.",
  CASHIER:        "Cashier module, payment collection and invoice viewing.",
  STOCK_MANAGER:  "Inventory management, stock counts, adjustments and purchase orders.",
  REPORTS_VIEWER: "Read-only access to all business reports. Suitable for auditors and investors.",
};

// Roles with full admin privileges
const FULL_ADMIN: Role[] = ["SUPER_ADMIN", "ADMIN", "BUSINESS_ADMIN"];

// ─── Permissions Matrix ───────────────────────────────────────────────────────

export const PERMISSIONS = {
  // Navigation modules
  canUsePOS:            [...FULL_ADMIN, "PHARMACIST", "SALES"] as Role[],
  canUseCashier:        [...FULL_ADMIN, "CASHIER"] as Role[],
  canViewSales:         [...FULL_ADMIN, "PHARMACIST", "SALES", "CASHIER"] as Role[],
  canManageQuotations:  [...FULL_ADMIN, "PHARMACIST", "SALES"] as Role[],
  canViewInventory:     [...FULL_ADMIN, "PHARMACIST", "STOCK_MANAGER"] as Role[],
  canManageStock:       [...FULL_ADMIN, "STOCK_MANAGER"] as Role[],
  canViewPurchasing:    [...FULL_ADMIN, "STOCK_MANAGER"] as Role[],
  canAccessMasters:     [...FULL_ADMIN] as Role[],
  canViewReports:       [...FULL_ADMIN, "REPORTS_VIEWER", "SALES", "PHARMACIST", "STOCK_MANAGER"] as Role[],
  canAccessSettings:    [...FULL_ADMIN] as Role[],

  // Fine-grained actions
  canCollectPayment:    [...FULL_ADMIN, "CASHIER"] as Role[],
  canPostInvoice:       [...FULL_ADMIN, "PHARMACIST", "SALES"] as Role[],
  canDispenseRx:        [...FULL_ADMIN, "PHARMACIST"] as Role[],
  canManageUsers:       ["SUPER_ADMIN", "ADMIN", "BUSINESS_ADMIN"] as Role[],
  canSystemConfig:      ["SUPER_ADMIN", "ADMIN"] as Role[],
  canDeleteRecords:     ["SUPER_ADMIN", "ADMIN"] as Role[],
  canOverridePrice:     [...FULL_ADMIN, "PHARMACIST"] as Role[],
  canApplyDiscount:     [...FULL_ADMIN, "PHARMACIST", "SALES"] as Role[],
  canViewCostPrices:    [...FULL_ADMIN, "STOCK_MANAGER"] as Role[],
  canReceivePO:         [...FULL_ADMIN, "STOCK_MANAGER"] as Role[],
  canCreatePO:          [...FULL_ADMIN, "STOCK_MANAGER"] as Role[],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as string[]).includes(role);
}

// Which roles can be assigned by a given role
export function assignableRoles(currentRole: string): Role[] {
  if (currentRole === "SUPER_ADMIN" || currentRole === "ADMIN") {
    return Object.keys(ROLES) as Role[];
  }
  if (currentRole === "BUSINESS_ADMIN") {
    // Cannot create SUPER_ADMIN or ADMIN
    return (Object.keys(ROLES) as Role[]).filter(r => r !== "SUPER_ADMIN" && r !== "ADMIN");
  }
  return [];
}

// Colour / badge colour per role
export const ROLE_COLORS: Record<Role, string> = {
  SUPER_ADMIN:    "bg-purple-100 text-purple-800",
  ADMIN:          "bg-purple-100 text-purple-800",
  BUSINESS_ADMIN: "bg-blue-100 text-blue-800",
  PHARMACIST:     "bg-teal-100 text-teal-800",
  SALES:          "bg-green-100 text-green-800",
  CASHIER:        "bg-orange-100 text-orange-800",
  STOCK_MANAGER:  "bg-yellow-100 text-yellow-800",
  REPORTS_VIEWER: "bg-gray-100 text-gray-700",
};

// Visible nav items per role (see Sidebar.tsx)
export const ROLE_NAV_ACCESS = {
  dashboard:   ["SUPER_ADMIN","ADMIN","BUSINESS_ADMIN","PHARMACIST","SALES","CASHIER","STOCK_MANAGER","REPORTS_VIEWER"] as Role[],
  pos:         ["SUPER_ADMIN","ADMIN","BUSINESS_ADMIN","PHARMACIST","SALES"] as Role[],
  cashier:     ["SUPER_ADMIN","ADMIN","BUSINESS_ADMIN","CASHIER"] as Role[],
  sales:       ["SUPER_ADMIN","ADMIN","BUSINESS_ADMIN","PHARMACIST","SALES","CASHIER"] as Role[],
  inventory:   ["SUPER_ADMIN","ADMIN","BUSINESS_ADMIN","PHARMACIST","STOCK_MANAGER"] as Role[],
  purchasing:  ["SUPER_ADMIN","ADMIN","BUSINESS_ADMIN","STOCK_MANAGER"] as Role[],
  masters:     ["SUPER_ADMIN","ADMIN","BUSINESS_ADMIN"] as Role[],
  reports:     ["SUPER_ADMIN","ADMIN","BUSINESS_ADMIN","PHARMACIST","SALES","STOCK_MANAGER","REPORTS_VIEWER"] as Role[],
  settings:    ["SUPER_ADMIN","ADMIN","BUSINESS_ADMIN"] as Role[],
} as const;
