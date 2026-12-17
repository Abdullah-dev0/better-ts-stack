// A Turborepo with apps/web and apps/api: each app is built like a single
// project, then the workspace files are written at the root
import fs from "fs-extra";
import { execSync } from "node:child_process";
import path from "node:path";

import { getModule } from "../modules/registry";
import { getEnvSteps, getMongoAuthSteps } from "../output/nextSteps";
import {
  buildError,
  MergedConfig,
  PackageManager,
  ProjectConfig,
  TemplateContext,
} from "../types";
import { loadBuildInputs } from "./buildPlanner";
import { generatePnpmWorkspace } from "./configGenerator";
import { DB_PACKAGE_DIR, DB_PACKAGE_NAME, getDbPackage } from "./dbPackage";
import {
  compileTemplate,
  copyModuleFiles,
  processTemplateFiles,
} from "./fileProcessor";
import {
  API_PORT,
  DOCKER_SCRIPTS,
  getMonorepoApps,
  MonorepoApp,
  runInApp,
  TURBO_VERSION,
  WEB_PORT,
} from "./monorepoApps";
import { buildTemplateContext, getCiBuildEnv } from "./templateContext";

export { runInApp };

// Used when the package manager cannot be asked for its version; Turborepo
// needs the packageManager field to find the workspace
const FALLBACK_VERSIONS: Record<PackageManager, string> = {
  npm: "11.6.2",
  pnpm: "11.0.0",
  bun: "1.3.0",
};

