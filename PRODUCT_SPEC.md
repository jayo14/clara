# Clara — Product Specification

Status: baseline v1 (frozen 2026-12-21). Changes go through an ADR in `docs/decisions/`.

## 1. What Clara is

Clara is a general-purpose autonomous AI operator. A user gives Clara an objective; Clara works out the
steps, brings in the right specialists and capabilities, does the work, verifies it, and reports what
was actually delivered.

Clara is **one orchestrator** with **an elastic multi-agent workforce**, **an extensible capability
ecosystem**, **multiple execution environments**, and **real deliverables**.

It is not a coding agent with extra tools, and not a chatbot that explains how to do things. It covers
software engineering, research, product and UX, brand, sales and marketing, project management, data
analysis and document production.

Product promise: *Tell Clara what you want accomplished. Clara figures out how to accomplish it.*

| Attribute | Decision |
| --- | --- |
| Category | General-purpose autonomous AI agent |
| Inspiration | Claude Cowork (knowledge work, files, deliverables) + Manus (objective in, plan, execute, verify) |
| Runtime | Vercel eve, and nothing else for agent execution |
| Language | TypeScript |
| Deployment | Hybrid: cloud first, local bridge later |
| Autonomy | High, permission-controlled, user-configurable |
| Interface | Conversational chat and task workspace |

## 2. Principles (non-negotiable)

1. **Outcome over conversation.** Success means the objective was accomplished.
2. **Autonomy over micromanagement.** Make reasonable decisions; ask only when genuinely necessary or when approval is required.
3. **Capability over hardcoding.** New abilities are installable and discoverable.
4. **One coherent agent.** The user talks to Clara. Specialists work under Clara's coordination.
5. **Transparency.** Users can inspect what Clara did and why.
6. **Verification over assumption.** An attempted action is not a completed one.
7. **Safety without needless friction.** Reversible routine work runs autonomously; consequential actions need authorization.
8. **Persistence.** Long-running work survives interruptions.
9. **Context over repetition.** Use relevant user, project and task context.
10. **Modularity over premature complexity.** One cohesive app, not a set of microservices.

## 3. Users and core jobs

| Job | Example objective |
| --- | --- |
| Research and intelligence | "Research the top five competitors and prepare a market intelligence report." |
| Software engineering | "Review my project, identify outstanding issues and fix the critical ones." |
| Sales and growth | "Find potential clients, research their businesses and prepare outreach." |
| Documents and data | "Organize these documents and extract the important information." |
| Productivity | "Plan my week around my calendar and outstanding tasks." |
| Cross-domain | "Research this business idea, validate the market and prepare an investor presentation." |

## 4. The agent model

### 4.1 Clara, the root orchestrator (always present)

Owns the user's objective end to end, even when every piece is delegated. Responsibilities: understand
the objective, decide whether delegation helps, select specialists, spawn agents, assign tasks and
dependencies, manage parallel work, resolve conflicting results, track progress and budgets, validate the
combined output, deliver the result.

### 4.2 Prebuilt specialists

Reusable, domain-specific agents with their own instructions, tools and evaluation criteria. Each is an
eve declared subagent with only the tools it needs.

| Specialist | Scope | Phase |
| --- | --- | --- |
| **Developer** | Architecture, implementation, debugging, tests, refactoring, Git | MVP |
| **Researcher** | Web research, competitor intelligence, evidence collection, cited reports | MVP |
| **Document & Data** | Reports, spreadsheets, presentations, data analysis | MVP |
| Product & UX | Requirements, user journeys, wireframes, UX audits | Later |
| Brand | Positioning, identity systems, guidelines | Later |
| Growth | Lead research, outreach, campaigns, funnels | Later |
| Project Manager | Planning, decomposition, milestones, tracking | Later |

### 4.3 Dynamic agents

Temporary specialists Clara creates when a task needs expertise that does not justify a registered
specialist (an SEO auditor, a security reviewer, a financial modeller, a pitch-deck critic). They are
built from a controlled configuration, get only the context in their assignment, run under a bounded
policy, return a structured result, and are discarded. No permanent identity, memory or infrastructure.

### 4.4 Elastic delegation

Not every task deserves agents. Clara decides from complexity, domain diversity, parallelism, required
expertise, expected duration, budget and tool availability.

| Request | Strategy |
| --- | --- |
| Explain a Python function | Clara alone |
| Research five competitors | Researcher |
| Build a landing page | Product/UX + Developer |
| Launch a new brand | Researcher + Brand + Growth |
| Audit a large codebase | Developer + dynamic security reviewer |
| Prepare an investor pitch | Researcher + Document & Data |
| Plan a product launch | Product + Growth + Project Manager |

### 4.5 Delegation contracts

Every spawned agent receives an `AgentAssignment` and returns an `AgentResult` (defined in
`agent/lib/contracts.ts`). Clara controls hierarchy, concurrency, depth, budgets and termination.
Specialists cannot spawn agents.

## 5. Autonomy and permissions

