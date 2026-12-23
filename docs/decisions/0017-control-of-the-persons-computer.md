# 0017. Control of the person's computer is per app, per chat and enforced on the device

Status: Accepted (2026-12-23). Extends [0011](0011-local-bridge.md).

## Context
Manus and Claude Duet both work on the person's own computer. Manus mostly runs terminal commands in
chosen folders, and asks per command; for apps without a command line, both look at the screen and
click. ADR 0011 left out a shell and the screen. Both are far more powerful than a folder: a shell
reaches whatever the person's account can, and a screen shows whatever is on it.

## Decision
**A shell per folder.** `clara-bridge grant <name> <folder> --shell` allows `local_shell` there.
- Only single, plain commands that list things run by themselves (`shared/commands.ts`). Every other
  command shows itself to the person first, at every autonomy level.
- Commands that wipe or shut down a computer are refused twice: by the approval policy, and again by
  the bridge.

**Apps, one window at a time.** `local_screen` can look, open, click, type, press keys, drag and scroll.
The bridge decides, on the device (`apps/bridge/src/screen/control.ts`):
- The person allows each app with `clara-bridge screen allow <app>`. Terminals, password managers and
  system settings need `--anyway`.
- Control starts only after the person approves the goal, the apps and the minutes in the chat. It
  belongs to that chat and ends by itself.
- A picture holds only the window in front, and only if its app is allowed. The names and titles of
  other apps are never sent.
- Before every step the bridge checks that the same window is still in front and in place, and that
  nothing else is on top at that point.
- If the person moved the mouse, nothing happens and Clara has to look again.
- Steps that send, pay, delete or install need `final: true`, which always asks.
- A screenshot is removed from the operation queue once Clara has read it. It stays in the chat.

**No native modules.** Each system is driven with what it has: xdotool, xprop and ImageMagick on Linux
(X11), `screencapture` and JavaScript for Automation on a Mac, PowerShell on Windows.

## Consequences
- **An app is trusted as a whole.** Allowing a browser allows every site that is signed in there. On a
  web page Clara's own browser can read what a button is (ADR 0013); on a desktop nothing can, so
  whether a click commits something rests on what Clara says about it. That is why control is
  approved every time, and why the README says to allow only apps you'd hand over.
- **A shell isn't confined to its folder.** The CLI says so when it is granted.
- `tests/desktop` opens a text editor on a real desktop, types, copies, clicks, scrolls, drags and takes
  the mouse back. `.github/workflows/checks.yml` runs it on Windows Server, macOS and Linux (X11). Those
  are GitHub's machines: macOS already has its permissions there, and Store apps aren't covered.
- Wayland isn't supported, and Windows keeps apps that run as administrator out of reach.
- Each step takes a second or two, plus the model's time.
