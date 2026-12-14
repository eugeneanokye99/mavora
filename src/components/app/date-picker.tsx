"use client";

import { useState } from "react";
import { CalendarIcon, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type DatePickerProps = {
  name: string;
  defaultValue?: Date | null;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
  onChange?: (date: Date | undefined) => void;
};

/** Date picker that submits an ISO `yyyy-mm-dd` value under `name`. */
export function DatePicker({
  name,
  defaultValue,
  placeholder = "Pick a date",
  disabled,
  clearable = false,
  className,
  onChange,
}: DatePickerProps) {
  const [date, setDate] = useState<Date | undefined>(defaultValue ?? undefined);
  const [open, setOpen] = useState(false);

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <input
        type="hidden"
        name={name}
        value={date ? date.toISOString().slice(0, 10) : ""}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              className={cn(
                "h-9 w-full justify-start gap-2 font-normal",
                !date && "text-muted-foreground",
              )}
            />
          }
        >
          <CalendarIcon className="size-4" aria-hidden />
          {date ? formatDate(date) : placeholder}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <Calendar
            mode="single"
            selected={date}
            onSelect={(value) => {
              setDate(value ?? undefined);
              setOpen(false);
              onChange?.(value ?? undefined);
            }}
            autoFocus
          />
        </PopoverContent>
      </Popover>
      {clearable && date ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => {
            setDate(undefined);
            onChange?.(undefined);
          }}
          aria-label="Clear date"
        >
          <X className="size-3.5" aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}
