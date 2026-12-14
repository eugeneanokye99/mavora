/**
 * Permission catalogue and default role presets.
 *
 * Permissions are stored in the database (`Permission`, `RolePermission`) so an
 * owner can build custom roles later. These presets are only used to seed that
 * data and to keep TypeScript honest about permission keys.
 */

export const PERMISSIONS = [
  // Dashboard
  { key: "dashboard:read", name: "View dashboard", group: "Dashboard" },

  // Catalogue
  { key: "product:read", name: "View products", group: "Catalogue" },
  { key: "product:write", name: "Create and edit products", group: "Catalogue" },
  { key: "product:classification:change", name: "Change prescription classification", group: "Catalogue" },
  { key: "product:import", name: "Import products", group: "Catalogue" },

  // Inventory
  { key: "inventory:read", name: "View stock", group: "Inventory" },
  { key: "inventory:receive", name: "Receive stock", group: "Inventory" },
  { key: "inventory:adjust", name: "Request stock adjustments", group: "Inventory" },
  { key: "inventory:adjust:approve", name: "Approve stock adjustments", group: "Inventory" },
  { key: "inventory:count", name: "Perform stock counts", group: "Inventory" },
  { key: "inventory:count:approve", name: "Approve stock counts", group: "Inventory" },
  { key: "inventory:transfer", name: "Transfer stock between locations", group: "Inventory" },
  { key: "inventory:movement:read", name: "View stock movement history", group: "Inventory" },

  // Purchasing
  { key: "supplier:read", name: "View suppliers", group: "Purchasing" },
  { key: "supplier:write", name: "Manage suppliers", group: "Purchasing" },
  { key: "purchase_order:read", name: "View purchase orders", group: "Purchasing" },
  { key: "purchase_order:write", name: "Create purchase orders", group: "Purchasing" },
  { key: "purchase_order:approve", name: "Approve purchase orders", group: "Purchasing" },
  { key: "goods_receipt:read", name: "View goods receipts", group: "Purchasing" },
  { key: "goods_receipt:write", name: "Receive goods", group: "Purchasing" },
  { key: "supplier_payment:read", name: "View supplier payments", group: "Purchasing" },
  { key: "supplier_payment:write", name: "Record supplier payments", group: "Purchasing" },
  { key: "supplier_return:write", name: "Return goods to suppliers", group: "Purchasing" },

  // Sales
  { key: "sale:read", name: "View sales", group: "Sales" },
  { key: "sale:create", name: "Process sales", group: "Sales" },
  { key: "sale:discount", name: "Apply discounts within limit", group: "Sales" },
  { key: "sale:discount:override", name: "Approve discounts beyond limit", group: "Sales" },
  { key: "sale:void", name: "Void sales", group: "Sales" },
  { key: "sale:refund", name: "Process refunds and returns", group: "Sales" },
  { key: "sale:credit", name: "Sell on customer credit", group: "Sales" },

  // Prescriptions
  { key: "prescription:read", name: "View prescriptions", group: "Prescriptions" },
  { key: "prescription:create", name: "Capture prescriptions", group: "Prescriptions" },
  { key: "prescription:verify", name: "Verify prescriptions", group: "Prescriptions" },
  { key: "prescription:dispense", name: "Dispense medicines", group: "Prescriptions" },

  // Customers and patients
  { key: "customer:read", name: "View customers", group: "Customers" },
  { key: "customer:write", name: "Manage customers", group: "Customers" },
  { key: "patient:read", name: "View patient records", group: "Customers" },
  { key: "patient:write", name: "Manage patient records", group: "Customers" },

  // Finance
  { key: "expense:read", name: "View expenses", group: "Finance" },
  { key: "expense:write", name: "Record expenses", group: "Finance" },
  { key: "cash:manage", name: "Manage cash sessions", group: "Finance" },
  { key: "finance:read", name: "View financial summaries", group: "Finance" },

  // Reports
  { key: "report:read", name: "View operational reports", group: "Reports" },
  { key: "report:financial", name: "View financial reports", group: "Reports" },
  { key: "report:export", name: "Export reports", group: "Reports" },

  // Administration
  { key: "user:read", name: "View staff accounts", group: "Administration" },
  { key: "user:manage", name: "Manage staff accounts", group: "Administration" },
  { key: "role:manage", name: "Manage roles and permissions", group: "Administration" },
  { key: "settings:read", name: "View settings", group: "Administration" },
  { key: "settings:manage", name: "Manage settings", group: "Administration" },
  { key: "audit:read", name: "View audit trail", group: "Administration" },
  { key: "notification:read", name: "View notifications", group: "Administration" },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const PERMISSION_KEYS = PERMISSIONS.map((permission) => permission.key);

function except(...keys: PermissionKey[]): PermissionKey[] {
  const excluded = new Set<string>(keys);
  return PERMISSION_KEYS.filter((key) => !excluded.has(key));
}

const CLINICAL: PermissionKey[] = [
  "dashboard:read",
  "product:read",
  "inventory:read",
  "inventory:movement:read",
  "sale:read",
  "sale:create",
  "sale:discount",
  "sale:refund",
  "prescription:read",
  "prescription:create",
  "prescription:verify",
  "prescription:dispense",
  "customer:read",
  "customer:write",
  "patient:read",
  "patient:write",
  "report:read",
  "notification:read",
];

export type RolePreset = {
  key: string;
  name: string;
  description: string;
  permissions: PermissionKey[];
};

export const ROLE_PRESETS: RolePreset[] = [
  {
    key: "owner",
    name: "Owner",
    description: "Full business oversight and configuration.",
    permissions: [...PERMISSION_KEYS],
  },
  {
    key: "manager",
    name: "Manager",
    description: "Runs daily operations and approves sensitive actions.",
    permissions: except("user:manage", "role:manage", "settings:manage"),
  },
  {
    key: "pharmacist",
    name: "Pharmacist",
    description: "Verifies prescriptions and dispenses medicines.",
    permissions: CLINICAL,
  },
  {
    key: "technician",
    name: "Pharmacy Technician",
    description: "Dispenses under supervision and assists with stock.",
    permissions: [
      "dashboard:read",
      "product:read",
      "inventory:read",
      "inventory:adjust",
      "inventory:movement:read",
      "sale:read",
      "sale:create",
      "prescription:read",
      "prescription:dispense",
      "customer:read",
      "patient:read",
      "notification:read",
    ],
  },
  {
    key: "cashier",
    name: "Cashier",
    description: "Handles POS sales and payments.",
    permissions: [
      "dashboard:read",
      "product:read",
      "inventory:read",
      "sale:read",
      "sale:create",
      "sale:discount",
      "customer:read",
      "customer:write",
      "patient:read",
      "notification:read",
    ],
  },
  {
    key: "inventory_officer",
    name: "Inventory Officer",
    description: "Receives, counts and adjusts stock.",
    permissions: [
      "dashboard:read",
      "product:read",
      "product:write",
      "inventory:read",
      "inventory:receive",
      "inventory:adjust",
      "inventory:count",
      "inventory:transfer",
      "inventory:movement:read",
      "goods_receipt:read",
      "goods_receipt:write",
      "purchase_order:read",
      "supplier:read",
      "report:read",
      "notification:read",
    ],
  },
  {
    key: "procurement_officer",
    name: "Procurement Officer",
    description: "Manages suppliers and purchase orders.",
    permissions: [
      "dashboard:read",
      "product:read",
      "supplier:read",
      "supplier:write",
      "purchase_order:read",
      "purchase_order:write",
      "goods_receipt:read",
      "supplier_payment:read",
      "supplier_payment:write",
      "supplier_return:write",
      "inventory:read",
      "report:read",
      "notification:read",
    ],
  },
  {
    key: "accountant",
    name: "Accountant",
    description: "Records expenses and reconciles finances.",
    permissions: [
      "dashboard:read",
      "finance:read",
      "expense:read",
      "expense:write",
      "cash:manage",
      "supplier_payment:read",
      "supplier_payment:write",
      "sale:read",
      "purchase_order:read",
      "supplier:read",
      "customer:read",
      "customer:write",
      "report:read",
      "report:financial",
      "report:export",
      "notification:read",
    ],
  },
  {
    key: "administrator",
    name: "Administrator",
    description: "Technical configuration and user management. No clinical rights.",
    permissions: [
      "dashboard:read",
      "user:read",
      "user:manage",
      "role:manage",
      "settings:read",
      "settings:manage",
      "audit:read",
      "notification:read",
    ],
  },
];

export const ROLE_KEYS = ROLE_PRESETS.map((role) => role.key);
