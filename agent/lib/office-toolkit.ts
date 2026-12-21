/*
 * Office generators baked into the document-analyst's sandbox template, so a report or deck
 * doesn't start with a package install. Pinned versions; the skill tells the agent where they are.
 */

export const OFFICE_TOOLKIT_DIR = ".clara/office-toolkit";

export const OFFICE_TOOLKIT_PACKAGES = {
  docx: "9.18.0",
  exceljs: "4.4.0",
  pptxgenjs: "4.0.1",
  pdfkit: "0.21.0",
} as const;

export function officeToolkitInstallCommand(): string {
  const specs = Object.entries(OFFICE_TOOLKIT_PACKAGES)
    .map(([name, version]) => `${name}@${version}`)
    .join(" ");
  return [
    // just-bash has no npm: skip, and the agent installs on demand where it can.
    "command -v npm >/dev/null 2>&1 || exit 0",
    `mkdir -p ${OFFICE_TOOLKIT_DIR}`,
    `cd ${OFFICE_TOOLKIT_DIR}`,
    "[ -f package.json ] || npm init -y >/dev/null",
    `npm install --no-audit --no-fund --ignore-scripts ${specs}`,
  ].join(" && ");
}

interface PrepareSandbox {
  run(options: { command: string }): PromiseLike<{ exitCode: number; stderr: string }>;
}

/** `prepare` hook: best effort, a failed install never blocks the build. */
export async function prepareOfficeToolkit(sandbox: PrepareSandbox): Promise<void> {
  const result = await sandbox.run({ command: officeToolkitInstallCommand() });
  if (result.exitCode !== 0) {
    console.warn(`[clara] office toolkit install failed; agents will install on demand: ${result.stderr.slice(-500)}`);
  }
}
