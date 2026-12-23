/**
 * For tests that run a command written for Clara's sandbox. That is always Linux, in a container on
 * your own computer, so Windows has no shell to run it with. The command itself never runs there.
 */
export const HAS_SANDBOX_SHELL = process.platform !== "win32";
