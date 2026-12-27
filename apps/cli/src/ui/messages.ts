// Everything the CLI prints outside of prompts
import path from "node:path";
import { cwd } from "node:process";

import type { AddPlan } from "../add/planner";
import type { Check } from "../doctor";
import { BuildPlan, DEFAULT_PORT, ProjectConfig } from "../types";
import { amber, bold, dim, lavender, lime, pink, red } from "./theme";

// "better-ts-stack" in the figlet Big font
const WORDMARK = [
  "  _          _   _                   _                  _             _",
  " | |        | | | |                 | |                | |           | |",
  " | |__   ___| |_| |_ ___ _ __ ______| |_ ___ ______ ___| |_ __ _  ___| | __",
  " | '_ \\ / _ \\ __| __/ _ \\ '__|______| __/ __|______/ __| __/ _` |/ __| |/ /",
  " | |_) |  __/ |_| ||  __/ |         | |_\\__ \\      \\__ \\ || (_| | (__|   <",
  " |_.__/ \\___|\\__|\\__\\___|_|          \\__|___/      |___/\\__\\__,_|\\___|_|\\_\\",
];

function write(line = "") {
  process.stdout.write(`${line}\n`);
}

export const success = (message: string) => write(`${lime("✓")} ${message}`);
export const info = (message: string) => write(dim(`· ${message}`));
export const warn = (message: string) => write(`${amber("!")} ${message}`);
// Errors go to stderr, so scripts that read the output still see them
export const error = (message: string) =>
  process.stderr.write(`${red("×")} ${message}\n`);

const WORDMARK_WIDTH = Math.max(...WORDMARK.map((line) => line.length));

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning.";
  if (hour < 18) return "Good afternoon.";
  return "Good evening.";
}

// Opens the session with the wordmark, tagline, and key hints. An interactive
// session starts on a cleared screen; console.clear() does nothing when piped
export function showBanner(version: string, isInteractive: boolean) {
  if (isInteractive) console.clear();

  write();
  if ((process.stdout.columns ?? 80) > WORDMARK_WIDTH) {
    for (const line of WORDMARK) write(lime(line));
  } else {
    write(lime(bold("better-ts-stack")));
  }
  write();
  write(lavender(bold("TypeScript projects, ready to run.")));
  if (isInteractive) {
    write(dim(greeting()));
    write(lime(bold("Answer a few questions to get started.")));
    write(
      dim(`v${version} · ↑↓ to move · enter to confirm · ctrl+c to cancel`)
    );
  } else {
    write(dim(`v${version}`));
  }
  write();
}

// Displays a summary of what will be built
export function showSummary(config: ProjectConfig, targetDir: string) {
  const stack = [
    config.monorepo && "monorepo",
    config.framework,
    config.monorepo &&
      config.apiFramework !== "none" &&
      `${config.apiFramework} (${config.owner} owns users and data)`,
    config.database !== "none" && config.database,
    config.useAuth && "auth",
    config.ai !== "none" && `ai (${config.ai})`,
    config.payments !== "none" && `payments (${config.payments})`,
    config.useRateLimit && "rate limit",
    config.useDocker && "docker",
    config.useCi && "ci",
    config.useAgents && "agents",
    config.useVscode && "vscode",
  ];
  const setup = [
    config.packageManager,
    config.initGit && "git",
    config.installDeps && "install dependencies",
  ];

  write(`  ${amber(bold(config.projectName))}`);
  write(`  ${pink("Stack")}  ${stack.filter(Boolean).join(" · ")}`);
  write(`  ${pink("Setup")}  ${setup.filter(Boolean).join(" · ")}`);
  write(`  ${pink("Path ")}  ${path.relative(cwd(), targetDir) || "."}`);
  write();
}

export function showDoctorReport(
  projectName: string,
  isOurs: boolean,
  stack: string,
  checks: Check[]
) {
  const source = isOurs ? "Better TS Stack" : "Existing project";
  write(`  ${amber(bold(projectName))} ${dim(`· ${source}`)}`);
  write(`  ${pink("Stack")}  ${stack}`);
  write();

  const print = { pass: success, warn, fail: error };
  const counts = { pass: 0, warn: 0, fail: 0 };
  for (const { status, message } of checks) {
    print[status](message);
    counts[status]++;
  }

  const warnings = counts.warn === 1 ? "1 warning" : `${counts.warn} warnings`;
  write();
  write(`  ${bold(`${counts.pass} passed · ${warnings} · ${counts.fail} failed`)}`);
}

