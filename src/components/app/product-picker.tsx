"use client";

import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type ProductOption = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  sellingPrice: string;
  purchasePrice: string;
  stock?: number;
};

type ProductPickerProps = {
  name: string;
  products: ProductOption[];
  defaultValue?: string;
  placeholder?: string;
  onSelect?: (product: ProductOption | null) => void;
};

export function ProductPicker({
  name,
  products,
  defaultValue,
  placeholder = "Search products…",
  onSelect,
}: ProductPickerProps) {
  const initial = products.find((product) => product.id === defaultValue) ?? null;
  const [selected, setSelected] = useState<ProductOption | null>(initial);
  const [open, setOpen] = useState(false);

  return (
    <>
      <input type="hidden" name={name} value={selected?.id ?? ""} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              className="h-9 w-full justify-between font-normal"
              aria-expanded={open}
            />
          }
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected ? selected.name : placeholder}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(24rem,calc(100vw-2rem))] p-0">
          <Command>
            <CommandInput placeholder="Search by name or SKU…" />
            <CommandList>
              <CommandEmpty>No products found.</CommandEmpty>
              {products.map((product) => (
                <CommandItem
                  key={product.id}
                  value={`${product.name} ${product.sku}`}
                  onSelect={() => {
                    setSelected(product);
                    setOpen(false);
                    onSelect?.(product);
                  }}
                  className="flex items-start gap-2"
                >
                  <Check
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      selected?.id === product.id ? "opacity-100" : "opacity-0",
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{product.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {product.sku}
                      {typeof product.stock === "number" ? ` · ${product.stock} ${product.unit} in stock` : ""}
                    </span>
                  </span>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </>
  );
}
