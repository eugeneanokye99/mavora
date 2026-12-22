import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Package,
  PackageCheck,
  Pill,
  ReceiptText,
  RotateCcw,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Stethoscope,
  Store,
  Truck,
  Undo2,
  UserRound,
  Users,
  Vault,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { NavIcon } from "@/lib/navigation";

const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  pos: ShoppingCart,
  sales: ReceiptText,
  returns: RotateCcw,
  prescriptions: Stethoscope,
  customers: Users,
  patients: UserRound,
  products: Pill,
  stock: Boxes,
  batches: Package,
  movements: ArrowLeftRight,
  adjustments: ClipboardList,
  counts: ClipboardCheck,
  suppliers: Store,
  "purchase-orders": FileText,
  "goods-receipts": PackageCheck,
  invoices: Truck,
  "supplier-returns": Undo2,
  expenses: Wallet,
  cash: Vault,
  reports: BarChart3,
  notifications: Bell,
  staff: Users,
  roles: ShieldCheck,
  settings: Settings,
  audit: ScrollText,
};

export function NavIcon({ name, className }: { name: NavIcon; className?: string }) {
  const Icon = ICONS[name] ?? LayoutDashboard;
  return <Icon className={className} aria-hidden />;
}
