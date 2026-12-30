import type { InputHTMLAttributes } from "react";

/** Stops the phone keyboard from changing a username as it is typed. */
export const USERNAME_FIELD_PROPS = {
  autoCapitalize: "none",
  autoCorrect: "off",
  spellCheck: false,
} as const satisfies InputHTMLAttributes<HTMLInputElement>;
