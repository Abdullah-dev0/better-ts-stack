// better-ts-stack add: adds modules to a project that already exists
import fs from "fs-extra";
import path from "node:path";
import { cwd } from "node:process";

import { AddArgs } from "../args";
import { getCliVersion } from "../builder/configGenerator";
import { installDependencies } from "../builder/dependencyInstaller";
import { getOwnerDir } from "../builder/monorepo";
import { getMonorepoApps } from "../builder/monorepoApps";
import { getMongoAuthSteps } from "../output/nextSteps";
import {
  askInstall,
  askReplace,
  collectAddRequest,
  confirmAdd,
  confirmNextToExisting,
} from "../prompts";
import {
  AddModule,
  addModuleOptions,
  buildError,
  getApplicationType,
  ProjectConfig,
  StackChoices,
} from "../types";
import {
  info,
  showAddPlan,
  showNextSteps,
  showSummary,
  success,
  warn,
} from "../ui";
import { compareVersions } from "../upgrade/baseline";
import { applyAddRequest } from "./choices";
import { AddPlan, applyAdd, planAdd } from "./planner";
import { readProject } from "./project";

export { applyAddRequest } from "./choices";
export { applyAdd, planAdd } from "./planner";
export { readProject } from "./project";

// Variables whose value the CLI generates, so there is nothing to fill in
const FILLED_IN_KEYS = ["BETTER_AUTH_SECRET"];

function toConfig(choices: StackChoices, projectName: string): ProjectConfig {
  return {
    projectName,
    applicationType: getApplicationType(choices.framework),
    ...choices,
  };
}

// What to do after the files are written
function generateAddNextSteps(
  config: ProjectConfig,
  added: AddModule[],
  plan: AddPlan,
  relativeDir: string,
  depsInstalled: boolean,
  isOurs: boolean
): string[] {
  const { packageManager: pm } = config;
  const steps: string[] = [];

  if (relativeDir) {
    steps.push(
      /\s/.test(relativeDir) ? `cd "${relativeDir}"` : `cd ${relativeDir}`
    );
  }
  if (plan.guideFile) {
    steps.push(
      `Follow ${plan.guideFile}: it says how to wire the modules into your own files. Delete it when you are done`
    );
  }
  if (plan.patchFile) {
    steps.push(
      `Review ${plan.patchFile}: it holds the changes to the files you edited. Apply it, then delete it (with --reject, a hunk that does not fit goes to a .rej file to merge by hand)`,
      `git apply ${plan.patchFile}`
    );
  }
  if (plan.hasNewDependencies && !depsInstalled) steps.push(`${pm} install`);

  for (const [file, keys] of Object.entries(plan.envKeys)) {
    const toFill = keys.filter((key) => !FILLED_IN_KEYS.includes(key));
    if (path.basename(file) === ".env" && toFill.length > 0) {
      steps.push(`Set the new keys in ${file}: ${toFill.join(", ")}`);
    }
  }

  // Better Auth and the payments plugins add tables
  const changesSchema =
    (added.includes("database") ||
      added.includes("auth") ||
      added.includes("payments")) &&
    config.database !== "none";
  // A project we did not create has its own scripts, so the tools run
  // directly
  if (changesSchema && !isOurs) {
    const exec = { npm: "npx", pnpm: "pnpm exec", bun: "bunx" }[pm];
    if (config.database === "prisma") {
      steps.push(`${exec} prisma generate`, `${exec} prisma migrate dev`);
    } else if (config.database === "drizzle") {
      steps.push(`${exec} drizzle-kit generate`, `${exec} drizzle-kit migrate`);
    }
    steps.push(...getMongoAuthSteps(config));
  } else if (changesSchema) {
    const ownerDir = config.monorepo ? getOwnerDir(config) : undefined;
    if (config.database === "prisma" && !config.monorepo) {
      steps.push(`${pm} run prisma:generate`, `${pm} run prisma:migrate`);
    } else if (config.database === "prisma" || config.database === "drizzle") {
      // Monorepos expose the scripts from packages/db at the root.
      steps.push(`${pm} run db:generate`, `${pm} run db:migrate`);
    }
    const ownerConfig = config.monorepo
      ? getMonorepoApps(config).find((app) => app.dir === ownerDir)?.config
      : config;
    if (ownerConfig) steps.push(...getMongoAuthSteps(ownerConfig));
  }

  if (added.includes("docker")) {
    steps.push(`To run the app in Docker: ${pm} run docker:up`);
  }
  steps.push(`${pm} run dev`);
  if (added.includes("auth") && config.applicationType === "fullstack") {
    steps.push("Visit /sign-up to create your first account");
  }
  if (
    added.includes("ai") &&
    (config.monorepo || config.applicationType === "fullstack")
  ) {
    steps.push("Visit /chat to talk to the model");
  }
  return steps;
}

