import fs from "fs-extra";
import path from "node:path";
import { satisfies, validRange } from "semver";

import { hasModule } from "../add/choices";
import { toConfig } from "../add/planner";
import { readPackageJson, readProject } from "../add/project";
import { DoctorArgs } from "../args";
import { planBuild } from "../builder/buildPlanner";
import { getCliVersion } from "../builder/configGenerator";
import { DB_PACKAGE_DIR, getDbPackage } from "../builder/dbPackage";
import { getMonorepoApps } from "../builder/monorepoApps";
import { addModuleOptions, isBuildError } from "../types";
import { showDoctorReport } from "../ui";
import { compareVersions } from "../upgrade/baseline";
import { checkDocker } from "./docker";
import { checkEnvironment } from "./environment";

export interface Check {
  status: "pass" | "warn" | "fail";
  message: string;
}

const LOCKFILES = [
  "package-lock.json",
  "pnpm-lock.yaml",
  "bun.lock",
  "bun.lockb",
  "yarn.lock",
];

// Walk up for hoisted workspace dependencies. Read manifests without importing
// any of the project's code, including packages with restricted exports.
async function installedVersion(dir: string, name: string) {
  for (;;) {
    const file = path.join(dir, "node_modules", name, "package.json");
    if (await fs.pathExists(file)) {
      const pkg = (await fs.readJson(file)) as { version?: string };
      return pkg.version;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

async function checkPackage(dir: string, pm: string): Promise<Check[]> {
  const pkg = await readPackageJson(dir);
  if (!pkg) return [{ status: "fail", message: "Missing package.json" }];
  const checks: Check[] = [];
  const range = pkg.engines?.node;
  if (range) {
    checks.push({
      status: satisfies(process.version, range) ? "pass" : "fail",
      message: `Node ${process.version} (requires ${range})`,
    });
  }

  const missing: string[] = [];
  const mismatched: string[] = [];
  const deps = { ...pkg.devDependencies, ...pkg.dependencies };
  for (const [name, wanted] of Object.entries(deps)) {
    const version = await installedVersion(dir, name);
    if (!version) missing.push(name);
    else if (validRange(wanted) && !satisfies(version, wanted)) {
      mismatched.push(`${name} ${version} (expected ${wanted})`);
    }
  }
  if (missing.length) {
    checks.push({
      status: "fail",
      message: `Missing dependencies: ${missing.join(", ")}. Run ${pm} install`,
    });
  }
  if (mismatched.length) {
    checks.push({
      status: "warn",
      message: `Dependency versions differ: ${mismatched.join(", ")}`,
    });
  }
  if (!missing.length && !mismatched.length && Object.keys(deps).length) {
    checks.push({ status: "pass", message: "Declared dependencies installed" });
  }
  return checks;
}

async function diagnose(startDir: string) {
  const project = await readProject(startDir);
  const { dir, choices, projectName, isOurs, scan, cliVersion } = project;
  const config = toConfig(choices, projectName);
  const checks: Check[] = [];
  const locks = (await fs.readdir(dir)).filter((file) =>
    LOCKFILES.includes(file)
  );
  if (locks.length > 1) {
    checks.push({
      status: "warn",
      message: `Multiple lockfiles: ${locks.join(", ")}. Keep the one your team uses`,
    });
  }

  const apps = choices.monorepo
    ? getMonorepoApps(config)
    : [{ dir: ".", config }];
  const folders = new Set([".", ...apps.map((app) => app.dir)]);
  const dbPackage = getDbPackage(config);
  if (dbPackage) folders.add(DB_PACKAGE_DIR);
  for (const folder of folders) {
    const appDir = path.join(dir, folder);
    const results = await checkPackage(appDir, choices.packageManager);
    const app = apps.find((item) => item.dir === folder);
    if (app) {
      results.push(
        ...(await checkEnvironment(
          appDir,
          app.config,
          isOurs,
          dbPackage?.ownerDir === folder
            ? path.join(dir, DB_PACKAGE_DIR)
            : appDir
        ))
      );
    }
    for (const result of results) {
      if (folder !== ".") result.message = `${folder}: ${result.message}`;
      checks.push(result);
    }
  }

  if (choices.useDocker || scan.existing.docker) {
    const compose =
      choices.useDocker ||
      scan.existing.docker?.some((file) => file !== "Dockerfile");
    checks.push(...checkDocker(dir, Boolean(compose)));
  }

  if (isOurs) {
    const version = await getCliVersion();
    if (cliVersion && compareVersions(cliVersion, version) < 0) {
      checks.push({
        status: "warn",
        message: `Generated with ${cliVersion}. Preview ${version} with better-ts-stack upgrade --dry-run`,
      });
    }
    // Comparing a different release's files would flag features added since.
    if (cliVersion === version) {
      const plan = await planBuild(config, dir);
      const missing: string[] = [];
      for (const file of plan.files) {
        if (
          path.basename(file) !== ".env" &&
          !(await fs.pathExists(path.join(dir, file)))
        )
          missing.push(file);
      }
      checks.push(
        missing.length
          ? {
              status: "warn",
              message: `Missing template files: ${missing.join(", ")}. Check whether these were intentionally moved or deleted`,
            }
          : { status: "pass", message: "Template files present" }
      );
    }
  }

  const modules = addModuleOptions.flatMap(({ value, label }) => {
    if (value === "database") return [];
    if (value === "docker") {
      return choices.useDocker || scan.existing.docker ? [label] : [];
    }
    if (scan.existing[value]) return scan.existing[value];
    if (value === "ai" && choices.ai !== "none") return [choices.ai];
    if (value === "payments" && choices.payments !== "none")
      return [choices.payments];
    return hasModule(choices, value) ? [value] : [];
  });
  const stack = [
    ...apps.map(({ config }) => config.framework),
    choices.database === "none" ? scan.otherDatabase : choices.database,
    ...modules,
    choices.packageManager,
  ].filter(Boolean);
  return { projectName, isOurs, stack, checks };
}

export async function runDoctor(args: DoctorArgs) {
  let report;
  try {
    report = await diagnose(path.resolve(args.cwd ?? "."));
  } catch (err) {
    if (!args.json) throw err;
    process.exitCode = 1;
    console.log(
      JSON.stringify({ error: isBuildError(err) ? err.message : String(err) })
    );
    return;
  }
  const { projectName, checks, stack, isOurs } = report;
  if (checks.some((check) => check.status === "fail")) process.exitCode = 1;
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  showDoctorReport(projectName, isOurs, stack.join(" · "), checks);
}
