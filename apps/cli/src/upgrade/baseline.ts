// The project as the old version of better-ts-stack made it: the base of the
// three-way merge, so files that only changed between versions are not taken
// for the user's edits
import fs from "fs-extra";
import { spawnSync } from "node:child_process";
import path from "node:path";

import { CLI_VERSION_PATTERN } from "../add/project";
import { buildError, StackChoices } from "../types";
import { validateProjectName } from "../validators";

// -1, 0, or 1 as version a is lower than, equal to, or higher than b
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) =>
    version
      .split("-")[0]
      .split(".")
      .map((part) => Number(part) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let index = 0; index < 3; index++) {
    if ((x[index] ?? 0) !== (y[index] ?? 0)) {
      return (x[index] ?? 0) < (y[index] ?? 0) ? -1 : 1;
    }
  }
  return 0;
}

// The flags that make the stack with an older better-ts-stack. They are the
// same since 2.2.0; --monorepo and --ai came in 2.3.0, --payments in 2.4.0
export function recordToFlags(
  choices: StackChoices,
  version: string
): string[] {
  const since = (wanted: string, what: string) => {
    if (compareVersions(version, wanted) < 0) {
      throw buildError(
        `The project has ${what}, which better-ts-stack ${version} could not make, so the version it started from cannot be rebuilt`,
        "UPGRADE_ERROR"
      );
    }
  };
  const flags = [
    "--framework",
    choices.framework,
    "--database",
    choices.database,
    "--pm",
    choices.packageManager,
  ];
  if (choices.monorepo) {
    since("2.3.0", "a monorepo");
    flags.push("--monorepo", "--api", choices.apiFramework);
    if (choices.apiFramework !== "none") flags.push("--owner", choices.owner);
  }
  const toggles: [string, boolean][] = [
    ["auth", choices.useAuth],
    ["docker", choices.useDocker],
    ["rate-limit", choices.useRateLimit],
    ["ci", choices.useCi],
    ["agents", choices.useAgents],
    ["vscode", choices.useVscode],
  ];
  for (const [name, isOn] of toggles) {
    flags.push(isOn ? `--${name}` : `--no-${name}`);
  }
  if (choices.ai !== "none") {
    since("2.3.0", "AI chat");
    flags.push("--ai", choices.ai);
  }
  if (choices.payments !== "none") {
    since("2.4.0", "payments");
    flags.push("--payments", choices.payments);
  }
  return flags;
}

// The project name as a folder name the old CLI accepts
function folderName(projectName: string): string {
  const name = projectName.split("/").pop() ?? "";
  return validateProjectName(name) ? "app" : name;
}

// What npx runs: the release from npm, or, for tests, the packed release that
// BTS_UPGRADE_PACKAGE names (better-ts-stack-<version>.tgz), so the tests do
// not count as downloads
async function packageArgs(cliVersion: string): Promise<string[]> {
  const tarball = process.env.BTS_UPGRADE_PACKAGE;
  if (!tarball) return [`better-ts-stack@${cliVersion}`];
  // The path goes through a shell, quoted: nothing a shell would expand
  if (
    path.basename(tarball) !== `better-ts-stack-${cliVersion}.tgz` ||
    /["$`%!]/.test(tarball) ||
    !(await fs.pathExists(tarball))
  ) {
    throw buildError(
      `BTS_UPGRADE_PACKAGE: ${tarball} is not better-ts-stack-${cliVersion}.tgz`,
      "UPGRADE_ERROR"
    );
  }
  return [`--package="${path.resolve(tarball)}"`, "better-ts-stack"];
}

// Makes the old version's project in parentDir and returns its folder.
// BTS_UPGRADE_BASELINE names a ready folder instead, for tests and offline use
export async function makeBaseline(
  choices: StackChoices,
  cliVersion: string,
  projectName: string,
  parentDir: string
): Promise<string> {
  const ready = process.env.BTS_UPGRADE_BASELINE;
  if (ready) {
    if (!(await fs.pathExists(ready))) {
      throw buildError(
        `BTS_UPGRADE_BASELINE: ${ready} does not exist`,
        "UPGRADE_ERROR"
      );
    }
    return path.resolve(ready);
  }

  // The command runs through a shell: only a plain version may reach it
  if (!CLI_VERSION_PATTERN.test(cliVersion)) {
    throw buildError(
      `Not a better-ts-stack version: ${JSON.stringify(cliVersion)}`,
      "UPGRADE_ERROR"
    );
  }
  // Keep the old stack separate from "after" and avoid CLI subcommands
  // when the project is named "add" or "upgrade".
  const name = `before/${folderName(projectName)}`;
  const args = [
    "--yes",
    ...(await packageArgs(cliVersion)),
    name,
    ...recordToFlags(choices, cliVersion),
    "--yes",
    "--no-install",
    "--no-git",
  ];
  // npx is a .cmd file on Windows, which Node.js starts only through a
  // shell; every argument is a fixed word or a checked name
  const result = spawnSync(["npx", ...args].join(" "), {
    cwd: parentDir,
    encoding: "utf-8",
    shell: true,
  });
  const dir = path.join(parentDir, name);
  if (result.status !== 0 || !(await fs.pathExists(dir))) {
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
    throw buildError(
      `Could not make the project as better-ts-stack ${cliVersion} made it (npx better-ts-stack@${cliVersion}):\n${output.split("\n").slice(-15).join("\n")}`,
      "UPGRADE_ERROR"
    );
  }
  return dir;
}
