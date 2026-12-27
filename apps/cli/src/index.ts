import fs from "fs-extra";
import path from "node:path";
import { cwd } from "node:process";

import { runAdd } from "./add";
import {
  ADD_HELP_TEXT,
  DOCTOR_HELP_TEXT,
  HELP_TEXT,
  parseCliArgs,
  UPGRADE_HELP_TEXT,
} from "./args";
import { build, planBuild } from "./builder";
import { runDoctor } from "./doctor";
import {
  collectProjectPath,
  collectStackChoices,
  confirmBuild,
  detectPackageManager,
  mustApiOwn,
} from "./prompts";
import {
  buildError,
  DEFAULT_CHOICES,
  getApplicationType,
  isBuildError,
  ProjectConfig,
} from "./types";
import {
  error,
  info,
  showBanner,
  showNextSteps,
  showPlan,
  showSummary,
  success,
} from "./ui";
import { runUpgrade } from "./upgrade";
import { validateDirectoryEmpty } from "./validators";

// Main entry point for the CLI tool
async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));

  if (args.doctor) {
    if (args.help) console.log(DOCTOR_HELP_TEXT);
    else await runDoctor(args.doctor);
    return;
  }

  if (args.help) {
    console.log(
      args.add ? ADD_HELP_TEXT : args.upgrade ? UPGRADE_HELP_TEXT : HELP_TEXT
    );
    return;
  }

  const { version } = (await fs.readJson(
    path.join(__dirname, "../package.json")
  )) as { version: string };

  if (args.version) {
    console.log(version);
    return;
  }

  showBanner(version, !args.yes);

  if (args.add) {
    await runAdd(args.add, args.yes, args.dryRun);
    return;
  }
  if (args.upgrade) {
    await runUpgrade(args.upgrade, args.yes, args.dryRun);
    return;
  }

  const projectPath = await collectProjectPath(args.projectPath, args.yes);
  const targetDir = path.resolve(cwd(), projectPath);

  // Fail before the remaining prompts when the directory cannot be used
  const directoryError = await validateDirectoryEmpty(targetDir);
  if (directoryError) throw buildError(directoryError, "DIRECTORY_NOT_EMPTY");

  const choices = await collectStackChoices(
    args.yes
      ? {
          ...DEFAULT_CHOICES,
          packageManager: detectPackageManager(),
          // A monorepo's --framework is its web app, which owns users and
          // data unless it would run auth without a database
          ...(args.choices.monorepo
            ? { framework: "nextjs" as const }
            : { apiFramework: undefined }),
          // Only a monorepo has an owner to pick; a lone Express or NestJS
          // app keeps auth in memory without a database
          owner: !args.choices.monorepo
            ? undefined
            : mustApiOwn(
                  args.choices.useAuth ?? false,
                  args.choices.database ?? "none"
                )
              ? "api"
              : "web",
          ...args.choices,
        }
      : args.choices
  );

  const config: ProjectConfig = {
    projectName: path.basename(targetDir),
    applicationType: getApplicationType(choices.framework),
    ...choices,
  };

  showSummary(config, targetDir);

  if (args.dryRun) {
    showPlan(await planBuild(config, targetDir));
    info("Dry run: no files were written.");
    return;
  }

  // Without a terminal nobody can answer, and every option came from a flag
  if (!args.yes && process.stdin.isTTY) await confirmBuild();

  const result = await build(config, targetDir);

  success("Project created");
  showNextSteps(result.nextSteps);
}

main().catch((err) => {
  // Errors raised by the CLI carry a code and a message meant for the user
  error(isBuildError(err) ? err.message : String(err));
  process.exitCode = 1;
});
