# 0012. The web client reads small product records and controls runs through eve hooks

Status: Accepted (2026-12-21)

## Context
The web client shows tasks, runs of several agents, changed code, a design canvas, a calendar and
per-app permissions. eve owns execution (ADR 0001), but its event stream belongs to one open session:
it can't list every task, survive a closed tab in a list, or say what a person allowed Clara to do.
People also want to pause, stop, hold and steer agents that are already running.

## Decision
- **Records, not a second execution state.** The agent writes small rows as work happens: task status
  (`chat`), delegated jobs (`agent_run`), a branch's diff (`repo_change`), canvas items
  (`design_item`) and calendar items (`schedule_item`). Every row has an owner and every query
  filters on it. eve still decides what runs. A lost row can only make a screen out of date.
- **Controls wake the waiting call.** `POST /eve/v1/runs/:sessionId/calls/:callId`
  (`agent/channels/runs.ts`, a route-only channel) checks that the caller owns the task, then resumes
  the hook the `delegate` workflow is listening on. A person can pause or stop the run, stop or write
  to one agent, and hold or release one that hasn't started. The workflow applies the change.
- **Big runs ask first.** A batch of four or more jobs waits for the person ("Start the run"), in the
  root approval policy.
- **Hat settings only tighten.** A person's own instructions for a hat are added to its brief. Tool
  call and time limits can be lowered, never raised.
- **Connection settings are enforced in tools.** GitHub access can be limited to chosen repositories.
  Every repository tool checks this before it runs. Pushes and pull requests always ask. Commenting
  on an issue is the one external action a person can allow without asking, and only at the
  autonomous level. It asks when the setting can't be read.
- **Scheduled work is an ordinary session.** `agent/schedules/due-work.ts` runs every minute, claims
  due items and starts each one as its owner, with their key, limits and approvals. The item's id is
  the idempotency key, so a retry can't start it twice.
- **Share links** show one file or one canvas, read-only, for 7 days. Only a SHA-256 hash of the
  random token is stored, and the owner can turn a link off. Canvas frames render in a sandboxed
  iframe without scripts.
- **Email** (sign-up codes, password resets) goes through Resend. In development without a key, the
  message is printed to the server log. In production sending fails with a clear error.

## Consequences
- A deployment needs Resend for email sign-up, and a plan that allows a schedule every minute.
- Hold and pause apply to jobs that haven't started. An agent already working finishes or is stopped.
- Apps outside Google and GitHub need a Vercel Connect connector. Until one is set, the web client
  says the app isn't available rather than pretending to connect.
