export type ActionState = {
  ok: boolean;
  message?: string;
  errors?: Record<string, string[]>;
  data?: Record<string, unknown>;
};

export const initialActionState: ActionState = { ok: false };
