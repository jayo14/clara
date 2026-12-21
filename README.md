# Clara

Clara is a general-purpose autonomous AI operator built on [eve](https://eve.dev). Give her an
objective; she plans the work, brings in specialist agents when they help, does the work, verifies it
and reports what was actually delivered.

**One orchestrator. An elastic multi-agent workforce. An extensible capability ecosystem. Multiple
execution environments. Real deliverables.**

| Read | For |
| --- | --- |
| [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | Vision, agent model, autonomy, MVP and acceptance scenarios |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How Clara maps onto eve, delegation, permissions, persistence |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Milestones, modules and exit criteria |
| [AGENTS.md](AGENTS.md) | eve authoring rules and Clara engineering conventions |
| [SECURITY.md](SECURITY.md) | Security boundaries and their status |
| [EVALUATIONS.md](EVALUATIONS.md) | Evals, unit tests and acceptance scenarios |
| [docs/decisions/](docs/decisions/) | Architecture decision records |

## What works today (milestones 1, 2, 5, 6 and 7)

- **Clara (root agent):** identity and operating instructions, planning and verification skills,
  built-in sandbox tools (bash, files, web search/fetch).
- **Bounded delegation:** the `delegate` workflow tool is the only way to spawn agents. It validates
  assignments, runs them in dependency waves (max 3 in parallel, 6 per call, 20 per session), applies
  time budgets, and returns one structured `AgentResult` per assignment. Failed dependencies block
  their dependents.
- **Specialists:** `developer`, `researcher`, `document-analyst`, plus `specialist`, a read-only dynamic
  agent whose role (SEO auditor, security reviewer, ...) is set per assignment. Specialists can't
  spawn agents and each has its own tools, skills and token/cost ceiling.
- **Permissions:** external shell actions (`git push`, `gh pr create`, `npm publish`, POSTs, deploys,
  ssh) pause for approval; destructive commands are denied. Enforced in code for Clara and every
  specialist.

- **Web client:** a Next.js app (`apps/web`) with sign-up and sign-in (email and password, GitHub
  optional), tasks with a live view of each agent, approvals in the chat, and work views for code,
  design, slides, documents, sheets and PDFs.
  You can pause, stop or steer a run of several agents while it works.
- **Clara's computer:** she can use websites in a sandboxed browser while you watch, and you can take
  over at any time. She never types passwords or payment details, and asks before anything final.
- **Schedules:** a calendar for events, to dos and work Clara starts by herself at the time you set.
- **Bring your own key:** Settings → API keys takes a Vercel AI Gateway, Anthropic or OpenAI key,
  verifies it, encrypts it (AES-256-GCM) and runs Clara and every specialist on it. Keys never reach
  the model, the browser or logs.
- **Codebase workspace:** connect GitHub in Connections and ask Clara to change a repository. She (or the
  developer specialist) clones it into the sandbox on a feature branch, makes and tests the change,
  commits as you, and, after your approval, pushes and opens a pull request, then reads CI. Default
  and release branches are never pushed to, and force-pushes never happen.
- **Artifacts:** ask for a report, spreadsheet, deck or PDF and the document-analyst builds a real
  DOCX, XLSX, PPTX or PDF (or CSV/Markdown) in its sandbox and delivers it with `publish_artifact`.
  Clara opens every file in trusted code before storing it (a Markdown outline named `.pptx` is
  refused), returns what it found so the agent can fix problems, and keeps numbered versions. Files
  show up as cards in the chat and in **Workspace**, with previews (document outline, sheet grids,
  slide cards, the PDF itself) and owner-only downloads. Storage is private Vercel Blob.
- **Connectors and skills:** connect Gmail, Google Drive and Google Calendar in
  Connections (Google's official Workspace MCP servers, on your own Google account), and Notion and
  Slack through Vercel Connect. Clara checks what you've connected with `capabilities`, finds each
  service's tools on demand, and loads procedures such as inbox triage, meeting prep and workspace
  research as skills. Reading and drafting run on their own; sending, posting, booking, editing,
  sharing and deleting wait for your approval.
- **Memory, projects and autonomy:** Clara remembers your lasting preferences and facts between
  chats (and marks her own guesses as assumptions), never stores secrets, and shows everything in
  Settings → Memory, where you can edit or forget it. Projects group related chats and give each one
  the project's instructions and memory. Settings → Autonomy lets you make her ask before commands
  or before every change; external actions always wait for you.
- **Your own computer:** pair a computer in Settings → Devices and run the `clara-bridge` CLI on it
  (`npm run build:bridge` builds it). Share folders with `clara-bridge grant`, allow commands with
  `clara-bridge allow`, and Clara can read, edit, run your tests and commit on a branch there.
  Your computer enforces those grants itself; pushes wait for your approval.
- **Recovery:** every failed specialist result says what kind of failure it was and whether a retry can
  help; each assignment may run at most twice per session.

Verified locally with eve 1.21 using scripted mock models: a 4-assignment batch ran two waves, passed
the researcher's result to the document-analyst, normalised a specialist that returned invalid output
into a `failed` result, and blocked the developer task that depended on it; `git push` paused with an
approval prompt while `echo` ran directly.

## Getting started

Requires Node.js 24+ and Postgres (for example Neon from the Vercel Marketplace).

```bash
npm install
cp .env.example .env.local   # fill in DATABASE_URL, BETTER_AUTH_SECRET, CLARA_KEY_ENCRYPTION_KEY (and BLOB_READ_WRITE_TOKEN on Vercel)
npm run db:migrate
npm run dev:all              # web app and agent together (Vercel CLI); or dev:web + dev:eve
```

Open the app, create an account, add a key under API keys, and give Clara an objective. `npm run dev`
alone opens the eve terminal REPL, which runs on the project's AI Gateway credential (`eve link`).

Checks:

```bash
npm run typecheck
npm test            # unit tests (policy, permissions, crypto, keys, auth, plan, failures)
npm run build       # eve build
npm run build:web   # Next.js build
npm run eval        # agent evals (needs model credentials)
```

Deploy with `eve deploy`, after setting the variables from `.env.example` in the Vercel project and
running `npm run db:migrate` against the production database.

## Layout

```
agent/
  agent.ts               root config: model, limits, approval policy
  instructions/          Clara's operating instructions
  lib/                   contracts, policy, permissions, ledger, failures, plan, models, web auth
  tools/delegate.ts      the only way to spawn agents
  tools/plan_update.ts   the plan the web client shows
  tools/repo_*.ts        clone, push, pull request, CI checks on GitHub
  sandbox.ts             sandbox with an egress allow-list
  hooks/                 delegation ledger
  skills/                objective-planning, deliverable-verification
  subagents/             developer, researcher, document-analyst, specialist
apps/web/                Next.js web client
shared/                  auth, crypto, database, key store, providers, model profiles
drizzle/                 SQL migrations
evals/                   eve evals
tests/                   vitest unit tests
docs/decisions/          ADRs
```