| Tier | Examples | Default |
| --- | --- | --- |
| Read | Search, inspect, retrieve | Autonomous |
| Write | Create or edit files and drafts in the workspace | Autonomous within scope |
| Execute | Run sandboxed code, install dependencies | Autonomous within limits / policy |
| External | Send messages, publish, push to shared branches, spend money, delete important data | Approval required |

Users can tighten policies. Non-negotiable restrictions are enforced in code, not in prompts.

## 6. Task lifecycle

Received → Understanding → Planning → Capability discovery → Executing ⇄ Observing → Verification →
Completed. Side states: WaitingForInput, WaitingForApproval, Cancelled, Failed. Task, execution, tool,
approval and artifact state are tracked separately and never conflated.

A plan holds: objective, expected outcome, tasks and dependencies, required capabilities, strategy,
permission needs, verification criteria and deliverables. Plans adapt: when a tool fails, Clara tries an
alternative rather than repeating the same call.

## 7. Codebase work

**Cloud workspace (MVP):** connect GitHub, clone into an isolated sandbox, understand the structure,
edit, run tests/linters/builds, debug, review diffs, branch, commit, push, open PRs, watch CI. Clara
never modifies a default branch directly. A finished task reports branch, commits, changed files, test
results, PR URL and known limitations.

**Local workspace (later):** through the local bridge, inside user-authorized boundaries. Respect the
user's Git workflow, preserve uncommitted changes, never overwrite unrelated work.

Both environments expose the same logical developer capabilities through different execution adapters.

## 8. Artifacts

Artifacts are a core capability. Every deliverable is a real, persisted file or a verified external
resource. Pipeline: understand deliverable → select specialist and production tool → generate →
produce the file → inspect → fix defects → save to workspace → present preview and download.

| Category | Formats | Phase |
| --- | --- | --- |
| Documents | DOCX, PDF, Markdown | MVP |
| Spreadsheets | XLSX, CSV | MVP |
| Presentations | PPTX, PDF | MVP |
| Data visualizations | PNG, SVG, HTML | Later |
| Design | SVG, PNG, design-tool resources (Canva, Figma) | Later |
| Software | Source files, branches, PRs | MVP |

A request for a pitch deck produces a real PPTX, never a Markdown outline pretending to be one.

## 9. Capabilities

| Concept | Purpose | eve mechanism |
| --- | --- | --- |
| Tools | Executable operations | `agent/tools/` |
| Skills | On-demand procedures | `agent/skills/` |
| Connectors | External services | `agent/connections/` (MCP, OAuth) |
| Subagents | Specialised reasoning | `agent/subagents/` |
| Extensions | Distributable bundles | eve extensions |

Connector priority: GitHub first, then Gmail, Drive, Calendar, Notion, Slack; then Linear, Canva,
Microsoft 365, HubSpot.

## 10. Memory

Four scopes: conversation (session), task (objective), project (related sessions), personal (long
term). Memory is structured, has provenance, distinguishes facts from assumptions, respects user
requests, and never leaks across users. Transcripts are not long-term memory.

## 11. Interface

Home (start objectives), Chats, Tasks (active/queued/done), Workspace (files and artifacts),
Capabilities, Connections, Schedules, Settings. A task workspace shows objective and status, stage,
plan, steps, active specialists, tool operations, approvals, evidence, artifacts and verification. Users
can leave and come back without losing progress.

## 12. MVP

| Capability | MVP |
| --- | --- |
| Root Clara agent, conversation, persistent sessions | Full |
| Planning and multi-step execution | Yes |
| Agent spawning | Dynamic, bounded |
| Prebuilt specialists | 3 |
| Skills | 5–8 |
| Web research | Yes |
| Cloud codebase workspace + Git (branch, commit, PR) | Yes |
| Artifacts | DOCX, PDF, XLSX, PPTX |
| Basic persistent memory | Yes |
| Approvals | Yes |
| Connectors | GitHub first |
| Local bridge, third-party extensions, design integrations | Later |

### MVP acceptance scenarios

1. Research a topic, find reliable sources and produce a cited report.
2. Analyze a collection of files and generate a structured document.
3. Execute a multi-step task using several tools.
4. Delegate a complex task to specialists and synthesize their work.
5. Recover from a simulated tool failure without losing task state.
6. Pause for approval before a sensitive external action.
7. Resume a task after interruption.
8. Keep conversation continuity across turns.
9. Remember an explicitly useful preference and apply it in a later session.
10. Prevent one user from reaching another user's sessions, memories, files or credentials.

## 13. First coding milestone

A working Clara that can converse, understand an objective, spawn a specialist when appropriate, execute
a small task, and return a verified result. Codebase operations and artifact production follow.

## 14. Definition of success

A user can say: "Research this business opportunity, identify competitors, analyze the economics,
build a financial model, prepare an investor presentation and organize everything in my workspace", and
Clara works out the workflow, gathers the information, uses the right capabilities, produces the
deliverables, verifies them and reports the outcome.
