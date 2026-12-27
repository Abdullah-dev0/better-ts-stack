// Reads what an existing project was generated with
import fs from "fs-extra";
import path from "node:path";
import { z } from "zod";

import { LEGACY_STACK_FILE, STACK_KEY } from "../builder/configGenerator";
import {
  addModuleOptions,
  buildError,
  Database,
  Framework,
  PackageManager,
  StackChoices,
} from "../types";
import { hasModule } from "./choices";
import { ProjectLayout, readLayout } from "./layout";
import { ProjectScan, scanProject } from "./scan";

export interface ExistingProject {
  // The folder whose package.json holds the stack record (the root of a
  // monorepo)
  dir: string;
  projectName: string;
  choices: StackChoices;
  // True when the stack record says how the project was generated; a
  // project without one is treated as one better-ts-stack did not create
  isOurs: boolean;
  // The version of better-ts-stack that generated the project, from its record
  cliVersion?: string;
  scan: ProjectScan;
  // Where a project better-ts-stack did not create keeps its files
  layout?: ProjectLayout;
}

// The stack record; ai and payments came in 2.3.0 and 2.4.0
const stackRecordSchema = z.object({
  framework: z.enum(["express", "nestjs", "nextjs", "tanstack"]),
  monorepo: z.boolean().default(false),
  api: z.enum(["express", "nestjs", "none"]).default("none"),
  owner: z.enum(["web", "api"]).default("web"),
  database: z.enum(["none", "prisma", "drizzle", "mongoose"]),
  packageManager: z.enum(["npm", "pnpm", "bun"]),
  auth: z.boolean(),
  ai: z.enum(["none", "vercel", "tanstack"]).default("none"),
  payments: z.enum(["none", "polar", "stripe"]).default("none"),
  docker: z.boolean(),
  rateLimit: z.boolean(),
  ci: z.boolean(),
  agents: z.boolean(),
  vscode: z.boolean(),
});

