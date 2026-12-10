"use client";

import { useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

type ConfirmActionProps = {
  action: (formData: FormData) => unknown | Promise<unknown>;
  fields?: Record<string, string>;
  trigger: ReactNode;
  triggerVariant?: ComponentProps<typeof Button>["variant"];
  triggerSize?: ComponentProps<typeof Button>["size"];
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
};

/**
 * Destructive or irreversible action behind an explicit confirmation.
 * The server action receives the hidden fields as ordinary FormData.
 */
export function ConfirmAction({
  action,
  fields = {},
  trigger,
  triggerVariant = "destructive",
  triggerSize = "default",
  title,
  description,
  confirmLabel = "Confirm",
  destructive = true,
}: ConfirmActionProps) {
  const [open, setOpen] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={<Button variant={triggerVariant} size={triggerSize} />}
      >
        {trigger}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form action={async (formData) => { await action(formData); }}>
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
            <Button
              type="submit"
              variant={destructive ? "destructive" : "default"}
              onClick={() => setOpen(false)}
            >
              {confirmLabel}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
