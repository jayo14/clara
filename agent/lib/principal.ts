/** Who is behind a call. Import-free so workflow bodies can use it. */
export const WEB_AUTHENTICATOR = "clara-web";

type Principal = { principalType?: string; authenticator?: string; principalId?: string } | null | undefined;

/** The signed-in Clara web user's id, or undefined for every other caller. */
export function webUserId(principal: Principal): string | undefined {
  return principal?.principalType === "user" && principal.authenticator === WEB_AUTHENTICATOR ? principal.principalId : undefined;
}
