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

## What works today

- **Clara (root agent):** identity and operating instructions, planning and verification skills,
  built-in sandbox tools (bash, files, web search/fetch).
- **Bounded delegation:** the `delegate` workflow tool spawns agents for different jobs. It validates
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
- **Bring your own key:** Settings → API keys takes a Gemini, OpenRouter, Vercel AI Gateway, Anthropic or OpenAI key,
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
- **Your screen and shell:** with your approval each time, Clara can use the apps you allow on your
  computer, and run commands in folders shared with `--shell`
  ([ADR 0017](docs/decisions/0017-control-of-the-persons-computer.md)). Linux needs an X11 session with
  xdotool, xprop and ImageMagick. The Mac and Windows drivers are new and not yet tried on real machines.
- **Wide runs:** the same job over 2 to 50 items, one agent each, in parallel, delivered as a table
  ([ADR 0014](docs/decisions/0014-wide-runs.md)).
- **Work she starts:** a morning brief, check-ins on your connected apps, an evening review and anything
  you ask her to repeat. News lands in the Inbox, and on your phone through ntfy if you like
  ([ADR 0015](docs/decisions/0015-proactive-work.md)).
- **Free to run:** Gemini's free tier, OpenRouter's free models or a model on your own machine, with web
  search that needs no paid key ([ADR 0016](docs/decisions/0016-free-and-local-models.md)).
- **Recovery:** every failed specialist result says what kind of failure it was and whether a retry can
  help; each assignment may run at most twice per session.

Verified locally with eve 1.21 using scripted mock models: a 4-assignment batch ran two waves, passed
the researcher's result to the document-analyst, normalised a specialist that returned invalid output
into a `failed` result, and blocked the developer task that depended on it; `git push` paused with an
approval prompt while `echo` ran directly.

## Getting started

Clara runs on your own machine, for one person, at no cost. She works on Windows, macOS and Linux.
You need [Node.js](https://nodejs.org) 24 or newer and Docker:

| System | Docker | Good to know |
| --- | --- | --- |
| Windows 10 or 11 | [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) | It sets up WSL 2 and may ask you to restart. If PowerShell refuses to run `npm`, use Command Prompt. |
| macOS | [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/) | |
| Linux | [Docker Engine](https://docs.docker.com/engine/install/) | Your account must be able to run `docker` without `sudo`. |

Open Docker first, then run these one at a time:

```bash
npm install
npm run setup     # secrets, database, web search; safe to run again
npm run clara     # builds, then serves http://localhost:3000
```

Create an account, then choose what Clara thinks with in Settings → API keys:

| Choice | Cost | Good to know |
| --- | --- | --- |
| Google Gemini | Free tier | The best free start. When one model is at its limit, Clara moves to the next. Google may use free prompts to improve its products. |
| OpenRouter | Free models only | 50 requests a day without credit, so use it as a backup beside Gemini. |
| A local model | Free | Set `CLARA_LOCAL_MODEL_URL` and `CLARA_LOCAL_MODEL` (Ollama, LM Studio, llama.cpp). Prompts stay on your machine. Pick a model that calls tools well, with a 32K context or more, and a GPU: without one, the first answer takes minutes. |
| AI Gateway, Anthropic, OpenAI | Paid | The strongest at long, many-step work. |

Then try: "Compare these 20 note apps on price, offline use and export" (one agent per app), turn on
the morning brief in Settings → Routines, or pair your computer:

```bash
npm run build:bridge
npm install -g ./apps/bridge
clara-bridge pair http://localhost:3000 <code>             # the code is in Settings → Devices
clara-bridge grant work ~/Documents/work --write --shell   # a folder, and commands you approve
clara-bridge screen allow Notes                            # an app she may see and use
clara-bridge start
```

On Windows a folder is written like `C:\Users\you\Documents\work`. `clara-bridge screen apps` lists the
open apps by name. For screen control:

- **Windows:** nothing to install. Clara can't use an app that runs as administrator.
- **macOS:** allow the app you run `clara-bridge` in (such as Terminal) under System Settings → Privacy &
  Security → Accessibility, and Screen Recording. Then restart it.
- **Linux:** an Xorg session with `xdotool`, `x11-utils` and `imagemagick`. Under Wayland, folders and
  commands work but screen control doesn't.

Allow only apps you would hand to someone sitting beside you: allowing your browser allows every site
you're signed in to there. Clara asks before she takes control, and moving your mouse stops her.

Gmail, Calendar, Drive and GitHub need an OAuth client of your own; `.env.example` says how. Set
`CLARA_OWNER_EMAILS` before you put Clara anywhere other people can reach.

To develop, `npm run clara -- --dev` reloads as you edit (schedules don't fire there). `npm run dev`
opens the eve terminal REPL on the project's AI Gateway credential.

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
  tools/delegate.ts      agents for different jobs
  tools/wide_run.ts      one agent per item of a list
  tools/local_*.ts       files, commands and apps on the person's computer
  tools/plan_update.ts   the plan the web client shows
  tools/repo_*.ts        clone, push, pull request, CI checks on GitHub
  sandbox.ts             sandbox with an egress allow-list
  hooks/                 delegation ledger
  skills/                objective-planning, deliverable-verification
  subagents/             developer, researcher, document-analyst, specialist
apps/web/                Next.js web client
apps/bridge/             clara-bridge, which runs on the person's computer
scripts/                 setup and clara commands
shared/                  auth, crypto, database, key store, providers, model profiles
drizzle/                 SQL migrations
evals/                   eve evals
tests/                   vitest unit tests
docs/decisions/          ADRs
```
