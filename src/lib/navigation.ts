import type { PermissionKey } from "@/lib/permissions";

export type NavItem = {
  label: string;
  href: string;
  icon: NavIcon;
  permission?: PermissionKey;
  badge?: "notifications";
  /** Shorter label for the compact mobile tab bar. */
  shortLabel?: string;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export type NavIcon =
  | "dashboard"
  | "pos"
  | "sales"
  | "returns"
  | "prescriptions"
  | "customers"
  | "patients"
  | "products"
  | "stock"
  | "batches"
  | "movements"
  | "adjustments"
  | "counts"
  | "suppliers"
  | "purchase-orders"
  | "goods-receipts"
  | "invoices"
  | "supplier-returns"
  | "expenses"
  | "cash"
  | "reports"
  | "notifications"
  | "staff"
  | "roles"
  | "settings"
  | "audit";

export const NAVIGATION: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/", icon: "dashboard", permission: "dashboard:read" },
      { label: "Point of sale", href: "/pos", icon: "pos", permission: "sale:create", shortLabel: "POS" },
      { label: "Sales", href: "/sales", icon: "sales", permission: "sale:read" },
      { label: "Returns", href: "/returns", icon: "returns", permission: "sale:refund" },
    ],
  },
  {
    label: "Catalogue",
    items: [{ label: "Products", href: "/products", icon: "products", permission: "product:read" }],
  },
  {
    label: "Inventory",
    items: [
      { label: "Stock overview", href: "/inventory", icon: "stock", permission: "inventory:read" },
      { label: "Batches", href: "/inventory/batches", icon: "batches", permission: "inventory:read" },
      { label: "Movements", href: "/inventory/movements", icon: "movements", permission: "inventory:movement:read" },
      { label: "Adjustments", href: "/inventory/adjustments", icon: "adjustments", permission: "inventory:adjust" },
      { label: "Stock counts", href: "/inventory/counts", icon: "counts", permission: "inventory:count" },
    ],
  },
  {
    label: "Purchasing",
    items: [
      { label: "Suppliers", href: "/suppliers", icon: "suppliers", permission: "supplier:read" },
      { label: "Purchase orders", href: "/purchase-orders", icon: "purchase-orders", permission: "purchase_order:read" },
      { label: "Goods receipts", href: "/goods-receipts", icon: "goods-receipts", permission: "goods_receipt:read" },
      { label: "Supplier invoices", href: "/supplier-invoices", icon: "invoices", permission: "supplier_payment:read" },
      { label: "Supplier returns", href: "/supplier-returns", icon: "supplier-returns", permission: "supplier_return:write" },
    ],
  },
  {
    label: "Patients",
    items: [
      { label: "Prescriptions", href: "/prescriptions", icon: "prescriptions", permission: "prescription:read" },
      { label: "Customers", href: "/customers", icon: "customers", permission: "customer:read" },
      { label: "Patients", href: "/patients", icon: "patients", permission: "patient:read" },
    ],
  },
  {
    label: "Finance",
    items: [
      { label: "Expenses", href: "/expenses", icon: "expenses", permission: "expense:read" },
      { label: "Cash sessions", href: "/cash", icon: "cash", permission: "cash:manage" },
      { label: "Reports", href: "/reports", icon: "reports", permission: "report:read" },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Notifications", href: "/notifications", icon: "notifications", permission: "notification:read" },
      { label: "Staff", href: "/staff", icon: "staff", permission: "user:read" },
      { label: "Roles & permissions", href: "/roles", icon: "roles", permission: "role:manage" },
      { label: "Settings", href: "/settings", icon: "settings", permission: "settings:read" },
      { label: "Audit trail", href: "/audit", icon: "audit", permission: "audit:read" },
    ],
  },
];

export function navigationFor(permissions: readonly string[]): NavGroup[] {
  const allowed = new Set(permissions);

  return NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.permission || allowed.has(item.permission)),
  })).filter((group) => group.items.length > 0);
}

export function firstAllowedRoute(permissions: readonly string[]): string {
  for (const group of NAVIGATION) {
    for (const item of group.items) {
      if (!item.permission || permissions.includes(item.permission)) {
        return item.href;
      }
    }
  }
  return "/login";
}
