/**
 * The upgrade command, in every situation a user can meet:
 *
 * 1. Matrix: each stack of matrix.json is generated with the previous release
 *    of better-ts-stack, committed, and upgraded with the local CLI. The
 *    release is built from its git tag and run through npx
 *    (scripts/old-release.cjs), and upgrade makes its baseline with the same
 *    build (BTS_UPGRADE_PACKAGE), so the tests never download it from npm. The project must then hold the files of the
 *    stack generated directly, on the upgrade branch, committed.
 * 2. Scenarios, with a made-up old version (BTS_UPGRADE_BASELINE): edits in
 *    other lines are merged, edits on the same lines get conflict markers and
 *    the guide for coding agents, files the templates dropped, a deleted
 *    file, a dependency the user bumped, a major jump, CRLF files, up to date,
 *    a newer CLI, no cliVersion, no record, uncommitted changes, --dry-run,
 *    --no-branch, a monorepo run from an app folder, and the baseline that
 *    upgrade makes through npx.
 *
 * Usage: node scripts/test-upgrade.cjs <matrix.json> [framework]
 * Runs the sampled cases of matrix.json (FULL_MATRIX=1: all of them), only
 * those of framework when given. BTS_UPGRADE_FROM picks the old version
 * (default: the newest release below the local version).
 */
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { build } = require("../apps/cli/dist/builder");
const { compareVersions, recordToFlags } = require("../apps/cli/dist/upgrade");
const {
  assertSameProject,
  exists,
  listFiles,
  pool,
  read,
  stackOf,
  toConfig,
} = require("./add-helpers.cjs");
const { readFramework } = require("./lib.cjs");
const { packRelease } = require("./old-release.cjs");

