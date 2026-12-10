import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type MoneyInputProps = {
  name: string;
  id?: string;
  defaultValue?: string | number;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
};

/** Currency input. The value is submitted as a decimal string, e.g. "12.50". */
export function MoneyInput({
  name,
  id,
  defaultValue,
  placeholder = "0.00",
  required,
  disabled,
  className,
}: MoneyInputProps) {
  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-xs font-medium text-muted-foreground">
        GH₵
      </span>
      <Input
        id={id ?? name}
        name={name}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={defaultValue}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        className="tabular pl-10"
      />
    </div>
  );
}

type QuantityInputProps = {
  name: string;
  id?: string;
  defaultValue?: string | number;
  placeholder?: string;
  unit?: string;
  step?: string;
  min?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
};

export function QuantityInput({
  name,
  id,
  defaultValue,
  placeholder = "0",
  unit,
  step = "1",
  min = "0",
  required,
  disabled,
  className,
}: QuantityInputProps) {
  return (
    <div className={cn("relative", className)}>
      <Input
        id={id ?? name}
        name={name}
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        defaultValue={defaultValue}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        className={cn("tabular", unit && "pr-14")}
      />
      {unit ? (
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">
          {unit}
        </span>
      ) : null}
    </div>
  );
}
