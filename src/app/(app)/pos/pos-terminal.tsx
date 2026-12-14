"use client";

import { useActionState, useMemo, useState, type KeyboardEvent } from "react";
import {
  AlertCircle,
  Banknote,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
} from "lucide-react";

import { initialActionState, type ActionState } from "@/lib/action-state";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  SALE_PAYMENT_METHODS,
  SALE_PAYMENT_METHOD_LABELS,
  type SalePaymentMethod,
} from "@/lib/validation/sale";
import { EmptyState } from "@/components/app/empty-state";
import { NativeSelect } from "@/components/app/native-select";
import { StatusBadge } from "@/components/app/status-badge";
import { SubmitButton } from "@/components/app/submit-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { createSaleAction } from "./actions";
import type { PosCustomer, PosPrescription, PosProduct } from "./types";

type CartLine = {
  productId: string;
  quantity: number;
  discount: string;
};

type PaymentLine = {
  method: SalePaymentMethod;
  amount: string;
  reference: string;
};

type PosTerminalProps = {
  products: PosProduct[];
  customers: PosCustomer[];
  prescriptions: PosPrescription[];
  initialPrescriptionId?: string;
  cashierName: string;
  canDiscount: boolean;
  canOverrideDiscount: boolean;
  canCredit: boolean;
  canDispenseControlled: boolean;
  discountLimit: number;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Reads a money input typed with commas, spaces or a currency symbol. */
function parseAmount(value: string): number {
  const normalized = value.replace(/,/g, "").replace(/[^\d.-]/g, "");
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : 0;
}

function quickAmounts(total: number): number[] {
  const options = [round2(total)];
  for (const step of [50, 100, 200]) {
    const bumped = Math.ceil(total / step) * step;
    if (bumped > total) options.push(round2(bumped));
  }
  return [...new Set(options)].slice(0, 4);
}

export function PosTerminal({
  products,
  customers,
  prescriptions,
  initialPrescriptionId,
  cashierName,
  canDiscount,
  canOverrideDiscount,
  canCredit,
  canDispenseControlled,
  discountLimit,
}: PosTerminalProps) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [customerId, setCustomerId] = useState("");
  const [prescriptionId, setPrescriptionId] = useState(initialPrescriptionId ?? "");
  const [notes, setNotes] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payments, setPayments] = useState<PaymentLine[]>([
    { method: "CASH", amount: "", reference: "" },
  ]);
  const [state, formAction] = useActionState(
    async (_previous: ActionState, formData: FormData) => createSaleAction(formData),
    initialActionState,
  );

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  const cart = useMemo(
    () =>
      lines.flatMap((line) => {
        const product = productById.get(line.productId);
        if (!product) return [];

        const gross = round2(line.quantity * Number(product.sellingPrice));
        const discount = Math.min(
          Math.max(parseAmount(line.discount), 0),
          gross,
        );
        return [{ line, product, gross, discount, net: round2(gross - discount) }];
      }),
    [lines, productById],
  );

  const subtotal = round2(cart.reduce((sum, entry) => sum + entry.gross, 0));
  const discountTotal = round2(cart.reduce((sum, entry) => sum + entry.discount, 0));
  const total = round2(Math.max(0, subtotal - discountTotal));
  const itemCount = cart.reduce((sum, entry) => sum + entry.line.quantity, 0);

  const customer = customers.find((entry) => entry.id === customerId) ?? null;
  const creditAvailable = customer
    ? Math.max(0, Number(customer.creditLimit) - Number(customer.balance))
    : 0;

  const selectedPrescription =
    prescriptions.find((entry) => entry.id === prescriptionId) ?? null;
  const rxEntries = cart.filter(
    (entry) =>
      entry.product.prescriptionClass === "PRESCRIPTION_ONLY" ||
      entry.product.prescriptionClass === "CONTROLLED",
  );
  const hasControlled = rxEntries.some(
    (entry) => entry.product.prescriptionClass === "CONTROLLED",
  );
  const rxMissing = rxEntries.length > 0 && !selectedPrescription;
  const rxUnused = selectedPrescription !== null && rxEntries.length === 0;
  const rxMismatch = selectedPrescription
    ? rxEntries.find(
        (entry) => !selectedPrescription.productIds.includes(entry.product.id),
      )
    : undefined;
  const controlledBlocked = hasControlled && !canDispenseControlled;
  const controlledUnverified =
    hasControlled &&
    selectedPrescription !== null &&
    !["VERIFIED", "PARTIALLY_DISPENSED"].includes(selectedPrescription.status);

  const blockReason =
    lines.length === 0
      ? "Add at least one item to start a sale."
      : rxUnused
        ? "This cart has no prescription-only items. Remove the prescription link."
        : rxMissing
          ? prescriptions.length === 0
            ? "This cart has a prescription-only item, but no prescriptions are on file yet."
            : "Choose a prescription for the prescription-only items in this cart."
          : rxMismatch
          ? `${rxMismatch.product.name} is not on prescription ${selectedPrescription?.reference}.`
          : controlledBlocked
            ? "Only a registered pharmacist can dispense controlled medicines."
            : controlledUnverified
              ? "A pharmacist must verify this prescription before dispensing controlled medicines."
              : null;

  const tendered = round2(
    payments.reduce((sum, payment) => sum + parseAmount(payment.amount), 0),
  );
  const changeDue = round2(Math.max(0, tendered - total));
  const shortfall = round2(Math.max(0, total - tendered));
  const canPutOnCredit =
    canCredit &&
    customer !== null &&
    creditAvailable > 0 &&
    shortfall > 0 &&
    shortfall <= creditAvailable;
  const paymentBlocked = shortfall > 0 && !canPutOnCredit;

  const creditMessage = !canCredit
    ? "You do not have permission to sell on credit. Collect the full amount."
    : !customer
      ? "Choose a customer in the cart to sell on credit."
      : creditAvailable <= 0
        ? `${customer.name} has no available credit.`
        : shortfall > creditAvailable
          ? `That is more than ${customer.name}'s available credit of ${formatMoney(creditAvailable)}.`
          : `${formatMoney(shortfall)} will be added to ${customer.name}'s credit balance.`;

  const categories = useMemo(() => {
    const found = new Set<string>();
    for (const product of products) {
      if (product.categoryName) found.add(product.categoryName);
    }
    return [...found].sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();

    return products.filter((product) => {
      if (category !== "all" && product.categoryName !== category) return false;
      if (!term) return true;
      return `${product.name} ${product.sku} ${product.genericName ?? ""}`
        .toLowerCase()
        .includes(term);
    });
  }, [products, query, category]);

  const payload = {
    customerId: customerId || undefined,
    prescriptionId: prescriptionId || undefined,
    notes: notes || undefined,
    items: lines.map((line) => ({
      productId: line.productId,
      quantity: line.quantity,
      discount: parseAmount(line.discount),
    })),
    payments: payments
      .filter((payment) => parseAmount(payment.amount) > 0)
      .map((payment) => ({
        method: payment.method,
        amount: parseAmount(payment.amount),
        reference: payment.reference || undefined,
      })),
  };

  function addProduct(product: PosProduct) {
    const maxQuantity = Math.floor(product.stock);
    if (maxQuantity < 1) return;

    setLines((current) => {
      const existing = current.find((line) => line.productId === product.id);
      if (existing) {
        return current.map((line) =>
          line.productId === product.id
            ? { ...line, quantity: Math.min(maxQuantity, line.quantity + 1) }
            : line,
        );
      }
      return [...current, { productId: product.id, quantity: 1, discount: "" }];
    });
  }

  /** Copies the remaining quantities of the linked prescription into the cart. */
  function addPrescriptionItems() {
    if (!selectedPrescription) return;

    setLines((current) => {
      const next = [...current];

      for (const item of selectedPrescription.items) {
        const product = productById.get(item.productId);
        if (!product) continue;

        const maximum = Math.floor(product.stock);
        if (maximum < 1) continue;

        // The POS sells whole units (bottles, vials, tablets), so round the
        // remaining prescribed quantity down and never exceed shelf stock.
        // Fractional remainders cannot be rung up here and are skipped.
        const desired = Math.min(Math.floor(item.remaining), maximum);
        if (desired < 1) continue;
        const index = next.findIndex((line) => line.productId === product.id);

        if (index >= 0) {
          next[index] = {
            ...next[index],
            quantity: Math.max(next[index].quantity, desired),
          };
        } else {
          next.push({ productId: product.id, quantity: desired, discount: "" });
        }
      }

      return next;
    });
  }

  function changeQuantity(productId: string, quantity: number) {
    const product = productById.get(productId);
    if (!product) return;

    if (quantity <= 0) {
      setLines((current) => current.filter((line) => line.productId !== productId));
      return;
    }

    const maximum = Math.max(1, Math.floor(product.stock));
    const next = Math.min(Math.max(1, Math.floor(quantity)), maximum);
    setLines((current) =>
      current.map((line) =>
        line.productId === productId ? { ...line, quantity: next } : line,
      ),
    );
  }

  function setDiscount(productId: string, value: string) {
    setLines((current) =>
      current.map((line) =>
        line.productId === productId ? { ...line, discount: value } : line,
      ),
    );
  }

  function removeLine(productId: string) {
    setLines((current) => current.filter((line) => line.productId !== productId));
  }

  function clearSale() {
    setLines([]);
    setCustomerId("");
    setNotes("");
    setPrescriptionId("");
    setPayments([{ method: "CASH", amount: "", reference: "" }]);
    setPaymentOpen(false);
  }

  function openPayment() {
    if (blockReason || total <= 0) return;
    setPayments([{ method: "CASH", amount: total.toFixed(2), reference: "" }]);
    setCartOpen(false);
    setPaymentOpen(true);
  }

  function updatePayment(index: number, patch: Partial<PaymentLine>) {
    setPayments((current) =>
      current.map((payment, position) =>
        position === index ? { ...payment, ...patch } : payment,
      ),
    );
  }

  function addPaymentRow() {
    setPayments((current) =>
      current.length >= 8
        ? current
        : [...current, { method: "CASH", amount: "", reference: "" }],
    );
  }

  function removePaymentRow(index: number) {
    setPayments((current) =>
      current.length === 1
        ? current
        : current.filter((_, position) => position !== index),
    );
  }

  function setPrimaryAmount(amount: number) {
    setPayments((current) => {
      const [first, ...rest] = current;
      if (!first) return [{ method: "CASH", amount: amount.toFixed(2), reference: "" }];
      return [{ ...first, method: "CASH", amount: amount.toFixed(2) }, ...rest];
    });
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();

    const term = query.trim().toLowerCase();
    if (!term) return;

    const exactSku = products.find((product) => product.sku.toLowerCase() === term);
    const target = exactSku ?? filteredProducts[0];
    if (!target) return;

    addProduct(target);
    setQuery("");
  }

  const cartBody = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 border-b border-border p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading text-sm font-semibold text-foreground">Current sale</h2>
          <span className="truncate text-xs text-muted-foreground">{cashierName}</span>
        </div>

        <NativeSelect
          value={customerId}
          onChange={(event) => setCustomerId(event.target.value)}
          aria-label="Customer"
        >
          <option value="">Walk-in customer</option>
          {customers.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
              {entry.phone ? ` · ${entry.phone}` : ""}
            </option>
          ))}
        </NativeSelect>

        {customer ? (
          <p className="text-xs text-muted-foreground">
            Credit limit {formatMoney(customer.creditLimit)} · Outstanding{" "}
            {formatMoney(customer.balance)} · Available {formatMoney(creditAvailable)}
          </p>
        ) : null}

        <div className="space-y-1">
          <NativeSelect
            value={prescriptionId}
            onChange={(event) => setPrescriptionId(event.target.value)}
            aria-label="Prescription"
          >
            <option value="">No prescription linked</option>
            {prescriptions.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.reference} · {entry.patientName} ·{" "}
                {entry.status === "PARTIALLY_DISPENSED"
                  ? "partial"
                  : entry.status === "VERIFIED"
                    ? "verified"
                    : "received"}
              </option>
            ))}
          </NativeSelect>
          {selectedPrescription && selectedPrescription.items.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-start"
              onClick={addPrescriptionItems}
            >
              <Plus className="size-4" aria-hidden />
              Add {selectedPrescription.items.length} prescribed item
              {selectedPrescription.items.length === 1 ? "" : "s"} (remaining)
            </Button>
          ) : null}
          {rxEntries.length > 0 ? (
            <p className="text-xs text-warning">
              {rxEntries.length} prescription-only line
              {rxEntries.length === 1 ? "" : "s"} in this cart.
            </p>
          ) : null}
        </div>

        <Input
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Sale notes (optional)"
          aria-label="Sale notes"
          maxLength={300}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        {cart.length === 0 ? (
          <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 text-center">
            <ShoppingCart className="size-6 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium text-foreground">Cart is empty</p>
            <p className="text-xs text-muted-foreground">
              Tap a product to add it, or scan a barcode into the search box.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {cart.map(({ line, product, gross, discount, net }) => (
              <li key={line.productId} className="flex gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {product.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatMoney(product.sellingPrice)} / {product.unit}
                  </p>
                  {canDiscount ? (
                    <div className="mt-1 flex items-center gap-1">
                      <span className="text-[0.65rem] text-muted-foreground">Disc. GH₵</span>
                      <Input
                        value={line.discount}
                        onChange={(event) => setDiscount(line.productId, event.target.value)}
                        inputMode="decimal"
                        placeholder="0.00"
                        aria-label={`Discount for ${product.name}`}
                        className="h-6 w-16 px-1 text-xs"
                      />
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center gap-1 self-start">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    onClick={() => changeQuantity(line.productId, line.quantity - 1)}
                    aria-label={`Reduce ${product.name}`}
                  >
                    <Minus aria-hidden />
                  </Button>
                  <span className="tabular w-7 text-center text-sm">{line.quantity}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    onClick={() => changeQuantity(line.productId, line.quantity + 1)}
                    disabled={line.quantity >= Math.floor(product.stock)}
                    aria-label={`Add another ${product.name}`}
                  >
                    <Plus aria-hidden />
                  </Button>
                </div>

                <div className="flex flex-col items-end gap-1">
                  <span className="tabular text-sm font-medium text-foreground">
                    {formatMoney(net)}
                  </span>
                  {discount > 0 ? (
                    <span className="tabular text-[0.65rem] text-muted-foreground line-through">
                      {formatMoney(gross)}
                    </span>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => removeLine(line.productId)}
                    aria-label={`Remove ${product.name}`}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2 border-t border-border p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Subtotal</span>
          <span className="tabular">{formatMoney(subtotal)}</span>
        </div>
        {discountTotal > 0 ? (
          <div className="flex items-center justify-between text-sm text-success">
            <span>Discount</span>
            <span className="tabular">−{formatMoney(discountTotal)}</span>
          </div>
        ) : null}
        <div className="flex items-center justify-between font-heading text-base font-semibold">
          <span>Total</span>
          <span className="tabular">{formatMoney(total)}</span>
        </div>

        {canDiscount ? (
          <p className="text-[0.65rem] text-muted-foreground">
            Discounts above {discountLimit}% need approval
            {canOverrideDiscount ? " (you can approve them)." : "."}
          </p>
        ) : null}

        {blockReason ? (
          <p className="text-xs text-destructive" role="status">
            {blockReason}
          </p>
        ) : null}

        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={openPayment}
          disabled={Boolean(blockReason) || total <= 0}
        >
          <Banknote className="size-4" aria-hidden />
          Charge {formatMoney(total)}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full"
          onClick={clearSale}
          disabled={lines.length === 0}
        >
          Clear sale
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <form id="pos-checkout" action={formAction} className="space-y-4">
        <input type="hidden" name="payload" value={JSON.stringify(payload)} />

        <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
          <section className="min-w-0 space-y-3">
            <div className="space-y-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search or scan a product…"
                  className="h-10 pl-9"
                  aria-label="Search products"
                  autoComplete="off"
                />
              </div>

              <div className="flex gap-1 overflow-x-auto pb-1">
                <Button
                  type="button"
                  size="xs"
                  variant={category === "all" ? "secondary" : "ghost"}
                  onClick={() => setCategory("all")}
                >
                  All
                </Button>
                {categories.map((entry) => (
                  <Button
                    key={entry}
                    type="button"
                    size="xs"
                    variant={category === entry ? "secondary" : "ghost"}
                    onClick={() => setCategory(entry)}
                    className="shrink-0"
                  >
                    {entry}
                  </Button>
                ))}
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-border bg-card">
                <EmptyState
                  icon={Search}
                  title="No products match"
                  description="Try a different search term, or clear the category filter."
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
                {filteredProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addProduct(product)}
                    className="flex min-h-24 flex-col justify-between gap-2 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-1">
                        <span className="line-clamp-2 text-sm font-medium text-foreground">
                          {product.name}
                        </span>
                        {product.prescriptionClass !== "OTC" ? (
                          <StatusBadge
                            status={product.prescriptionClass}
                            className="shrink-0 px-1 py-0 text-[0.6rem]"
                          />
                        ) : null}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {product.sku} · {product.stock} {product.unit} in stock
                      </p>
                    </div>
                    <span className="tabular text-sm font-semibold text-foreground">
                      {formatMoney(product.sellingPrice)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <aside className="hidden lg:block">
            <Card className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-hidden p-0">
              {cartBody}
            </Card>
          </aside>
        </div>

        <Dialog open={paymentOpen} onOpenChange={setPaymentOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Take payment</DialogTitle>
              <DialogDescription>
                Total due {formatMoney(total)}. Split across cash, mobile money or card.
              </DialogDescription>
            </DialogHeader>

            {!state.ok && state.message ? (
              <div
                className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p>{state.message}</p>
              </div>
            ) : null}

            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {quickAmounts(total).map((amount) => (
                  <Button
                    key={amount}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPrimaryAmount(amount)}
                  >
                    {formatMoney(amount)}
                  </Button>
                ))}
              </div>

              {payments.map((payment, index) => (
                <div key={index} className="flex gap-2">
                  <div className="grid flex-1 gap-2 sm:grid-cols-2">
                    <NativeSelect
                      value={payment.method}
                      onChange={(event) =>
                        updatePayment(index, {
                          method: event.target.value as SalePaymentMethod,
                        })
                      }
                      aria-label={`Payment method ${index + 1}`}
                    >
                      {SALE_PAYMENT_METHODS.map((method) => (
                        <option key={method} value={method}>
                          {SALE_PAYMENT_METHOD_LABELS[method]}
                        </option>
                      ))}
                    </NativeSelect>

                    <Input
                      value={payment.amount}
                      onChange={(event) => updatePayment(index, { amount: event.target.value })}
                      inputMode="decimal"
                      placeholder="0.00"
                      aria-label={`Payment amount ${index + 1}`}
                      className="tabular"
                    />

                    {payment.method !== "CASH" ? (
                      <Input
                        value={payment.reference}
                        onChange={(event) =>
                          updatePayment(index, { reference: event.target.value })
                        }
                        placeholder="Transaction reference (optional)"
                        aria-label={`Payment reference ${index + 1}`}
                        className="sm:col-span-2"
                      />
                    ) : null}
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => removePaymentRow(index)}
                    disabled={payments.length === 1}
                    aria-label="Remove payment"
                    className="self-start"
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              ))}

              <Button type="button" variant="outline" size="sm" onClick={addPaymentRow}>
                <Plus className="size-3.5" aria-hidden />
                Add payment method
              </Button>

              <div className="space-y-1 rounded-lg bg-muted/60 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Tendered</span>
                  <span className="tabular">{formatMoney(tendered)}</span>
                </div>
                {shortfall > 0 ? (
                  <div className="flex items-center justify-between font-medium text-warning">
                    <span>Outstanding</span>
                    <span className="tabular">{formatMoney(shortfall)}</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between font-medium text-success">
                    <span>Change</span>
                    <span className="tabular">{formatMoney(changeDue)}</span>
                  </div>
                )}
              </div>

              {shortfall > 0 ? (
                <p
                  className={cn(
                    "text-xs",
                    canPutOnCredit ? "text-muted-foreground" : "text-destructive",
                  )}
                >
                  {creditMessage}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPaymentOpen(false)}>
                Cancel
              </Button>
              <SubmitButton
                form="pos-checkout"
                pendingLabel="Completing…"
                disabled={paymentBlocked || Boolean(blockReason) || total <= 0}
              >
                Complete sale
              </SubmitButton>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </form>

      {lines.length > 0 ? (
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-background/95 p-3 backdrop-blur lg:hidden">
          <Button
            type="button"
            size="lg"
            className="w-full justify-between"
            onClick={() => setCartOpen(true)}
          >
            <span className="flex items-center gap-2">
              <ShoppingCart className="size-4" aria-hidden />
              {itemCount} item{itemCount === 1 ? "" : "s"}
            </span>
            <span className="tabular">{formatMoney(total)}</span>
          </Button>
        </div>
      ) : null}

      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="h-[85svh] gap-0 p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Current sale</SheetTitle>
          </SheetHeader>
          {cartBody}
        </SheetContent>
      </Sheet>
    </>
  );
}
