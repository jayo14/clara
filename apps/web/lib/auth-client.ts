import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Same-origin Better Auth client (served by app/api/auth/[...all]). */
export const authClient = createAuthClient({ plugins: [emailOTPClient()] });
