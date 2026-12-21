# 0013. Clara's computer is a sandboxed browser the person can watch and take over

Status: Accepted (2026-12-21)

## Context
Some work needs a real website: forms, dashboards, pages without an API. A browser can also spend
money, send messages and leak credentials, and a model's own description of a click can't be trusted.

## Decision
- **An `operator` specialist** with one tool, `computer`, on `@eve/agent-browser`. It has no
  repository, file or connector tools.
- **Its own sandbox.** The operator reaches the open web, so it is kept apart from the sandboxes that
  hold code and files. Only public http(s) addresses can be opened.
- **Rules read the page, not the model** (`agent/lib/computer.ts`). Before each action, trusted code
  asks the live page what the element is:
  - Passwords, codes and payment fields are refused. Clara hands over to the person.
  - Signing in is refused in the same way.
  - Anything that commits something (submit, pay, send, delete) needs `final: true`, which the root
    approval policy always shows to the person.
- **The person can pause, take control and hand back.** The browser actions wait on an eve hook while
  the person drives. Their clicks and typing go through `POST /eve/v1/runs/:sessionId/computer`,
  which checks the owner. They travel encrypted, bound to that person and task, because eve keeps
  hook payloads in its durable log and the person may be typing a password.
- **One row per task** (`computer_session`) holds the address, steps and latest frame for the web
  client. What the person types is never recorded there.

## Consequences
- It needs Vercel Sandbox, or Docker locally. Elsewhere the tool says it can't start.
- Element rules are based on words and form structure, so an unusual page can be stricter than needed.
- "Replay" shows the frames seen in the open tab. Frames aren't kept on the server.
