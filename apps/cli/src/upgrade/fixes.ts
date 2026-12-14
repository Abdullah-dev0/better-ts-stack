// Code fixes: small scripts shipped with a release that edit the user's own
// files when the release renames or removes something those files import
// from ours. They live in src/migrations/<version>/<name>.ts
import fs from "fs-extra";
import { execSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import type { Project } from "ts-morph";

import { info } from "../ui";
import { compareVersions } from "./baseline";
import { FailedFix } from "./guide";

export interface CodeFix {
  description: string;
  // Whether the project needs the fix; without it every project does. Checked
  // first, so a project no fix applies to never loads ts-morph
  appliesTo?: (projectDir: string) => boolean;
  run: (project: Project) => void | Promise<void>;
}

export interface FoundFix {
  version: string;
  name: string;
  fix: CodeFix;
}

export interface AppliedFix {
  version: string;
  name: string;
  description: string;
  files: string[];
}

// The version of ts-morph installed when a fix needs it
const TS_MORPH_VERSION = "28.0.0";

// Folders that hold no source of the user's
const IGNORED = [
  "node_modules",
  ".next",
  ".output",
  ".turbo",
  ".tanstack",
  "dist",
  "build",
  "coverage",
  "generated",
  ".git",
];

// The fixes of every version above from, up to to, in order.
// BTS_MIGRATIONS_DIR names another folder, for tests
export async function findFixes(from: string, to: string): Promise<FoundFix[]> {
  const dir =
    process.env.BTS_MIGRATIONS_DIR ?? path.join(__dirname, "../migrations");
  if (!(await fs.pathExists(dir))) return [];
  const versions = (await fs.readdir(dir))
    .filter((name) => /^\d+\.\d+\.\d+$/.test(name))
    .filter(
      (version) =>
        compareVersions(version, from) > 0 && compareVersions(version, to) <= 0
    )
    .sort(compareVersions);

  const fixes: FoundFix[] = [];
  for (const version of versions) {
    const files = (await fs.readdir(path.join(dir, version)))
      .filter((file) => /\.c?js$/.test(file))
      .sort();
    for (const file of files) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const loaded = require(path.join(dir, version, file)) as
        CodeFix | { default: CodeFix };
      const fix = "default" in loaded ? loaded.default : loaded;
      fixes.push({ version, name: file.replace(/\.c?js$/, ""), fix });
    }
  }
  return fixes;
}

// ts-morph carries TypeScript (about 14 MB), so it is installed into a cache
// folder the first time a fix needs it, not with the CLI
async function loadTsMorph(): Promise<typeof import("ts-morph")> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("ts-morph") as typeof import("ts-morph");
  } catch {
    // Not installed next to the CLI
  }
  const dir = path.join(
    os.homedir(),
    ".cache",
    "better-ts-stack",
    `ts-morph-${TS_MORPH_VERSION}`
  );
  const entry = path.join(dir, "node_modules", "ts-morph");
  if (!(await fs.pathExists(entry))) {
    info("Installing ts-morph for the code fixes (once)");
    await fs.ensureDir(dir);
    // A fixed command, through the shell for npm.cmd on Windows
    execSync(
      `npm install ts-morph@${TS_MORPH_VERSION} --prefix "${dir}" --no-audit --no-fund --loglevel=error`,
      { stdio: "inherit" }
    );
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require(entry) as typeof import("ts-morph");
}

function toRelative(projectDir: string, file: string): string {
  return path.relative(projectDir, file).split(path.sep).join("/");
}

// Runs each fix on the user's TypeScript files (not ours: ourFiles are the
// files the templates already updated). A fix that throws changes nothing.
// With isDryRun the files are listed and not written
export async function runFixes(
  projectDir: string,
  fixes: FoundFix[],
  ourFiles: Set<string>,
  isDryRun: boolean
): Promise<{ applied: AppliedFix[]; failed: FailedFix[] }> {
  const applied: AppliedFix[] = [];
  const failed: FailedFix[] = [];
  fixes = fixes.filter(({ fix }) => fix.appliesTo?.(projectDir) ?? true);
  if (fixes.length === 0) return { applied, failed };

  const { Project } = await loadTsMorph();
  for (const { version, name, fix } of fixes) {
    const tsconfig = path.join(projectDir, "tsconfig.json");
    const project = new Project({
      ...((await fs.pathExists(tsconfig)) && { tsConfigFilePath: tsconfig }),
      skipAddingFilesFromTsConfig: true,
      skipFileDependencyResolution: true,
    });
    project.addSourceFilesAtPaths([
      path.join(projectDir, "**/*.{ts,tsx,mts,cts}").split(path.sep).join("/"),
      ...IGNORED.map((folder) =>
        `!${path.join(projectDir, "**", folder, "**")}`
          .split(path.sep)
          .join("/")
      ),
    ]);
    for (const sourceFile of project.getSourceFiles()) {
      if (ourFiles.has(toRelative(projectDir, sourceFile.getFilePath()))) {
        project.removeSourceFile(sourceFile);
      }
    }

    try {
      await fix.run(project);
      const changed = project
        .getSourceFiles()
        .filter((sourceFile) => !sourceFile.isSaved());
      if (!isDryRun) await project.save();
      applied.push({
        version,
        name,
        description: fix.description,
        files: changed.map((sourceFile) =>
          toRelative(projectDir, sourceFile.getFilePath())
        ),
      });
    } catch (error) {
      failed.push({
        version,
        name,
        description: fix.description,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { applied, failed };
}
