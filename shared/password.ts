/** Password rules, shared by the forms and the server that enforces them. */
export const MIN_PASSWORD = 8;

export interface PasswordCheck {
  long: boolean;
  number: boolean;
  symbol: boolean;
  /** 0 to 4 bars. */
  strength: number;
  ok: boolean;
}

export function checkPassword(password: string): PasswordCheck {
  const long = password.length >= MIN_PASSWORD;
  const number = /\d/.test(password);
  const symbol = /[^\p{L}\p{N}\s]/u.test(password);
  const letters = /\p{L}/u.test(password);
  return { long, number, symbol, strength: [long, number, symbol, letters].filter(Boolean).length, ok: long && number };
}

export function passwordHint(password: string): string {
  const c = checkPassword(password);
  if (!c.long) return `Use at least ${MIN_PASSWORD} characters.`;
  if (!c.number) return "Almost. Add a number.";
  if (!c.symbol) return "Good. Add a symbol to make it strong.";
  return "Strong.";
}

/** jo•••@gmail.com */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  return at < 1 ? email : `${email.slice(0, Math.min(2, at))}•••${email.slice(at)}`;
}