interface PackageJson {
  name?: string;
  engines?: { node?: string };
  packageManager?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export async function readPackageJson(
  dir: string
): Promise<PackageJson | undefined> {
  const file = path.join(dir, "package.json");
  if (!(await fs.pathExists(file))) return undefined;
  try {
    return (await fs.readJson(file)) as PackageJson;
  } catch (error) {
    throw buildError(error, "INVALID_PROJECT", `Cannot read ${file}`);
  }
}

// The closest stack record at or above dir, so the command also works from
// inside apps/web of a monorepo: the betterTsStack key of package.json, or
// better-ts-stack.json in projects from 2.2.0 to 2.5.x
async function findStackRecord(
  dir: string
): Promise<{ dir: string; record: unknown; where: string } | undefined> {
  let current = dir;
  for (;;) {
    const file = path.join(current, "package.json");
    if (await fs.pathExists(file)) {
      const packageJson = (await fs.readJson(file).catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (packageJson[STACK_KEY] !== undefined) {
        return {
          dir: current,
          record: packageJson[STACK_KEY],
          where: `${STACK_KEY} in ${file}`,
        };
      }
    }
    const legacy = path.join(current, LEGACY_STACK_FILE);
    if (await fs.pathExists(legacy)) {
      return { dir: current, record: await fs.readJson(legacy), where: legacy };
    }
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

// A released version such as 2.6.2. upgrade passes it to npx through a shell,
// so anything else in the record is refused
export const CLI_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function readCliVersion(record: unknown, where: string): string | undefined {
  const value = (record as { cliVersion?: unknown } | null)?.cliVersion;
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !CLI_VERSION_PATTERN.test(value)) {
    throw buildError(
      `cliVersion must be a version such as 2.6.2, not ${JSON.stringify(value)}`,
      "INVALID_PROJECT",
      `Cannot read ${where}`
    );
  }
  return value;
}

function readStackRecord(record: unknown, where: string): StackChoices {
  let stack;
  try {
    stack = stackRecordSchema.parse(record);
  } catch (error) {
    throw buildError(
      error instanceof z.ZodError ? z.prettifyError(error) : error,
      "INVALID_PROJECT",
      `Cannot read ${where}`
    );
  }
  return {
    framework: stack.framework,
    monorepo: stack.monorepo,
    apiFramework: stack.monorepo ? stack.api : "none",
    owner: stack.owner,
    database: stack.database,
    packageManager: stack.packageManager,
    useAuth: stack.auth,
    ai: stack.ai,
    payments: stack.payments,
    useDocker: stack.docker,
    useRateLimit: stack.rateLimit,
    useCi: stack.ci,
    useAgents: stack.agents,
    useVscode: stack.vscode,
    initGit: false,
    installDeps: false,
  };
}

// A project without a stack record: made by another tool, by hand, or
// by better-ts-stack before 2.2.0. Only its framework, database, and package
// manager are read; whatever it has of the modules is its own, not ours
async function detectStack(
  dir: string,
  packageJson: PackageJson
): Promise<StackChoices> {
  const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
  const has = (name: string) => name in deps;
  const exists = (file: string) => fs.pathExists(path.join(dir, file));

  // NestJS projects also depend on Express, so it is checked last
  const framework: Framework | undefined = has("@nestjs/core")
    ? "nestjs"
    : has("next")
      ? "nextjs"
      : has("@tanstack/react-start")
        ? "tanstack"
        : has("express")
          ? "express"
          : undefined;
  if (!framework) {
    throw buildError(
      `${dir} is not an Express, NestJS, Next.js, or TanStack Start project. In a monorepo, pass the app's folder with --cwd`,
      "INVALID_PROJECT"
    );
  }

  const database: Database =
    has("prisma") || has("@prisma/client")
      ? "prisma"
      : has("drizzle-orm")
        ? "drizzle"
        : has("mongoose")
          ? "mongoose"
          : "none";

  const packageManager: PackageManager =
    packageJson.packageManager?.startsWith("pnpm") ||
    (await exists("pnpm-lock.yaml"))
      ? "pnpm"
      : packageJson.packageManager?.startsWith("bun") ||
          (await exists("bun.lock")) ||
          (await exists("bun.lockb"))
        ? "bun"
        : "npm";

  return {
    framework,
    monorepo: false,
    apiFramework: "none",
    owner: "web",
    database,
    packageManager,
    useAuth: false,
    ai: "none",
    payments: "none",
    useDocker: false,
    useRateLimit: false,
    useCi: false,
    useAgents: false,
    useVscode: false,
    initGit: false,
    installDeps: false,
  };
}

const dependencyNames = (packageJson: PackageJson | undefined) =>
  Object.keys({
    ...packageJson?.dependencies,
    ...packageJson?.devDependencies,
  });

export async function readProject(startDir: string): Promise<ExistingProject> {
  const found = await findStackRecord(startDir);
  if (found) {
    const { dir } = found;
    const choices = readStackRecord(found.record, found.where);
    // A record further up belongs to another project, unless it is the
    // monorepo this folder is an app of
    if (dir === startDir || choices.monorepo) {
      const packageJson = await readPackageJson(dir);
      const dependencies: string[] = [];
      for (const folder of [".", "apps/web", "apps/api"]) {
        dependencies.push(
          ...dependencyNames(await readPackageJson(path.join(dir, folder)))
        );
      }
      const scan = await scanProject(dir, dependencies);
      // What the stack has came from us
      for (const module of addModuleOptions.map((option) => option.value)) {
        if (hasModule(choices, module)) delete scan.existing[module];
      }
      return {
        dir,
        projectName: packageJson?.name ?? path.basename(dir),
        choices,
        isOurs: true,
        cliVersion: readCliVersion(found.record, found.where),
        scan,
      };
    }
  }

  const packageJson = await readPackageJson(startDir);
  if (!packageJson) {
    throw buildError(
      `No project found in ${startDir}: it has no package.json. Run the command in your project's folder, or pass --cwd`,
      "INVALID_PROJECT"
    );
  }
  const choices = await detectStack(startDir, packageJson);
  return {
    dir: startDir,
    projectName: packageJson.name ?? path.basename(startDir),
    choices,
    isOurs: false,
    scan: await scanProject(startDir, dependencyNames(packageJson)),
    layout: await readLayout(startDir, choices.framework),
  };
}
