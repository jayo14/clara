/** Where the address waiting for its code is kept, so it never sits in a URL. */
const KEY = "clara:verify-email";

export function toVerifyEmail(email: string): void {
  window.sessionStorage.setItem(KEY, email);
  window.location.assign("/verify-email");
}

export const pendingEmail = (): string | null => window.sessionStorage.getItem(KEY);
export const clearPendingEmail = (): void => window.sessionStorage.removeItem(KEY);