function getPackageManagerVersion(packageManager: PackageManager): string {
  try {
    // Through the shell because npm and pnpm are .cmd files on Windows
    return execSync(`${packageManager} --version`, {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
  } catch {
    return FALLBACK_VERSIONS[packageManager];
  }
}

// Workspace overrides only take effect in the root package.json (npm, bun)
// or pnpm-workspace.yaml (pnpm), so the apps' overrides are collected here,
// with the TypeScript version the web app uses
async function collectAppDependencies(
  apps: MonorepoApp[]
): Promise<{ overrides: MergedConfig["overrides"]; typescript: string }> {
  const overrides: MergedConfig["overrides"] = {};
  let typescript = "";
  for (const app of apps) {
    const { mergedConfig } = await loadBuildInputs(app.config);
    Object.assign(overrides, mergedConfig.overrides);
    typescript ||= mergedConfig.devDependencies.typescript ?? "";
  }
  return { overrides, typescript };
}

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// VS Code reads .vscode only in the folder it opens, which is the root. The
// apps' settings and recommendations are merged into one .vscode there; each
// app keeps its own for when it is opened alone
async function generateRootVscode(
  targetDir: string,
  config: ProjectConfig,
  apps: MonorepoApp[]
): Promise<void> {
  const settings: JsonObject = {};
  const recommendations = new Set<string>();
  for (const app of apps) {
    const dir = path.join(targetDir, app.dir, ".vscode");
    const appSettings = (await fs.readJson(
      path.join(dir, "settings.json")
    )) as JsonObject;
    for (const [key, value] of Object.entries(appSettings)) {
      const current = settings[key];
      settings[key] =
        isJsonObject(current) && isJsonObject(value)
          ? { ...current, ...value }
          : value;
    }
    const { recommendations: appRecommendations } = (await fs.readJson(
      path.join(dir, "extensions.json")
    )) as { recommendations: string[] };
    for (const id of appRecommendations) recommendations.add(id);
  }

  // ESLint finds each app's own config
  settings["eslint.workingDirectories"] = [{ mode: "auto" }];
  // Prettier formats only the apps that have a Prettier config (the api), not
  // the web app with Prettier's defaults
  if (settings["editor.defaultFormatter"] === "esbenp.prettier-vscode") {
    settings["prettier.requireConfig"] = true;
  }
  // The workflow runs at the root
  if (config.useCi) recommendations.add("github.vscode-github-actions");
  // ESLint stays last, as in each app's list
  recommendations.delete(ESLINT_EXTENSION);
  recommendations.add(ESLINT_EXTENSION);

  const vscodeDir = path.join(targetDir, ".vscode");
  await fs.ensureDir(vscodeDir);
  await fs.writeFile(
    path.join(vscodeDir, "settings.json"),
    JSON.stringify(settings, null, 2) + "\n"
  );
  await fs.writeFile(
    path.join(vscodeDir, "extensions.json"),
    JSON.stringify({ recommendations: [...recommendations] }, null, 2) + "\n"
  );
}

const ESLINT_EXTENSION = "dbaeumer.vscode-eslint";

// Commands that add a dependency to one app, with <package> to fill in
const ADD_COMMANDS: Record<PackageManager, (appDir: string) => string> = {
  npm: (appDir) => `npm install <package> -w ${appDir}`,
  pnpm: (appDir) => `pnpm --dir ${appDir} add <package>`,
  bun: (appDir) => `bun add --cwd ${appDir} <package>`,
};

// An AGENTS.md for agents opened at the root: the commands Turborepo runs,
// which app owns what, and where each app's own AGENTS.md is. Claude Code and
// Codex also read it when they start inside an app
async function generateRootAgents(
  targetDir: string,
  config: ProjectConfig,
  apps: MonorepoApp[]
): Promise<void> {
  const { packageManager: pm } = config;
  const hasApi = config.apiFramework !== "none";
  const owner = getOwnerDir(config);
  const owned = getOwnedParts(config);
  const lines = [
    "# AGENTS.md",
    "",
    `Instructions for AI coding agents working in ${config.projectName}, a Turborepo monorepo. Read this before making changes.`,
    "",
    "If `better-ts-stack-upgrade.md` exists, follow it first: it finishes an upgrade of this project's better-ts-stack templates.",
    "",
    "## Apps",
    "",
    ...apps.map(
      (app) =>
        `- \`${app.dir}\`: ${FRAMEWORK_NAMES[app.config.framework]} on port ${app.dir === "apps/web" ? WEB_PORT : API_PORT}`
    ),
    "",
    "Each app also has its own AGENTS.md with its stack, layout, and conventions: read it before you change that app.",
    ...dbPackageLines(config),
    ...(hasApi
      ? [
          "",
          `Browsers only talk to \`apps/web\`. It forwards every \`/api/*\` request it does not answer itself to \`apps/api\` (\`API_URL\` in \`apps/web/.env\`).`,
        ]
      : []),
    ...(hasApi && owned.length > 0
      ? [
          "",
          `\`${owner}\` owns users and data: ${owned.join(", ")}. Change them there.${config.useAuth ? " The other app asks it for the session of each request." : ""}`,
        ]
      : []),
    "",
    "## Commands",
    "",
    "Run them at the root; Turborepo runs them in every app.",
    "",
    `- Install: \`${pm} install\`. There is one lockfile, at the root. Package manager: ${pm}. Do not use another one or add its lockfile`,
    `- Add a dependency to one app: \`${ADD_COMMANDS[pm]("apps/web")}\``,
    `- Run a script of one app: \`${runInApp(pm, "apps/web", "<script>")}\``,
    `- Dev servers: \`${pm} run dev\``,
    `- Build: \`${pm} run build\``,
    `- Type-check: \`${pm} run type:check\``,
    `- Lint: \`${pm} run lint\``,
    ...(getDbPackage(config)?.scripts["db:migrate"]
      ? [
          `- After changing the database schema: \`${pm} run db:migrate\` creates and applies a migration`,
        ]
      : []),
    "",
    "## Before you finish",
    "",
    "Run type-check and lint at the root, and fix every error they report. Run the build too when you changed config, dependencies, or anything the build reads. Do not report a task as done while any of them fails.",
    "",
  ];
  await fs.writeFile(path.join(targetDir, "AGENTS.md"), lines.join("\n"));
  await fs.copy(
    path.join((await getModule("agents")).path, "CLAUDE.md"),
    path.join(targetDir, "CLAUDE.md")
  );
}

const TURBO_JSON = {
  $schema: "https://turborepo.com/schema.json",
  // The apps read their own .env files; loose mode also passes CI variables
  envMode: "loose",
  tasks: {
    build: {
      inputs: ["$TURBO_DEFAULT$", ".env*"],
      // Next.js writes API_URL into its rewrites at build time; loose mode
      // leaves variables out of the cache key unless they are listed here
      env: ["API_URL"],
      outputs: ["dist/**", ".next/**", "!.next/cache/**", ".output/**"],
    },
    dev: { cache: false, persistent: true },
    start: { cache: false, persistent: true },
    lint: {},
    "type:check": {},
  },
};

// With packages/db, every task of an app waits for the package's build: the
// apps import its compiled output
function getTurboJson(hasPackages: boolean) {
  if (!hasPackages) return TURBO_JSON;
  const tasks = Object.fromEntries(
    Object.entries(TURBO_JSON.tasks).map(([name, task]) => [
      name,
      name === "start" ? task : { dependsOn: ["^build"], ...task },
    ])
  );
  return { ...TURBO_JSON, tasks };
}

const ROOT_GITIGNORE = `node_modules
.turbo
.env
.env.local
`;

export async function generateMonorepoFiles(
  targetDir: string,
  config: ProjectConfig,
  apps: MonorepoApp[]
): Promise<void> {
  try {
    const { overrides, typescript } = await collectAppDependencies(apps);
    const { packageManager } = config;
    const tasks = ["dev", "build", "start", "lint", "type:check"];
    const dbPackage = getDbPackage(config);
    const workspaces = dbPackage ? ["apps/*", "packages/*"] : ["apps/*"];
    const packageJson = {
      name: config.projectName,
      version: "1.0.0",
      private: true,
      packageManager: `${packageManager}@${getPackageManagerVersion(packageManager)}`,
      engines: { node: ">=24.0.0" },
      // pnpm reads the workspace from pnpm-workspace.yaml
      ...(packageManager !== "pnpm" && { workspaces }),
      scripts: {
        ...Object.fromEntries(tasks.map((task) => [task, `turbo run ${task}`])),
        // The database scripts run in packages/db
        ...(dbPackage &&
          Object.fromEntries(
            Object.keys(dbPackage.scripts)
              .filter((script) => script.startsWith("db:"))
              .map((script) => [
                script,
                runInApp(packageManager, DB_PACKAGE_DIR, script),
              ])
          )),
        ...(config.useDocker && DOCKER_SCRIPTS),
      },
      devDependencies: {
        turbo: TURBO_VERSION,
        // VS Code at the root uses the workspace TypeScript from the root
        // node_modules, where pnpm and bun do not hoist the apps' copies
        ...(config.useVscode && typescript && { typescript }),
      },
      ...(packageManager !== "pnpm" &&
        Object.keys(overrides).length > 0 && { overrides }),
    };

    await fs.writeFile(
      path.join(targetDir, "package.json"),
      JSON.stringify(packageJson, null, 2) + "\n"
    );
    await fs.writeFile(
      path.join(targetDir, "turbo.json"),
      JSON.stringify(getTurboJson(Boolean(dbPackage)), null, 2) + "\n"
    );
    await fs.writeFile(path.join(targetDir, ".gitignore"), ROOT_GITIGNORE);
    if (packageManager === "pnpm") {
      await generatePnpmWorkspace(targetDir, overrides, workspaces);
    }

    if (config.useCi) {
      // The workflow's install, build, type-check, and lint run at the root,
      // where turbo runs them in both apps
      const context: TemplateContext = {
        ...buildTemplateContext({ ...config, useDocker: false }),
        ciBuildEnv: apps.flatMap((app) => getCiBuildEnv(app.config)),
        // pnpm/action-setup fails when its version differs from this field
        hasPackageManagerField: true,
      };
      await copyModuleFiles((await getModule("ci")).path, targetDir);
      await processTemplateFiles(path.join(targetDir, ".github"), context);
    }

    if (config.useDocker) await generateMonorepoDocker(targetDir, config, apps);
    if (config.useVscode) await generateRootVscode(targetDir, config, apps);
    if (config.useAgents) await generateRootAgents(targetDir, config, apps);
  } catch (error) {
    throw buildError(
      error,
      "MONOREPO_FILES_ERROR",
      "Failed to write the monorepo files"
    );
  }
}

const DOCKER_TEMPLATES = path.join(
  __dirname,
  "../../templates/monorepo/docker"
);

// A Dockerfile in each app, built from the root with turbo prune, and the
// root Compose file that runs both apps and the database
async function generateMonorepoDocker(
  targetDir: string,
  config: ProjectConfig,
  apps: MonorepoApp[]
): Promise<void> {
  const hasApi = config.apiFramework !== "none";
  const isWebOwner = !hasApi || config.owner === "web";
  const shared = {
    turboVersion: TURBO_VERSION.replace(/^\^/, ""),
    webPort: WEB_PORT,
    apiPort: API_PORT,
    hasApi,
    hasApiUrlArg: hasApi && config.framework === "nextjs",
  };
  const render = async (name: string, context: TemplateContext) =>
    compileTemplate(
      await fs.readFile(path.join(DOCKER_TEMPLATES, name), "utf-8"),
      context
    );

  for (const app of apps) {
    const isWeb = app.dir === "apps/web";
    const context = {
      ...buildTemplateContext(app.config),
      ...shared,
      hasApiUrlArg: isWeb && shared.hasApiUrlArg,
      appDir: app.dir,
      appName: app.config.projectName,
      hasDbPackage: Boolean(app.config.app?.hasDbPackage),
      port: isWeb ? WEB_PORT : API_PORT,
    };
    await fs.writeFile(
      path.join(targetDir, app.dir, "Dockerfile"),
      await render("Dockerfile.hbs", context)
    );
  }
  const context = {
    ...buildTemplateContext(config),
    ...shared,
    isWebOwner,
    webDatabase: isWebOwner && config.database !== "none",
  };
  await fs.writeFile(
    path.join(targetDir, "docker-compose.yml"),
    await render("docker-compose.yml.hbs", context)
  );
  await fs.copy(
    path.join(DOCKER_TEMPLATES, ".dockerignore"),
    path.join(targetDir, ".dockerignore")
  );
}

const FRAMEWORK_NAMES: Record<string, string> = {
  nextjs: "Next.js",
  tanstack: "TanStack Start",
  express: "Express",
  nestjs: "NestJS",
};

// The folder of the app that owns users and data
export function getOwnerDir(config: ProjectConfig): string {
  return config.apiFramework === "none" || config.owner === "web"
    ? "apps/web"
    : "apps/api";
}

// What the owner app runs, for the README and AGENTS.md
function getOwnedParts(config: ProjectConfig): string[] {
  return [
    config.useAuth && "Better Auth",
    config.database !== "none" && "the database",
    config.ai !== "none" && "the AI chat route",
    config.payments !== "none" && "the payments webhook",
  ].filter((part): part is string => Boolean(part));
}

// Where the database code lives, for the root README and AGENTS.md
function dbPackageLines(config: ProjectConfig): string[] {
  const dbPackage = getDbPackage(config);
  if (!dbPackage) return [];
  return [
    "",
    `\`${DB_PACKAGE_DIR}\` (\`${DB_PACKAGE_NAME}\`) holds the database schema, client, and models, which both apps can import. \`${dbPackage.ownerDir}\` re-exports them from its old files, and its \`.env\` holds the database URL.`,
  ];
}

export async function generateMonorepoReadme(
  targetDir: string,
  config: ProjectConfig
): Promise<void> {
  const hasApi = config.apiFramework !== "none";
  const owned = getOwnedParts(config);
  const lines = [
    `# ${config.projectName}`,
    "",
    `Created with [better-ts-stack](https://better-ts-stack.abdullahtech.me/docs/modules/monorepo): a Turborepo with ${hasApi ? "two apps" : "one app, ready for more"}.`,
    "",
    "| App | Framework | Port |",
    "| --- | --- | --- |",
    `| \`apps/web\` | ${FRAMEWORK_NAMES[config.framework]} | ${WEB_PORT} |`,
    ...(hasApi
      ? [
          `| \`apps/api\` | ${FRAMEWORK_NAMES[config.apiFramework]} | ${API_PORT} |`,
          "",
          "Browsers only talk to `apps/web`. It forwards every `/api/*` request it does not answer itself to `apps/api` (`API_URL` in `apps/web/.env`).",
        ]
      : []),
    ...(hasApi && owned.length > 0
      ? [
          "",
          `\`${getOwnerDir(config)}\` owns users and data: ${owned.join(", ")}.${config.useAuth ? " The other app asks it for the session of each request." : ""}`,
        ]
      : []),
    ...dbPackageLines(config),
    "",
    "## Commands",
    "",
    "Run them at the root; Turborepo runs them in every app.",
    "",
    "```bash",
    ...["dev", "build", "start", "lint", "type:check"].map(
      (task) => `${config.packageManager} run ${task}`
    ),
    "```",
    "",
    "## Getting started",
    "",
    ...generateMonorepoNextSteps(config, "", false).map(
      (step, index) => `${index + 1}. ${step}`
    ),
    "",
  ];
  await fs.writeFile(path.join(targetDir, "README.md"), lines.join("\n"));
}

// The steps after creation, all run at the root
export function generateMonorepoNextSteps(
  config: ProjectConfig,
  relativeDir: string,
  depsInstalled: boolean
): string[] {
  const { packageManager: pm } = config;
  const owner = getOwnerDir(config);
  const steps: string[] = [];

  if (relativeDir) {
    steps.push(
      /\s/.test(relativeDir) ? `cd "${relativeDir}"` : `cd ${relativeDir}`
    );
  }
  // The owner's .env holds the database URL and every key
  const ownerApp = getMonorepoApps(config).find((app) => app.dir === owner);
  if (ownerApp) steps.push(...getEnvSteps(ownerApp.config, `${owner}/.env`));
  if (!depsInstalled) steps.push(`${pm} install`);

  const databaseScripts: Partial<Record<ProjectConfig["database"], string[]>> =
    {
      prisma: ["prisma:generate", "prisma:migrate"],
      drizzle: ["db:generate", "db:migrate"],
    };
  // With packages/db the database scripts run from the root
  const dbPackage = getDbPackage(config);
  if (dbPackage) {
    const scripts = Object.keys(dbPackage.scripts);
    for (const script of ["db:generate", "db:migrate"]) {
      if (scripts.includes(script)) steps.push(`${pm} run ${script}`);
    }
  } else {
    for (const script of databaseScripts[config.database] ?? []) {
      steps.push(runInApp(pm, owner, script));
    }
  }

  if (ownerApp) steps.push(...getMongoAuthSteps(ownerApp.config));

  steps.push(
    `${pm} run dev`,
    config.apiFramework === "none"
      ? `Open http://localhost:${WEB_PORT}`
      : `Open http://localhost:${WEB_PORT}; the api listens on port ${API_PORT}, and the web app forwards /api/* to it`
  );
  if (config.useAuth) steps.push("Visit /sign-up to create your first account");
  if (config.ai !== "none") steps.push("Visit /chat to talk to the model");
  if (config.useDocker) {
    steps.push(`To run everything in Docker instead: ${pm} run docker:up`);
  }
  return steps;
}
