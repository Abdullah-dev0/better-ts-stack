// better-ts-stack upgrade: brings a project made with an older version up to
// the current templates. The project is generated twice, as the old version
// made it and as this one makes it, and the difference is merged into the
// user's files, as add does for modules
import fs from "fs-extra";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { cwd } from "node:process";

import { applyAdd, listFiles, planChanges, toConfig } from "../add/planner";
import { readProject } from "../add/project";
import { UpgradeArgs } from "../args";
import { build } from "../builder";
import { getCliVersion } from "../builder/configGenerator";
import { getDbPackageMoves } from "../builder/dbPackage";
import { installDependencies } from "../builder/dependencyInstaller";
import { askReplace, confirmAdd } from "../prompts";
import { buildError } from "../types";
import {
  error,
  info,
  showAddPlan,
  showFixes,
  showNextSteps,
  success,
} from "../ui";
import { compareVersions, makeBaseline } from "./baseline";
import { findFixes, runFixes } from "./fixes";
import { writeUpgradeGuide } from "./guide";

export { compareVersions, recordToFlags } from "./baseline";

export const BRANCH_PREFIX = "better-ts-stack/upgrade-";

function git(dir: string, args: string[]) {
  return spawnSync("git", args, { cwd: dir, encoding: "utf-8" });
}

// Upgrade changes many files at once: they must be committed first, so the
// user can see and undo exactly what it did
function checkGitTree(dir: string): void {
  const inside = git(dir, ["rev-parse", "--is-inside-work-tree"]);
  if (inside.status !== 0 || inside.stdout.trim() !== "true") {
    throw buildError(
      "upgrade needs a git repository, so you can see and undo what it changes. Run git init and commit the project first",
      "UPGRADE_ERROR"
    );
  }
  const status = git(dir, ["status", "--porcelain", "--untracked-files=normal"]);
  if (status.status !== 0) {
    throw buildError(status.stderr, "UPGRADE_ERROR", "git status failed");
  }
  if (status.stdout.trim() !== "") {
    throw buildError(
      "The project has uncommitted changes. Commit or stash them first, so the upgrade's changes are the only ones (--dry-run works anyway)",
      "UPGRADE_ERROR"
    );
  }
}

// Runs a script of the project when it has one; true when it passes
function runScript(
  dir: string,
  packageManager: string,
  script: string
): boolean | undefined {
  const manifest = fs.readJsonSync(path.join(dir, "package.json")) as {
    scripts?: Record<string, string>;
  };
  if (!manifest.scripts?.[script]) return undefined;
  info(`Running ${packageManager} run ${script}`);
  // A fixed command, through the shell for npm.cmd and pnpm.cmd on Windows
  const result = spawnSync(`${packageManager} run ${script}`, {
    cwd: dir,
    stdio: "inherit",
    shell: true,
  });
  return result.status === 0;
}