const CLI = path.join(__dirname, "../apps/cli/dist/index.js");
const LOCAL = require("../apps/cli/package.json").version;
const OLD = "2.2.0";
const GIT_ENV = {
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

// --- helpers ---------------------------------------------------------------

function git(dir, args) {
  const result = spawnSync("git", ["-c", "core.autocrlf=false", ...args], {
    cwd: dir,
    encoding: "utf-8",
    env: { ...process.env, ...GIT_ENV },
  });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

function commitAll(dir, message = "init") {
  if (!(spawnSync("git", ["rev-parse"], { cwd: dir }).status === 0)) {
    git(dir, ["init", "-q", "-b", "main"]);
  }
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", message]);
}

function upgrade(dir, args = [], baseline, extraEnv = {}) {
  const env = { ...process.env, ...GIT_ENV, ...extraEnv };
  if (baseline) env.BTS_UPGRADE_BASELINE = baseline;
  else delete env.BTS_UPGRADE_BASELINE;
  const result = spawnSync(
    process.execPath,
    [CLI, "upgrade", "--cwd", dir, "--yes", "--no-verify", ...args],
    { encoding: "utf-8", env },
  );
  return { ...result, output: result.stdout + result.stderr };
}

// The old release, built from its tag, as a user would run it through npx
function npxOld(version, cwd, name, stack) {
  // npx is a .cmd file on Windows: one command string through the shell
  const command = [
    "npx",
    "--yes",
    `--package="${packRelease(version)}"`,
    "better-ts-stack",
    name,
    ...recordToFlags(stack, version),
    "--yes",
    "--no-install",
    "--no-git",
  ].join(" ");
  return spawnSync(command, { cwd, encoding: "utf-8", shell: true });
}

async function editJson(file, change) {
  const json = JSON.parse(await fs.readFile(file, "utf-8"));
  change(json);
  await fs.writeFile(file, JSON.stringify(json, null, 2) + "\n");
}

async function replaceIn(file, from, to) {
  const text = await fs.readFile(file, "utf-8");
  assert(text.includes(from), `${file} has ${from}`);
  await fs.writeFile(file, text.replace(from, to));
}

// The newest release below the local version
function previousRelease() {
  if (process.env.BTS_UPGRADE_FROM) return process.env.BTS_UPGRADE_FROM;
  const result = spawnSync("npm view better-ts-stack versions --json", {
    encoding: "utf-8",
    shell: true,
  });
  assert.equal(result.status, 0, `npm view: ${result.stderr}`);
  const versions = JSON.parse(result.stdout)
    .filter((version) => !version.includes("-"))
    .filter((version) => compareVersions(version, LOCAL) < 0)
    .sort(compareVersions);
  return versions.at(-1);
}

// --- 1: every stack of the matrix ------------------------------------------

async function checkMatrixCase(root, matrixCase, previous) {
  const stack = stackOf(matrixCase.config);
  let flags;
  try {
    flags = recordToFlags(stack, previous);
  } catch {
    return "skipped";
  }
  const oldParent = path.join(root, "old", matrixCase.name);
  await fs.mkdir(oldParent, { recursive: true });
  const made = npxOld(previous, oldParent, matrixCase.name, stack);
  const oldDir = path.join(oldParent, matrixCase.name);
  if (made.status !== 0 || !(await exists(oldDir))) {
    // A stack the previous release refused (an option it did not have)
    if (/Invalid|not available|needs/.test(made.stdout + made.stderr)) {
      return "skipped";
    }
    throw new Error(
      `${matrixCase.name}: better-ts-stack@${previous} ${flags.join(" ")}\n${made.stdout}${made.stderr}`,
    );
  }

  const dir = path.join(root, "project", matrixCase.name);
  await fs.cp(oldDir, dir, { recursive: true });
  commitAll(dir);
  const run = upgrade(dir, [], oldDir);
  assert.equal(run.status, 0, `${matrixCase.name}: ${run.output}`);
  assert.doesNotMatch(run.output, /Conflicts/, `${matrixCase.name}: clean`);
  assert.equal(
    git(dir, ["branch", "--show-current"]),
    `better-ts-stack/upgrade-${LOCAL}`,
    `${matrixCase.name}: branch`,
  );
  assert.equal(git(dir, ["status", "--porcelain"]), "", `${matrixCase.name}`);
  await assertSameProject(matrixCase.name, dir, matrixCase.target, {
    ignoreLineEndings: true,
  });
  await fs.rm(path.join(root, "old", matrixCase.name), {
    recursive: true,
    force: true,
  });
  await fs.rm(dir, { recursive: true, force: true });
  return "upgraded";
}

// --- 2: scenarios ----------------------------------------------------------

const BASE = {
  framework: "express",
  monorepo: false,
  apiFramework: "none",
  owner: "web",
  database: "prisma",
  packageManager: "npm",
  useAuth: false,
  ai: "none",
  payments: "none",
  useDocker: false,
  useRateLimit: false,
  useCi: false,
  useAgents: true,
  useVscode: false,
  initGit: false,
  installDeps: false,
};

// A made-up old version: the stack built now (expected), the same with the
// changes oldTemplates makes (as version 2.2.0 made it, the baseline), and
// the user's project: the baseline with the user's edits, committed
async function fakeUpgrade(root, name, stack, oldTemplates, userEdits) {
  const expected = path.join(root, name, "expected", "app");
  const baseline = path.join(root, name, "baseline", "app");
  const dir = path.join(root, name, "project", "app");
  await build(toConfig(stack, "app"), expected);
  await fs.cp(expected, baseline, { recursive: true });
  await oldTemplates?.(baseline);
  await fs.cp(baseline, dir, { recursive: true });
  await editJson(path.join(dir, "package.json"), (json) => {
    json.betterTsStack.cliVersion = OLD;
  });
  await userEdits?.(dir);
  commitAll(dir);
  return { expected, baseline, dir };
}

const SCENARIOS = {
  async binaryMerge(root) {
    const file = "src/index.ts";
    const { baseline, dir } = await fakeUpgrade(
      root,
      "binary",
      BASE,
      (base) => fs.writeFile(path.join(base, file), "old\n"),
      (project) => fs.writeFile(path.join(project, file), "mine\0"),
    );
    const run = upgrade(dir, [], baseline);
    assert.equal(run.status, 1, run.output);
    assert.match(run.output, /git merge-file failed/);
    assert.equal(await read(dir, file), "mine\0");
  },

  async occupiedMove(root) {
    const from = "apps/web/prisma/schema.prisma";
    const to = "packages/db/prisma/schema.prisma";
    const { baseline, dir } = await fakeUpgrade(
      root,
      "occupied-move",
      { ...BASE, framework: "nextjs", monorepo: true },
      async (base) => {
        await fs.mkdir(path.dirname(path.join(base, from)), { recursive: true });
        await fs.rename(path.join(base, to), path.join(base, from));
      },
      async (project) => {
        await fs.writeFile(path.join(project, from), "edited schema\n");
        await fs.writeFile(path.join(project, to), "other schema\n");
      },
    );
    const run = upgrade(dir, [], baseline);
    assert.equal(run.status, 1, run.output);
    assert.match(run.output, /Cannot move your edits/);
    assert.equal(await read(dir, from), "edited schema\n");
    assert.equal(await read(dir, to), "other schema\n");
  },

  // The user's edit and ours are in other lines: both are kept
  async mergedEdit(root) {
    const { expected, baseline, dir } = await fakeUpgrade(
      root,
      "merged",
      BASE,
      (base) =>
        replaceIn(
          path.join(base, "src/index.ts"),
          "app.use(helmet());",
          "app.use(helmet({}));",
        ),
      (project) =>
        fs.appendFile(path.join(project, "src/index.ts"), "// mine\n"),
    );
    const run = upgrade(dir, [], baseline);
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /Merged with your edits/);
    assert.equal(
      await read(dir, "src/index.ts"),
      (await read(expected, "src/index.ts")) + "// mine\n",
    );
    assert.equal(
      await exists(path.join(dir, "better-ts-stack-upgrade.md")),
      false,
    );
    const record = JSON.parse(await read(dir, "package.json")).betterTsStack;
    assert.equal(record.cliVersion, LOCAL, "merged: new version recorded");
  },

  // The user and we changed the same line: conflict markers, and the guide
  // for coding agents with the versions and the file
  async conflict(root) {
    const { baseline, dir } = await fakeUpgrade(
      root,
      "conflict",
      BASE,
      (base) =>
        replaceIn(
          path.join(base, "src/index.ts"),
          "app.use(helmet());",
          "app.use(helmet({}));",
        ),
      (project) =>
        replaceIn(
          path.join(project, "src/index.ts"),
          "app.use(helmet({}));",
          "app.use(helmet({ hsts: false }));",
        ),
    );
    const run = upgrade(dir, [], baseline);
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /Conflicts/);
    assert.match(run.output, /finish the better-ts-stack upgrade/);
    const index = await read(dir, "src/index.ts");
    for (const marker of [
      "<<<<<<< yours",
      `||||||| better-ts-stack ${OLD}`,
      `>>>>>>> better-ts-stack ${LOCAL}`,
      "app.use(helmet({ hsts: false }));",
      "app.use(helmet());",
    ]) {
      assert(index.includes(marker), `conflict: ${marker}`);
    }
    const guide = await read(dir, "better-ts-stack-upgrade.md");
    assert.match(guide, new RegExp(`from ${OLD} to ${LOCAL}`));
    assert.match(guide, /`src\/index\.ts`/);
    assert.match(guide, /## Last steps/);
    // The generated AGENTS.md points agents at it
    assert.match(await read(dir, "AGENTS.md"), /better-ts-stack-upgrade\.md/);
  },

  // Files the new version no longer has: deleted when untouched, kept and
  // listed when edited; a file the user deleted stays deleted
  async removedFiles(root) {
    const { expected, baseline, dir } = await fakeUpgrade(
      root,
      "removed",
      BASE,
      async (base) => {
        await fs.writeFile(path.join(base, "src/legacy.ts"), "export {};\n");
        await fs.writeFile(path.join(base, "src/kept.ts"), "export {};\n");
        await fs.appendFile(path.join(base, "src/routes/health.ts"), "\n");
      },
      async (project) => {
        await fs.appendFile(path.join(project, "src/kept.ts"), "// mine\n");
        await fs.rm(path.join(project, "src/routes/health.ts"));
      },
    );
    const run = upgrade(dir, [], baseline);
    assert.equal(run.status, 0, run.output);
    assert.equal(await exists(path.join(dir, "src/legacy.ts")), false);
    assert.equal(await read(dir, "src/kept.ts"), "export {};\n// mine\n");
    assert.equal(await exists(path.join(dir, "src/routes/health.ts")), false);
    assert.match(run.output, /you deleted it/);
    const guide = await read(dir, "better-ts-stack-upgrade.md");
    assert.match(guide, /no longer has[\s\S]*`src\/kept\.ts`/);
    // Everything else is as built
    await fs.rm(path.join(dir, "src/kept.ts"));
    await fs.rm(path.join(dir, "better-ts-stack-upgrade.md"));
    await fs.cp(
      path.join(expected, "src/routes/health.ts"),
      path.join(dir, "src/routes/health.ts"),
    );
    await assertSameProject("removed", dir, expected);
  },

  // Our version bumps apply unless the user changed that version; major
  // jumps are listed
  async dependencies(root) {
    const { expected, baseline, dir } = await fakeUpgrade(
      root,
      "deps",
      BASE,
      (base) =>
        editJson(path.join(base, "package.json"), (json) => {
          json.dependencies.express = "^4.21.0";
          json.dependencies.zod = "^3.0.0";
        }),
      (project) =>
        editJson(path.join(project, "package.json"), (json) => {
          json.dependencies.zod = "^3.25.0";
        }),
    );
    const run = upgrade(dir, [], baseline);
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /express 4 → 5/);
    assert.match(run.output, /Kept your value[\s\S]*dependencies\.zod/);
    const manifest = JSON.parse(await read(dir, "package.json"));
    const wanted = JSON.parse(await read(expected, "package.json"));
    assert.equal(manifest.dependencies.express, wanted.dependencies.express);
    assert.equal(manifest.dependencies.zod, "^3.25.0");
  },

  // Files checked out with CRLF count as untouched
  async crlf(root) {
    const { expected, baseline, dir } = await fakeUpgrade(
      root,
      "crlf",
      BASE,
      (base) =>
        replaceIn(
          path.join(base, "src/index.ts"),
          'app.use(morgan("dev"));',
          'app.use(morgan("tiny"));',
        ),
      async (project) => {
        for (const file of await listFiles(project)) {
          const text = await read(project, file);
          await fs.writeFile(
            path.join(project, file),
            text.replace(/\r?\n/g, "\r\n"),
          );
        }
      },
    );
    const run = upgrade(dir, [], baseline);
    assert.equal(run.status, 0, run.output);
    assert.doesNotMatch(run.output, /Merged with your edits|Conflicts/);
    assert.match(
      run.output,
      /Update \(unchanged by you\)[\s\S]*src\/index\.ts/,
    );
    assert.equal(
      (await read(dir, "src/index.ts")).replace(/\r\n/g, "\n"),
      (await read(expected, "src/index.ts")).replace(/\r\n/g, "\n"),
    );
  },

  // Run from an app folder, upgrade works on the whole monorepo
  async monorepoAppFolder(root) {
    const mono = {
      ...BASE,
      framework: "nextjs",
      monorepo: true,
      apiFramework: "express",
      owner: "api",
    };
    const { expected, baseline, dir } = await fakeUpgrade(
      root,
      "mono",
      mono,
      (base) =>
        replaceIn(
          path.join(base, "apps/api/src/index.ts"),
          "app.use(helmet());",
          "app.use(helmet({}));",
        ),
    );
    const run = upgrade(path.join(dir, "apps/web"), [], baseline);
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /Upgrading the monorepo/);
    await assertSameProject("mono", dir, expected);
  },

  // --dry-run writes nothing, even with uncommitted changes; without it,
  // uncommitted changes stop the upgrade. --no-branch neither switches nor
  // commits
  async safety(root) {
    const { baseline, dir } = await fakeUpgrade(root, "safety", BASE, (base) =>
      replaceIn(
        path.join(base, "src/index.ts"),
        "app.use(helmet());",
        "app.use(helmet({}));",
      ),
    );
    await fs.appendFile(path.join(dir, "README.md"), "uncommitted\n");
    const dirty = upgrade(dir, [], baseline);
    assert.equal(dirty.status, 1, dirty.output);
    assert.match(dirty.output, /uncommitted changes/);
    const dry = upgrade(dir, ["--dry-run"], baseline);
    assert.equal(dry.status, 0, dry.output);
    assert.match(dry.output, /Dry run/);
    assert.match(await read(dir, "src/index.ts"), /helmet\(\{\}\)/);

    git(dir, ["checkout", "--", "README.md"]);
    git(dir, ["config", "status.showUntrackedFiles", "no"]);
    await fs.writeFile(path.join(dir, "draft.txt"), "private draft");
    const hidden = upgrade(dir, [], baseline);
    assert.equal(hidden.status, 1, hidden.output);
    assert.match(hidden.output, /uncommitted changes/);
    await fs.unlink(path.join(dir, "draft.txt"));

    const stay = upgrade(dir, ["--no-branch"], baseline);
    assert.equal(stay.status, 0, stay.output);
    assert.equal(git(dir, ["branch", "--show-current"]), "main");
    assert.notEqual(git(dir, ["status", "--porcelain"]), "", "not committed");
  },

  async failedCommit(root) {
    const { baseline, dir } = await fakeUpgrade(root, "commit", BASE);
    git(dir, ["config", "commit.gpgSign", "true"]);
    git(dir, ["config", "gpg.program", "missing-test-signer"]);
    const run = upgrade(dir, [], baseline);
    assert.equal(run.status, 1, run.output);
    assert.match(run.output, /git commit failed/);
    assert.doesNotMatch(run.output, /To go back: git switch main/);
    assert.notEqual(git(dir, ["status", "--porcelain"]), "");
  },

  // Code fixes rename what the user's files import; a fix that fails
  // changes nothing and is left to the guide
  async codeFixes(root) {
    const session = "export const getUser = () => null;\n";
    const profile = [
      'import { getUser } from "../lib/session";',
      "",
      "export const profile = () => getUser();",
      "",
    ].join("\n");
    const other = "const getUser = 1;\n\nexport default getUser;\n";
    const { baseline, dir } = await fakeUpgrade(
      root,
      "fixes",
      BASE,
      undefined,
      async (project) => {
        await fs.writeFile(path.join(project, "src/lib/session.ts"), session);
        await fs.writeFile(
          path.join(project, "src/routes/profile.ts"),
          profile,
        );
        await fs.writeFile(path.join(project, "src/other.ts"), other);
      },
    );
    const env = {
      BTS_MIGRATIONS_DIR: path.join(__dirname, "fixtures/migrations"),
    };

    const dry = upgrade(dir, ["--dry-run"], baseline, env);
    assert.equal(dry.status, 0, dry.output);
    assert.match(
      dry.output,
      /src\/routes\/profile\.ts\s+2\.3\.0 1-rename-get-user/,
    );
    assert.equal(await read(dir, "src/routes/profile.ts"), profile, "dry run");

    const run = upgrade(dir, [], baseline, env);
    assert.equal(run.status, 0, run.output);
    assert.equal(
      await read(dir, "src/routes/profile.ts"),
      profile.replace(/getUser/g, "getSession"),
    );
    assert.equal(await read(dir, "src/other.ts"), other, "same name untouched");
    assert.match(run.output, /failed[\s\S]*2-fails/);
    for (const file of await listFiles(dir)) {
      assert.doesNotMatch(await read(dir, file), /half done/, file);
    }
    const guide = await read(dir, "better-ts-stack-upgrade.md");
    assert.match(guide, /Code fixes to make by hand[\s\S]*2-fails/);
  },

  // Nothing to do, or nothing it can do
  async refusals(root) {
    const cases = [
      [
        "up-to-date",
        (json) => (json.betterTsStack.cliVersion = LOCAL),
        0,
        /Up to date/,
      ],
      [
        "newer",
        (json) => (json.betterTsStack.cliVersion = "99.0.0"),
        1,
        /newer than this one/,
      ],
      [
        "no-version",
        (json) => delete json.betterTsStack.cliVersion,
        1,
        /no cliVersion/,
      ],
      // The version reaches npx through a shell: nothing but a version passes
      [
        "shell-version",
        (json) =>
          (json.betterTsStack.cliVersion = "0.0.1-x&echo injected>pwned.txt"),
        1,
        /cliVersion must be a version/,
      ],
      [
        "number-version",
        (json) => (json.betterTsStack.cliVersion = 2.5),
        1,
        /cliVersion must be a version/,
      ],
      [
        "latest-version",
        (json) => (json.betterTsStack.cliVersion = "latest"),
        1,
        /cliVersion must be a version/,
      ],
      [
        "not-ours",
        (json) => delete json.betterTsStack,
        1,
        /did not create this project/,
      ],
    ];
    for (const [name, change, status, message] of cases) {
      const { dir } = await fakeUpgrade(
        root,
        `refuse-${name}`,
        BASE,
        undefined,
        (project) => editJson(path.join(project, "package.json"), change),
      );
      const run = upgrade(dir);
      assert.equal(run.status, status, `${name}: ${run.output}`);
      assert.match(run.output, message, name);
    }
    // No git repository at all
    const plain = path.join(root, "no-git", "app");
    await build(toConfig(BASE, "app"), plain);
    await editJson(path.join(plain, "package.json"), (json) => {
      json.betterTsStack.cliVersion = OLD;
    });
    const run = upgrade(plain, [], plain);
    assert.equal(run.status, 1, run.output);
    assert.match(run.output, /needs a git repository/);
  },
};

