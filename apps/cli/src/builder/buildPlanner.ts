// Works out what a build produces; nothing here writes to disk
import fs from "fs-extra";
import path from "node:path";

import { getModule } from "../modules/registry";
import {
  BuildPlan,
  MergedConfig,
  Module,
  ProjectConfig,
  TemplateContext,
} from "../types";
import { GENERATED_SECRETS, mergeConfigurations } from "./configGenerator";
import { DB_PACKAGE_DIR, getDbPackage, listDbPackageFiles } from "./dbPackage";
import { listModuleFiles } from "./fileProcessor";
import { isInsideGitRepository } from "./gitInitializer";
import { selectModules } from "./moduleSelector";
import {
  DOCKER_SCRIPTS,
  getMonorepoApps,
  runInApp,
  TURBO_VERSION,
} from "./monorepoApps";
import { ROUTE_TREE_FILE } from "./routeTree";
import { buildTemplateContext } from "./templateContext";

// Files the builder writes itself instead of copying them from a module
const GENERATED_FILES = ["package.json", ".env", ".env.example", "README.md"];

interface BuildInputs {
  modules: Module[];
  templateContext: TemplateContext;
  mergedConfig: MergedConfig;
}

// Loads the selected modules and merges their configurations
export async function loadBuildInputs(
  config: ProjectConfig
): Promise<BuildInputs> {
  const selection = selectModules(config);
  const modules: Module[] = [];
  for (const id of [selection.base, ...selection.modules]) {
    modules.push(await getModule(id));
  }

  const templateContext = buildTemplateContext(config);
  const mergedConfig = mergeConfigurations(
    modules.map((m) => m.config),
    templateContext
  );
  Object.assign(mergedConfig.envVars, config.app?.envOverrides);

  return { modules, templateContext, mergedConfig };
}

// The target directory may not exist yet, so git is asked about the closest
// directory that does
async function findExistingDirectory(dir: string): Promise<string> {
  let current = dir;
  while (!(await fs.pathExists(current))) {
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return current;
}

// Describes the files, package.json content, environment variables, and
// commands of a build, for --dry-run
export async function planBuild(
  config: ProjectConfig,
  targetDir: string
): Promise<BuildPlan> {
  if (config.monorepo) return planMonorepo(config, targetDir);

  const { modules, mergedConfig } = await loadBuildInputs(config);

  // Later modules overwrite files of earlier ones, so each path is listed once
  const files = new Set(GENERATED_FILES);
  // A monorepo has one pnpm-workspace.yaml, at the root
  if (!config.app && config.packageManager === "pnpm") {
    files.add("pnpm-workspace.yaml");
  }
  if (config.framework === "tanstack") files.add(ROUTE_TREE_FILE);
  for (const module of modules) {
    for (const file of await listModuleFiles(module.path)) files.add(file);
  }

  const envVars = Object.fromEntries(
    Object.entries(mergedConfig.envVars).map(([key, value]) => [
      key,
      GENERATED_SECRETS.includes(key) ? "<random secret>" : value,
    ])
  );

  const commands: string[] = [];
  if (config.installDeps) commands.push(`${config.packageManager} install`);
  if (
    config.initGit &&
    !isInsideGitRepository(await findExistingDirectory(targetDir))
  ) {
    commands.push("git init");
  }

  return {
    ...mergedConfig,
    envVars,
    files: [...files].sort((a, b) => a.localeCompare(b)),
    commands,
  };
}

// Both apps' plans with their folder in front of each file and variable, and
// the root files
async function planMonorepo(
  config: ProjectConfig,
  targetDir: string
): Promise<BuildPlan> {
  const plan: BuildPlan = {
    dependencies: {},
    devDependencies: { turbo: TURBO_VERSION },
    overrides: {},
    scripts: {},
    envVars: {},
    files: ["package.json", "turbo.json", ".gitignore", "README.md"],
    commands: [],
  };
  if (config.packageManager === "pnpm") plan.files.push("pnpm-workspace.yaml");
  if (config.useCi) plan.files.push(".github/workflows/ci.yml");
  if (config.useVscode) {
    plan.files.push(".vscode/settings.json", ".vscode/extensions.json");
  }
  if (config.useAgents) plan.files.push("AGENTS.md", "CLAUDE.md");
  // Each app's Dockerfile is built from the root, where Compose runs them
  if (config.useDocker) plan.files.push("docker-compose.yml", ".dockerignore");

  for (const app of getMonorepoApps(config)) {
    const appPlan = await planBuild(app.config, path.join(targetDir, app.dir));
    plan.files.push(...appPlan.files.map((file) => `${app.dir}/${file}`));
    if (config.useDocker) plan.files.push(`${app.dir}/Dockerfile`);
    Object.assign(plan.dependencies, appPlan.dependencies);
    Object.assign(plan.devDependencies, appPlan.devDependencies);
    Object.assign(plan.overrides, appPlan.overrides);
    for (const [key, value] of Object.entries(appPlan.envVars)) {
      plan.envVars[`${app.dir}/.env ${key}`] = value;
    }
  }
  for (const task of ["dev", "build", "start", "lint", "type:check"]) {
    plan.scripts[task] = `turbo run ${task}`;
  }
  if (config.useDocker) Object.assign(plan.scripts, DOCKER_SCRIPTS);

  // The owner's database files move into packages/db, which runs the
  // database scripts from the root
  const dbPackage = getDbPackage(config);
  if (dbPackage) {
    const removed = new Set(
      dbPackage.moved
        .filter((file) => !file.hasReExport)
        .map((file) => `${dbPackage.ownerDir}/${file.from}`)
    );
    plan.files = plan.files.filter((file) => !removed.has(file));
    plan.files.push(...listDbPackageFiles(dbPackage));
    for (const script of Object.keys(dbPackage.scripts)) {
      if (script.startsWith("db:")) {
        plan.scripts[script] = runInApp(
          config.packageManager,
          DB_PACKAGE_DIR,
          script
        );
      }
    }
  }

  if (config.installDeps)
    plan.commands.push(`${config.packageManager} install`);
  if (
    config.initGit &&
    !isInsideGitRepository(await findExistingDirectory(targetDir))
  ) {
    plan.commands.push("git init");
  }
  plan.files.sort((a, b) => a.localeCompare(b));
  return plan;
}