export async function runAdd(
  args: AddArgs,
  isNonInteractive: boolean,
  isDryRun: boolean
): Promise<void> {
  const startDir = path.resolve(cwd(), args.cwd ?? ".");
  if (!(await fs.pathExists(startDir))) {
    throw buildError(`${startDir} does not exist`, "INVALID_PROJECT");
  }
  const project = await readProject(startDir);
  if (project.dir !== startDir) {
    info(
      `Adding to the monorepo at ${path.relative(cwd(), project.dir) || "."}`
    );
  }
  // Template changes between versions would end up in the patch
  const version = await getCliVersion();
  if (
    project.isOurs &&
    project.cliVersion &&
    compareVersions(project.cliVersion, version) < 0
  ) {
    warn(
      `better-ts-stack ${project.cliVersion} made this project. Run better-ts-stack upgrade first: otherwise the template changes since then are mixed into what add changes`
    );
  }

  if (!project.isOurs) {
    warn(
      `better-ts-stack did not create this project (its package.json has no betterTsStack record). Found ${project.choices.framework}, ${project.choices.database === "none" ? "no database" : project.choices.database}, and ${project.choices.packageManager}. New files are created; changes to your own files are described in a guide instead`
    );
  }

  const { otherDatabase } = project.scan;
  const request = await collectAddRequest(
    project.choices,
    args.request,
    isNonInteractive,
    otherDatabase
  );
  const { choices, added, present } = applyAddRequest(
    project.choices,
    request,
    otherDatabase
  );
  for (const module of present) info(`The project already has ${module}`);
  if (added.length === 0) {
    info("Nothing to add.");
    return;
  }

  // A module the project already has its own of goes next to it
  const isInteractive = !isNonInteractive && process.stdin.isTTY;
  for (const module of added) {
    const found = project.scan.existing[module];
    if (!found) continue;
    const label = addModuleOptions.find((o) => o.value === module)?.label;
    warn(
      `The project already has ${label}: ${found.join(", ")}. Ours goes next to it, so you may end up with two; remove yours when ours works`
    );
    if (isInteractive && !isDryRun && !(await confirmNextToExisting())) {
      info("Nothing was changed.");
      return;
    }
  }

  const config = toConfig(choices, project.projectName);
  showSummary(config, project.dir);

  const plan = await planAdd(
    project.dir,
    project.projectName,
    project.choices,
    choices,
    {
      overwrite: args.overwrite,
      layout: project.isOurs ? undefined : project.layout,
    }
  );
  showAddPlan(plan);

  if (isDryRun) {
    info("Dry run: no files were written.");
    return;
  }

  if (isInteractive && !(await confirmAdd())) {
    info("Nothing was changed.");
    return;
  }

  // --yes replaces every file that is there; without a terminal and without
  // --yes nobody said so, and they are kept
  const asked = plan.asks.map((ask) => ask.file);
  const replace = isInteractive
    ? await askReplace(asked)
    : isNonInteractive
      ? asked
      : [];

  const installDeps =
    plan.hasNewDependencies &&
    (await askInstall(
      args.installDeps,
      isNonInteractive,
      await fs.pathExists(path.join(project.dir, "node_modules"))
    ));

  await applyAdd(project.dir, plan, replace);
  success(`Added ${added.join(", ")}`);

  const depsInstalled =
    installDeps && installDependencies(config.packageManager, project.dir);

  showNextSteps(
    generateAddNextSteps(
      config,
      added,
      plan,
      path.relative(cwd(), project.dir),
      depsInstalled,
      project.isOurs
    ),
    false
  );
}
