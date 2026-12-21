# 0009. Connectors are MCP connections chosen per user, discovered on demand

Status: Accepted (2026-12-21)

## Context
Milestone 7 adds the connectors after GitHub (PRODUCT_SPEC §9): Gmail, Drive, Calendar, Notion,
Slack. Google made its Workspace MCP servers generally available on 2026-11-24 and requires AI agents
to use them (or the Workspace CLI) instead of the REST APIs from 2027-02-01. Notion and Slack host
their own MCP servers with their own OAuth. eve supports MCP connections, per-user auth, Vercel
Connect sign-in, dynamic connections and deferred discovery (`eve__search`, `eve__tool`).

## Decision
- **One catalog** (`shared/connectors/catalog.ts`) names each connector, its MCP endpoint, its auth
  and the environment variable that can switch it to Vercel Connect. Agent, web app and the
  `capabilities` tool all read it.
- **Google services** (`gmailmcp`, `drivemcp`, `calendarmcp.googleapis.com`) run on the person's
  Google account, linked in Settings → Connections through Better Auth with only that service's
  scopes (incremental grants, offline access). Better Auth encrypts and refreshes the tokens; the
  connection's `getToken` reads a fresh one per call. We don't build our own Google API tools.
- **Notion and Slack** use Vercel Connect (`connect(<uid>)`, per user). eve asks the person to sign
  in the first time a tool is used, and the web client shows that prompt. Any Google service can use
  Vercel Connect instead by setting its `CLARA_CONNECT_*` variable.
- **Per-user, per-turn set:** `agent/connections/workspace.ts` is a dynamic connection. It offers
  Google connectors only when the signed-in person's grant covers them (looked up once per turn), and
  Vercel Connect connectors whenever configured. Local and unauthenticated callers get none.
- **Discovery:** connection tools are never in the prompt; Clara finds them with `eve__search`
  (`gmail__`, …). The `capabilities` tool tells her, per person, what's ready, what needs connecting
  and where, and what isn't set up. Workflow skills (`inbox-triage`, `meeting-prep`,
  `workspace-research`) are deferred and found the same way; `connector-work` is always listed.
- **Risk by verb, enforced twice:** a connection tool whose name starts with a read verb runs; a
  draft runs; anything that sends, posts, creates, updates, shares, deletes, or that Clara doesn't
  recognise needs approval. The rule is in the connection's own `approval` and in the root approval
  policy, so it holds however the tool is reached.

## Consequences
- New connectors are a catalog entry plus, for Google, scopes. Linear, Microsoft 365 and HubSpot
  follow the same path.
- Verb classification is conservative: a new read tool with an unusual name asks for approval until
  it's added to the read verbs. That's the safe failure.
- Gmail, Drive and Calendar share one Google link, so disconnecting removes all three.
- Specialists can't reach connectors; Clara passes them only the data an assignment needs.
- Live calls weren't run in development (no Google OAuth client or Vercel Connect connectors here);
  unit tests cover the catalog, grants, planning, approvals and discovery.
