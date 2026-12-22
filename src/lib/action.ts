import "server-only";

import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";

import { ForbiddenError, requirePermission, type CurrentUser } from "@/lib/auth-session";
import type { PermissionKey } from "@/lib/permissions";
import type { ActionState } from "@/lib/action-state";

export type { ActionState } from "@/lib/action-state";
export { initialActionState } from "@/lib/action-state";

/** A business rule the user can fix, as opposed to an unexpected failure. */
export class ActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionError";
  }
}

function zodErrors(error: ZodError): Record<string, string[]> {
  const errors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const field = issue.path[0]?.toString() ?? "form";
    errors[field] = [...(errors[field] ?? []), issue.message];
  }

  return errors;
}

/**
 * Wraps a Server Action with the checks that must never be skipped:
 * a live session, a permission check, Zod validation and user-safe errors.
 * Redirects and not-found signals are re-thrown so Next can handle them.
 *
 * Pass the submitted `formData` so a failed submission can send the entered
 * values back and the form can refill itself instead of resetting.
 */
export async function runAction(
  permission: PermissionKey,
  handler: (user: CurrentUser) => Promise<ActionState>,
  formData?: FormData,
): Promise<ActionState> {
  const submitted = formData ? submittedValues(formData) : undefined;

  try {
    const user = await requirePermission(permission);
    return await handler(user);
  } catch (error) {
    unstable_rethrow(error);

    if (error instanceof ZodError) {
      return {
        ok: false,
        message: "Please check the highlighted fields.",
        errors: zodErrors(error),
        data: submitted,
      };
    }

    if (error instanceof ActionError) {
      return { ok: false, message: error.message, data: submitted };
    }

    if (error instanceof ForbiddenError) {
      return { ok: false, message: error.message };
    }

    console.error("[action] unexpected failure", error);
    return {
      ok: false,
      message: "Something went wrong. Please try again, and tell an administrator if it continues.",
    };
  }
}

/** Plain form values that are safe to serialise back to the client. */
function submittedValues(formData: FormData): Record<string, string | string[]> {
  const values: Record<string, string | string[]> = {};

  for (const [key, value] of formData.entries()) {
    if (typeof value !== "string") continue;

    const existing = values[key];
    if (existing === undefined) {
      values[key] = value;
    } else {
      values[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
    }
  }

  // Changes on every submission so the form can remount and refill itself
  // with the echoed values instead of React clearing the inputs.
  values.__attempt = String(Date.now());

  return values;
}

export function fieldErrorsToMap(error: ZodError): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path[0]?.toString();
    if (field && !map[field]) map[field] = issue.message;
  }
  return map;
}