// Prints a titled list, or nothing when the list is empty
function showSection(title: string, lines: string[]) {
  if (lines.length === 0) return;

  write(`  ${amber(bold(title))} ${dim(`(${lines.length})`)}`);
  for (const line of lines) write(`  ${line}`);
  write();
}

// Formats name/value pairs as two aligned columns
function toColumns(entries: Record<string, string>): string[] {
  const width = Math.max(0, ...Object.keys(entries).map((key) => key.length));
  return Object.entries(entries).map(
    ([key, value]) => `${key.padEnd(width)}  ${dim(value)}`
  );
}

// Shows everything a build would produce, for --dry-run
export function showPlan(plan: BuildPlan) {
  showSection("Files", plan.files);
  showSection("Dependencies", toColumns(plan.dependencies));
  showSection("Dev dependencies", toColumns(plan.devDependencies));
  showSection("Overrides", toColumns(plan.overrides));
  showSection("Scripts", toColumns(plan.scripts));
  showSection(
    "Environment variables",
    Object.entries(plan.envVars).map(([key, value]) => `${key}=${dim(value)}`)
  );
  showSection("Commands", plan.commands.map(lime));
}

// Shows how the add command changes the project's files
export function showAddPlan(plan: AddPlan, askBeforeReplacing = true) {
  showSection("Create", plan.created.map(lime));
  showSection("Update (unchanged by you)", plan.updated);
  showSection(
    "Add entries to",
    plan.merged.map((file) => {
      const keys = plan.envKeys[file];
      return keys ? `${file}  ${dim(keys.join(", "))}` : file;
    })
  );
  showSection(
    `Edited by you: changes go to ${plan.patchFile ?? "a patch"}`,
    plan.patched.map(amber)
  );
  showSection("Add to the end of", plan.appended);
  showSection(
    `Your own files: how to wire the modules in goes to ${plan.guideFile ?? "a guide"}`,
    plan.guided.map(amber)
  );
  showSection(
    askBeforeReplacing
      ? "Already there: asks before replacing"
      : "Already there: keeping your files",
    plan.asks.map((ask) => amber(ask.file))
  );
  showSection("Merged with your edits", plan.mergedEdits.map(lime));
  showSection(
    "Move, with your edits",
    plan.moved.map(({ from, to }) => `${from} ${dim("→")} ${to}`)
  );
  showSection(
    "Conflicts: you and we changed the same lines (marked in the file)",
    plan.conflicted.map(red)
  );
  showSection("Replace with ours (--overwrite)", plan.replaced.map(red));
  showSection(
    "Delete",
    plan.removed
      .filter((file) => !plan.moved.some((move) => move.from === file))
      .map((file) =>
        file === "better-ts-stack.json"
          ? `${file}  ${dim("its record moves into package.json (betterTsStack)")}`
          : `${file}  ${dim("no longer in the templates")}`
      )
  );
  showSection("New major versions: check their release notes", plan.majorBumps);
  showSection(
    "Leave alone",
    plan.skipped.map(({ file, reason }) => `${file}  ${dim(reason)}`)
  );
  showSection(
    "Kept your value (the new stack changes it too)",
    plan.conflicts.map(amber)
  );
}

// The code fixes upgrade ran on the user's files, and those that failed
export function showFixes(
  applied: { version: string; name: string; files: string[] }[],
  failed: { version: string; name: string; error: string }[]
) {
  showSection(
    "Code fixes in your files",
    applied.flatMap(({ version, name, files }) =>
      files.length === 0
        ? [`${version} ${name}  ${dim("nothing to change")}`]
        : files.map((file) => `${file}  ${dim(`${version} ${name}`)}`)
    )
  );
  showSection(
    "Code fixes that failed: nothing was changed, see the guide",
    failed.map(
      ({ version, name, error }) =>
        `${red(`${version} ${name}`)}  ${dim(error)}`
    )
  );
}

// Shows the numbered next steps, with the commands to run highlighted
export function showNextSteps(steps: string[], showUrl = true) {
  write();
  write(`  ${amber(bold("Next steps"))}`);
  steps.forEach((step, index) => {
    const isCommand = /^(cd|npm|pnpm|bun|docker|git) /.test(step);
    write(`  ${dim(`${index + 1}.`)} ${isCommand ? lime(step) : step}`);
  });
  write();
  if (!showUrl) return;
  write(`  ${dim(`Your app will run at http://localhost:${DEFAULT_PORT}`)}`);
  write();
}
