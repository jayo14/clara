# 0015. Proactive work is scheduled chats, an inbox and optional phone notifications

Status: Accepted (2026-12-23)

## Context
Claude Duet is useful because it works before it is asked: a brief in the morning, a look at the
connected apps every few hours, and a message only when something needs the person. Clara could start
scheduled work once, but not repeat it, and nobody knew it had finished unless they opened the chat.

## Decision
- **Everything is a `schedule_item`.** Work can repeat (daily, weekdays, weekly, monthly, every few hours in a
  window). When one occurrence starts, the next is stored. The eve schedule that already ran due work
  is the only clock; there is no second worker.
- **Routines are templates over that**: morning brief, check-in and evening review. All are off until
  the person turns them on in Settings → Routines, and each takes their own notes on what matters.
- **The same rules apply.** Work Clara starts by herself runs through the same approvals. It may read
  and draft, and waits for the person before it sends, books or deletes.
- **An inbox instead of noise.** `notification` holds news, questions and finished work. Clara calls
  `notify` when something matters. A check-in with nothing to say ends silently, and its chat is
  marked quiet so it doesn't fill the list.
- **Phone notifications through ntfy**, which is free and can be self-hosted. The person picks a
  private topic. Only a title and one short line are sent, because a topic is protected by nothing but
  its name.

## Consequences
- Clara must be running for scheduled work to start. On a laptop that sleeps, a missed occurrence runs
  once when it wakes.
- `eve dev` doesn't run schedules; `npm run clara` does.
