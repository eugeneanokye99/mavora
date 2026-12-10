import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Package,
  PackageCheck,
  Pill,
  ReceiptText,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Stethoscope,
  Store,
  Truck,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { NavIcon } from "@/lib/navigation";

const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  pos: ShoppingCart,
  sales: ReceiptText,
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
  expenses: Wallet,
  cash: Wallet,
  reports: BarChart3,
  staff: Users,
  roles: ShieldCheck,
  settings: Settings,
  audit: ScrollText,
};

export function NavIcon({ name, className }: { name: NavIcon; className?: string }) {
  const Icon = ICONS[name] ?? LayoutDashboard;
  return <Icon className={className} aria-hidden />;
}