// The real baseline: the previous release run through npx by upgrade itself,
// from the build that BTS_UPGRADE_PACKAGE names
async function realBaseline(root, previous) {
  const parent = path.join(root, "real");
  await fs.mkdir(parent, { recursive: true });
  // A project called "after" must not occupy the new templates' directory.
  const made = npxOld(previous, parent, "after", BASE);
  assert.equal(made.status, 0, made.stdout + made.stderr);
  const dir = path.join(parent, "after");
  commitAll(dir);
  const run = upgrade(dir);
  assert.equal(run.status, 0, run.output);
  assert.match(
    run.output,
    new RegExp(
      `Making the project as ${previous.replace(/\./g, "\\.")} made it`,
    ),
  );
  const expected = path.join(root, "real-expected", "after");
  await build(toConfig(BASE, "after"), expected);
  await assertSameProject("real baseline", dir, expected, {
    ignoreLineEndings: true,
  });
}

// A monorepo from before packages/db: the schema moves there with the user's
// model, their migrations move too, and the result is what 2.6.0 makes
async function dbPackageMove(root, previous) {
  const stack = {
    ...BASE,
    framework: "nextjs",
    monorepo: true,
    apiFramework: "express",
    owner: "api",
    database: "prisma",
    useAuth: true,
  };
  const parent = path.join(root, "dbmove");
  await fs.mkdir(parent, { recursive: true });
  const made = npxOld(previous, parent, "app", stack);
  assert.equal(made.status, 0, made.stdout + made.stderr);
  const dir = path.join(parent, "app");
  const model = "\nmodel Note {\n  id   String @id\n  text String\n}\n";
  await fs.appendFile(path.join(dir, "apps/api/prisma/schema.prisma"), model);
  const migration =
    "apps/api/prisma/migrations/20261201000000_init/migration.sql";
  await fs.mkdir(path.dirname(path.join(dir, migration)), { recursive: true });
  await fs.writeFile(path.join(dir, migration), "CREATE TABLE note ();\n");
  commitAll(dir);

  const run = upgrade(dir);
  assert.equal(run.status, 0, run.output);
  assert.match(run.output, /Move, with your edits/);
  assert.doesNotMatch(run.output, /Conflicts/);
  const schema = "packages/db/prisma/schema.prisma";
  assert((await read(dir, schema)).endsWith(model), "the user's model moved");
  assert.equal(
    await read(dir, migration.replace("apps/api", "packages/db")),
    "CREATE TABLE note ();\n",
  );
  assert.equal(await exists(path.join(dir, "apps/api/prisma")), false);

  // The same project as 2.6.0 makes it, with the user's model
  const expected = path.join(root, "dbmove-expected", "app");
  await build(toConfig(stack, "app"), expected);
  await fs.appendFile(path.join(expected, schema), model);
  await fs.mkdir(path.join(expected, "packages/db/prisma/migrations"), {
    recursive: true,
  });
  await fs.cp(
    path.join(dir, "packages/db/prisma/migrations"),
    path.join(expected, "packages/db/prisma/migrations"),
    { recursive: true },
  );
  await assertSameProject("db package move", dir, expected, {
    ignoreLineEndings: true,
  });
}

