# 0006. Better Auth for web sign-in, verified in the eve channel

Status: Accepted (2026-12-21)

## Context
The web client needs real accounts before BYOK and session ownership mean anything. eve channels
accept any `AuthFn`; the web app and the agent are served from one origin through `withEve`.

## Decision
- Better Auth 1.7 (stable; Auth.js v5 is still in beta) with its Drizzle adapter on the app's
  Postgres (`shared/auth.ts`, `shared/db/schema.ts`). Email and password, plus GitHub when
  `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET` are set.
- The Next.js app serves Better Auth at `/api/auth/*` and gates every page on a session.
- The eve channel's first authenticator (`agent/lib/web-auth.ts`) verifies the same session cookie
  with `auth.api.getSession` and maps the person to `principalType: "user"`, authenticator
  `clara-web`. `vercelOidc()` and `localDev()` follow; `placeholderAuth()` is gone.

## Consequences
- One sign-in covers the UI and every `/eve/v1/*` route; eve's session membership then limits each
  conversation to the person who started it.
- Better Auth's cookie cache (5 minutes) means a revoked session can keep agent access for up to
  that long.
- The chat list (`chat` table) is only an index of session ids and titles; eve stays the source of
  truth for conversations.