export async function runUpgrade(
  args: UpgradeArgs,
  isNonInteractive: boolean,
  isDryRun: boolean
): Promise<void> {
  const startDir = path.resolve(cwd(), args.cwd ?? ".");
  if (!(await fs.pathExists(startDir))) {
    throw buildError(`${startDir} does not exist`, "INVALID_PROJECT");
  }
  const project = await readProject(startDir);
  if (!project.isOurs) {
    throw buildError(
      "better-ts-stack did not create this project (its package.json has no betterTsStack record), so there is no version to upgrade from. better-ts-stack add works in it",
      "UPGRADE_ERROR"
    );
  }
  const from = project.cliVersion;
  if (!from) {
    throw buildError(
      "The project's record has no cliVersion, so the version it was made with is unknown and it cannot be upgraded",
      "UPGRADE_ERROR"
    );
  }
  const to = await getCliVersion();
  const order = compareVersions(from, to);
  if (order === 0) {
    success(`Up to date: the project is on better-ts-stack ${to}`);
    return;
  }
  if (order > 0) {
    throw buildError(
      `better-ts-stack ${from} made this project, which is newer than this one (${to}). Run npx better-ts-stack@${from} upgrade, or @latest`,
      "UPGRADE_ERROR"
    );
  }
  if (project.dir !== startDir) {
    info(
      `Upgrading the monorepo at ${path.relative(cwd(), project.dir) || "."}`
    );
  }
  if (!isDryRun) checkGitTree(project.dir);

  const branch = `${BRANCH_PREFIX}${to}`;
  if (args.useBranch && !isDryRun) {
    const exists = git(project.dir, [
      "rev-parse",
      "--verify",
      "--quiet",
      `refs/heads/${branch}`,
    ]);
    if (exists.status === 0) {
      throw buildError(
        `The branch ${branch} already exists. Delete it (git branch -D ${branch}) or pass --no-branch`,
        "UPGRADE_ERROR"
      );
    }
  }

  info(`Upgrading from better-ts-stack ${from} to ${to}`);
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "better-ts-stack-"));
  let plan;
  let ourFiles: Set<string>;
  try {
    info(`Making the project as ${from} made it, to compare`);
    const beforeDir = await makeBaseline(
      project.choices,
      from,
      path.basename(project.dir),
      tempDir
    );
    const afterDir = path.join(tempDir, "after");
    await build(toConfig(project.choices, project.projectName), afterDir);
    ourFiles = new Set(await listFiles(afterDir));
    plan = await planChanges(beforeDir, afterDir, project.dir, {
      mode: "upgrade",
      overwrite: args.overwrite,
      labels: [`better-ts-stack ${from}`, `better-ts-stack ${to}`],
      moves: getDbPackageMoves(toConfig(project.choices, project.projectName)),
    });
  } finally {
    await fs.remove(tempDir).catch(() => undefined);
  }

  showAddPlan(plan);
  const fixes = await findFixes(from, to);
  if (isDryRun) {
    // The fixes run on the files as they are, and write nothing
    const dry = await runFixes(project.dir, fixes, ourFiles, true);
    showFixes(dry.applied, dry.failed);
    info("Dry run: no files were written.");
    return;
  }

  const isInteractive = !isNonInteractive && process.stdin.isTTY;
  if (isInteractive && !(await confirmAdd())) {
    info("Nothing was changed.");
    return;
  }
  const asked = plan.asks.map((ask) => ask.file);
  const replace = isInteractive
    ? await askReplace(asked)
    : isNonInteractive
      ? asked
      : [];

  const original = git(project.dir, ["branch", "--show-current"]).stdout.trim();
  if (args.useBranch) {
    const switched = git(project.dir, ["switch", "-c", branch]);
    if (switched.status !== 0) {
      throw buildError(switched.stderr, "UPGRADE_ERROR", "git switch failed");
    }
  }

  const undo = args.useBranch
    ? `git stash --include-untracked, then git switch ${original || "-"} and git branch -D ${branch}`
    : "git stash --include-untracked";
  let fixResult: Awaited<ReturnType<typeof runFixes>>;
  try {
    await applyAdd(project.dir, plan, replace);
    // After the template changes and before the check: the user's own files
    fixResult = await runFixes(project.dir, fixes, ourFiles, false);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw buildError(
      `${reason}\nThe upgrade stopped partway and nothing was committed. Set its changes aside with: ${undo}`,
      "UPGRADE_ERROR"
    );
  }
  const { applied, failed } = fixResult;
  showFixes(applied, failed);
  const guideFile = await writeUpgradeGuide(
    project.dir,
    plan,
    from,
    to,
    failed
  );
  success(`Upgraded the files from ${from} to ${to}`);

  const shouldVerify = args.verify && plan.conflicted.length === 0;
  const pm = project.choices.packageManager;
  const depsInstalled =
    (args.installDeps ?? shouldVerify) && installDependencies(pm, project.dir);

  if (args.useBranch) {
    const staged = git(project.dir, ["add", "-A", "--", "."]);
    if (staged.status !== 0) {
      throw buildError(staged.stderr, "UPGRADE_ERROR", "git add failed");
    }
    const commit = git(project.dir, [
      "commit",
      "-m",
      `chore: upgrade better-ts-stack ${from} to ${to}`,
    ]);
    if (commit.status !== 0) {
      throw buildError(
        commit.stderr.trim() || commit.stdout.trim(),
        "UPGRADE_ERROR",
        `git commit failed. The upgrade is staged on ${branch}`
      );
    }
    success(`Committed on the branch ${branch}`);
  }

  const back = !args.useBranch
    ? "git stash --include-untracked (sets the upgrade's changes aside)"
    : original
      ? `git switch ${original}`
      : "git switch - (the branch you were on)";
  const steps: string[] = [];
  if (project.dir !== cwd()) {
    const relativeDir = path.relative(cwd(), project.dir) || ".";
    steps.push(
      /\s/.test(relativeDir) ? `cd "${relativeDir}"` : `cd ${relativeDir}`
    );
  }

  if (guideFile) {
    steps.push(
      `Ask your coding agent: finish the better-ts-stack upgrade (it follows ${guideFile}), or follow ${guideFile} yourself`
    );
  }
  if (!depsInstalled) steps.push(`${pm} install`);

  if (shouldVerify && depsInstalled) {
    const checks = ["type:check", "build"].map((script) => ({
      script,
      passed: runScript(project.dir, pm, script),
    }));
    const failed = checks.find((check) => check.passed === false);
    if (failed) {
      error(
        `Upgraded ${from} to ${to}, but ${pm} run ${failed.script} fails. Fix the errors above, or go back with: ${back}`
      );
      process.exitCode = 1;
    } else {
      success(`Upgraded ${from} to ${to}, build passes`);
    }
  } else if (!guideFile) {
    steps.push(`${pm} run type:check`, `${pm} run build`);
  }

  if (args.useBranch) steps.push(`To go back: ${back}`);
  showNextSteps(steps, false);
}