// --- main ------------------------------------------------------------------

async function main() {
  const [matrixPath, frameworkArg] = process.argv.slice(2);
  if (!matrixPath) {
    throw new Error(
      "Usage: node scripts/test-upgrade.cjs <matrix.json> [framework]",
    );
  }
  const framework = frameworkArg && readFramework(frameworkArg);
  const matrix = JSON.parse(await fs.readFile(matrixPath, "utf-8"));
  const cases = matrix.cases.filter(
    (c) =>
      (process.env.FULL_MATRIX === "1" || c.sample) &&
      (!framework || c.config.framework === framework),
  );
  const previous = previousRelease();
  console.log(`Building ${previous} from its git tag`);
  process.env.BTS_UPGRADE_PACKAGE = packRelease(previous);

  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bts-upgrade-"));
  const failures = [];
  try {
    // One run first, so the parallel ones find the package in npx's cache
    await realBaseline(root, previous)
      .then(() => console.log(`real baseline (${previous}): ok`))
      .catch((error) => {
        failures.push(error);
        console.log(`FAIL real baseline: ${error.message.split("\n")[0]}`);
      });

    // Only a release from before packages/db has something to move
    if (
      (!framework || framework === "nextjs") &&
      compareVersions(previous, "2.6.0") < 0
    ) {
      await dbPackageMove(root, previous)
        .then(() => console.log("db package move: ok"))
        .catch((error) => {
          failures.push(error);
          console.log(`FAIL db package move: ${error.message.split("\n")[0]}`);
        });
    }

    console.log(
      `Upgrading ${cases.length} stacks from ${previous} to ${LOCAL}`,
    );
    const counts = { upgraded: 0, skipped: 0 };
    failures.push(
      ...(await pool(cases, async (matrixCase) => {
        counts[await checkMatrixCase(root, matrixCase, previous)]++;
        const done = counts.upgraded + counts.skipped;
        if (done % 25 === 0) console.log(`  ${done}/${cases.length}`);
      })),
    );
    console.log(
      `  ${counts.upgraded} upgraded, ${counts.skipped} that ${previous} could not make`,
    );

    for (const [name, scenario] of Object.entries(SCENARIOS)) {
      try {
        await scenario(root);
        console.log(`${name}: ok`);
      } catch (error) {
        failures.push(error);
        console.log(`FAIL ${name}: ${error.message.split("\n")[0]}`);
      }
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }

  if (failures.length > 0) {
    console.error(failures[0]);
    console.log(`${failures.length} failed`);
    process.exit(1);
  }
  console.log("All upgrade checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
