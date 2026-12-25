/**
 * The add command, in every situation a user can meet:
 *
 * 1. Matrix: each stack of matrix.json with one of its modules taken out (and
 *    with all of them taken out) is generated, the modules are added back,
 *    and the project must hold the files of the stack generated directly.
 * 2. Matrix, edited: the same with every file add would update edited first.
 *    The edits stay; the patch, applied to the files as generated, must give
 *    the stack generated directly.
 * 3. Detection: a single project without its stack record is read as a
 *    project we did not create: its framework, database, and package manager,
 *    and the modules it already has.
 * 4. Scenarios: a fresh clone without .env, changed values, a deleted file,
 *    a taken file name, CRLF files, a patch that conflicts, running twice,
 *    adding in two steps, a monorepo app folder, an old stack file.
 * 5. The real CLI: --dry-run, --help, the errors and exit codes.
 * 6. Projects other tools made (scripts/fixtures/foreign): every module that
 *    fits is added, their files are kept, and every import of the new files
 *    resolves to a file or a package of the project.
 *
 * Usage: node scripts/test-add.cjs <matrix.json> [framework]
 * Runs the sampled cases of matrix.json (FULL_MATRIX=1: all of them), only
 * those of framework when given. Make matrix.json with npm run test:templates.
 */
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { build } = require("../apps/cli/dist/builder");
const {
  applyAdd,
  applyAddRequest,
  planAdd,
  readProject,
} = require("../apps/cli/dist/add");
const { hasModule } = require("../apps/cli/dist/add/choices");
const {
  assertSameProject,
  canonical,
  envEntries,
  exists,
  listFiles,
  pool,
  read,
  stackOf,
  toConfig,
} = require("./add-helpers.cjs");
const { readFramework } = require("./lib.cjs");

const CLI = path.join(__dirname, "../apps/cli/dist/index.js");
// Where projects from 2.2.0 to 2.5.x kept the stack record
const LEGACY_STACK_FILE = "better-ts-stack.json";
// A line no template has, so it can be taken out again
const EDIT = "BTS_TEST_EDIT\n";

const FLAGS = [
  ["useDocker", "docker"],
  ["useRateLimit", "rate-limit"],
  ["useCi", "ci"],
  ["useAgents", "agents"],
  ["useVscode", "vscode"],
];

// --- helpers ---------------------------------------------------------------

async function addTo(dir, request) {
  const project = await readProject(dir);
  const result = applyAddRequest(project.choices, request);
  const plan = await planAdd(
    project.dir,
    project.projectName,
    project.choices,
    result.choices,
  );
  await applyAdd(project.dir, plan);
  return { plan, result };
}

// git apply as on Linux, whatever core.autocrlf says on this machine
function gitApply(dir, args) {
  return spawnSync("git", ["-c", "core.autocrlf=false", "apply", ...args], {
    cwd: dir,
    encoding: "utf-8",
  });
}

function runCli(args, cwd) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: "utf-8",
  });
}

// --- 1 and 2: every stack of the matrix ------------------------------------

// The stack without some of its modules, and the request that adds them back
function removals(stack) {
  const out = [];
  const hasPayments = stack.payments !== "none";
  const hasDatabase = stack.database !== "none";
  if (hasDatabase) {
    // Auth and payments may need the database, so they go with it
    out.push({
      label: "database",
      before: { ...stack, database: "none", useAuth: false, payments: "none" },
      request: {
        modules: [
          "database",
          ...(stack.useAuth ? ["auth"] : []),
          ...(hasPayments ? ["payments"] : []),
        ],
        database: stack.database,
        payments: hasPayments ? stack.payments : undefined,
      },
    });
  }
  if (stack.useAuth) {
    // Payments need auth, so they go with it
    out.push({
      label: hasPayments ? "auth+payments" : "auth",
      before: { ...stack, useAuth: false, payments: "none" },
      request: {
        modules: hasPayments ? ["auth", "payments"] : ["auth"],
        payments: hasPayments ? stack.payments : undefined,
      },
    });
  }
  if (hasPayments) {
    out.push({
      label: "payments",
      before: { ...stack, payments: "none" },
      request: { modules: ["payments"], payments: stack.payments },
    });
  }
  if (stack.ai !== "none") {
    out.push({
      label: "ai",
      before: { ...stack, ai: "none" },
      request: { modules: ["ai"], ai: stack.ai },
    });
  }
  for (const [flag, module] of FLAGS) {
    if (stack[flag]) {
      out.push({
        label: module,
        before: { ...stack, [flag]: false },
        request: { modules: [module] },
      });
    }
  }

  // Everything at once
  if (out.length > 1) {
    out.push({
      label: "all",
      before: {
        ...stack,
        database: "none",
        useAuth: false,
        payments: "none",
        ai: "none",
        ...Object.fromEntries(FLAGS.map(([flag]) => [flag, false])),
      },
      request: {
        modules: [...new Set(out.flatMap((item) => item.request.modules))],
        ai: stack.ai !== "none" ? stack.ai : undefined,
        payments: hasPayments ? stack.payments : undefined,
        database: hasDatabase ? stack.database : undefined,
      },
      isAll: true,
    });
  }
  return out;
}

async function checkMatrixCase(root, matrixCase) {
  const stack = stackOf(matrixCase.config);
  for (const removal of removals(stack)) {
    const label = `${matrixCase.name} +${removal.label}`;
    const dir = path.join(root, `${matrixCase.name}-${removal.label}`);
    const projectDir = path.join(dir, matrixCase.name);

    // The modules come back from the request alone
    assert.deepEqual(
      canonical(applyAddRequest(removal.before, removal.request).choices),
      canonical(stack),
      `${label}: choices`,
    );

    await build(toConfig(removal.before, matrixCase.name), projectDir);
    const { plan } = await addTo(projectDir, removal.request);
    assert.equal(plan.patchFile, undefined, `${label}: no patch`);
    assert.deepEqual(plan.skipped, [], `${label}: nothing skipped`);
    assert.deepEqual(plan.conflicts, [], `${label}: no conflicts`);
    await assertSameProject(label, projectDir, matrixCase.target);

    // Adding again changes nothing
    const again = applyAddRequest(stack, removal.request);
    assert.deepEqual(again.added, [], `${label}: added twice`);

    if (removal.isAll) await checkEdited(label, dir, removal, matrixCase);
    await fs.rm(dir, { recursive: true, force: true });
  }
}

// Every file add would update is edited first: the edits must stay, and the
// patch, applied to the files without the edits, must give the direct build
async function checkEdited(label, dir, removal, matrixCase) {
  label = `${label} edited`;
  const projectDir = path.join(dir, "edited", matrixCase.name);
  await build(toConfig(removal.before, matrixCase.name), projectDir);

  const project = await readProject(projectDir);
  const { choices } = applyAddRequest(project.choices, removal.request);
  const plan = await planAdd(
    projectDir,
    project.projectName,
    project.choices,
    choices,
  );
  const edited = plan.updated;
  for (const file of edited) {
    await fs.appendFile(path.join(projectDir, file), EDIT);
  }

  const editedPlan = await planAdd(
    projectDir,
    project.projectName,
    project.choices,
    choices,
  );
  // The TanStack Router plugin rewrites its route tree on the next dev or
  // build, so add leaves it alone instead of patching it
  const isRouteTree = (file) => file.endsWith("routeTree.gen.ts");
  assert.deepEqual(
    editedPlan.patched,
    edited.filter((file) => !isRouteTree(file)),
    `${label}: patched files`,
  );
  assert.deepEqual(
    editedPlan.skipped.map((skip) => skip.file),
    edited.filter(isRouteTree),
    `${label}: skipped files`,
  );
  await applyAdd(projectDir, editedPlan);
  for (const file of edited) {
    const text = await read(projectDir, file);
    assert(text.endsWith(EDIT), `${label}: ${file} kept the edit`);
    await fs.writeFile(
      path.join(projectDir, file),
      text.slice(0, -EDIT.length),
    );
  }
  for (const file of edited.filter(isRouteTree)) {
    await fs.copyFile(
      path.join(matrixCase.target, file),
      path.join(projectDir, file),
    );
  }
  if (editedPlan.patchFile) {
    const apply = gitApply(projectDir, [editedPlan.patchFile]);
    assert.equal(apply.status, 0, `${label}: git apply\n${apply.stderr}`);
    await fs.rm(path.join(projectDir, editedPlan.patchFile));
  }
  await assertSameProject(label, projectDir, matrixCase.target);
}

// --- 3: projects without their stack record --------------------------------

const ADD_MODULES = [
  "auth",
  "ai",
  "payments",
  "docker",
  "rate-limit",
  "ci",
  "agents",
  "vscode",
];

const LOCKFILES = {
  npm: "package-lock.json",
  pnpm: "pnpm-lock.yaml",
  bun: "bun.lock",
};

async function checkDetection(root, matrixCase) {
  const dir = path.join(root, `detect-${matrixCase.name}`);
  await fs.cp(matrixCase.target, dir, { recursive: true });
  const manifest = JSON.parse(await read(dir, "package.json"));
  delete manifest.betterTsStack;
  await fs.writeFile(
    path.join(dir, "package.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  // An installed project has its lockfile
  const lockfile = LOCKFILES[matrixCase.config.packageManager];
  await fs.writeFile(path.join(dir, lockfile), "");

  const project = await readProject(dir);
  const stack = stackOf(matrixCase.config);
  assert.equal(project.isOurs, false, `${matrixCase.name}: not ours`);
  for (const key of ["framework", "database", "packageManager"]) {
    assert.equal(
      project.choices[key],
      stack[key],
      `${matrixCase.name}: ${key}`,
    );
  }
  for (const module of ADD_MODULES) {
    assert.equal(
      Boolean(project.scan.existing[module]),
      hasModule(stack, module),
      `${matrixCase.name}: found ${module}`,
    );
  }
  await fs.rm(dir, { recursive: true, force: true });
}

// --- 4: scenarios ----------------------------------------------------------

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

// A project with stack "before", and the direct build of "after" to compare
async function pair(root, name, before, after) {
  const dir = path.join(root, name, "app");
  const expected = path.join(root, name, "expected", "app");
  await build(toConfig(before, "app"), dir);
  await build(toConfig(after, "app"), expected);
  return { dir, expected };
}

const SCENARIOS = {
  // .env is not committed: a fresh clone has none, and add creates it whole
  async freshClone(root) {
    const { dir, expected } = await pair(root, "fresh-clone", BASE, {
      ...BASE,
      useAuth: true,
    });
    await fs.rm(path.join(dir, ".env"));
    const { plan } = await addTo(dir, { modules: ["auth"] });
    assert(plan.created.includes(".env"), "fresh clone: .env created");
    await assertSameProject("fresh clone", dir, expected);
  },

  // Values the user set in .env and package.json stay; npm's sorted
  // dependencies get the new ones in order
  async changedValues(root) {
    const { dir } = await pair(root, "changed-values", BASE, BASE);
    await fs.writeFile(
      path.join(dir, ".env"),
      (await read(dir, ".env")).replace(
        /^DATABASE_URL=.*$/m,
        "DATABASE_URL=postgresql://me@db/mine",
      ) + "MY_KEY=1",
    );
    const manifest = JSON.parse(await read(dir, "package.json"));
    manifest.dependencies.express = "5.0.0";
    manifest.dependencies.zod = "^4.0.0";
    manifest.scripts.dev = "my dev";
    manifest.scripts.mine = "echo mine";
    manifest.dependencies = Object.fromEntries(
      Object.entries(manifest.dependencies).sort(([a], [b]) =>
        a < b ? -1 : 1,
      ),
    );
    await fs.writeFile(
      path.join(dir, "package.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );

    const { plan } = await addTo(dir, { modules: ["auth"] });
    assert.deepEqual(plan.conflicts, [], "changed values: no conflicts");
    const env = envEntries(await read(dir, ".env"));
    assert.equal(env.DATABASE_URL, "postgresql://me@db/mine");
    assert.equal(env.MY_KEY, "1");
    assert.ok(env.BETTER_AUTH_SECRET, "changed values: new key");
    const after = JSON.parse(await read(dir, "package.json"));
    assert.equal(after.dependencies.express, "5.0.0");
    assert.equal(after.dependencies.zod, "^4.0.0");
    assert.equal(after.scripts.dev, "my dev");
    assert.equal(after.scripts.mine, "echo mine");
    assert.ok(after.dependencies["better-auth"], "changed values: new dep");
    const names = Object.keys(after.dependencies);
    assert.deepEqual(names, [...names].sort(), "changed values: still sorted");
  },

  // A file the user deleted is not brought back
  async deletedFile(root) {
    const { dir } = await pair(root, "deleted", BASE, BASE);
    await fs.rm(path.join(dir, "README.md"));
    const { plan } = await addTo(dir, { modules: ["auth"] });
    assert.deepEqual(
      plan.skipped.map((s) => s.file),
      ["README.md"],
      "deleted: skipped",
    );
    assert.equal(await exists(path.join(dir, "README.md")), false);
  },

  // A new file whose name is taken is asked about: kept, or replaced
  async takenName(root) {
    const { dir, expected } = await pair(root, "taken", BASE, {
      ...BASE,
      useAuth: true,
    });
    await fs.mkdir(path.join(dir, "src/lib"), { recursive: true });
    await fs.writeFile(path.join(dir, "src/lib/auth.ts"), "// mine\n");
    const project = await readProject(dir);
    const { choices } = applyAddRequest(project.choices, { modules: ["auth"] });
    const plan = await planAdd(dir, "app", project.choices, choices);
    assert.deepEqual(
      plan.asks.map((ask) => ask.file),
      ["src/lib/auth.ts"],
      "taken: asked",
    );
    await applyAdd(dir, plan, []);
    assert.equal(await read(dir, "src/lib/auth.ts"), "// mine\n");
    await fs.writeFile(path.join(dir, "src/lib/auth.ts"), plan.asks[0].content);
    await assertSameProject("taken", dir, expected);
  },

  // Git on Windows may check files out with CRLF: they still count as
  // unchanged
  async crlfCheckout(root) {
    const { dir, expected } = await pair(root, "crlf", BASE, {
      ...BASE,
      useAuth: true,
    });
    const setLineEndings = async (target, eol) => {
      for (const file of await listFiles(target)) {
        const text = await read(target, file);
        await fs.writeFile(
          path.join(target, file),
          text.replace(/\r?\n/g, eol),
        );
      }
    };
    await setLineEndings(dir, "\r\n");
    const { plan } = await addTo(dir, { modules: ["auth"] });
    assert.equal(plan.patchFile, undefined, "crlf: no patch");
    assert(plan.updated.includes("src/index.ts"), "crlf: updated");
    // Some templates are CRLF in a Windows checkout of this repository
    await setLineEndings(dir, "\n");
    await setLineEndings(expected, "\n");
    await assertSameProject("crlf", dir, expected);
  },

  // An edit next to a changed line: the patch does not apply, --reject
  // leaves the hunk in a .rej file, and the user's file keeps its edit
  async conflictingEdit(root) {
    const { dir } = await pair(root, "conflict", BASE, BASE);
    const entry = path.join(dir, "src/index.ts");
    const text = await fs.readFile(entry, "utf-8");
    const edited = text.replace(
      'import { env } from "./env";',
      'import { env } from "./my-env";',
    );
    assert.notEqual(edited, text, "conflict: the edit applies");
    await fs.writeFile(entry, edited);

    const { plan } = await addTo(dir, { modules: ["auth"] });
    assert(plan.patched.includes("src/index.ts"), "conflict: patched");
    assert.equal(await fs.readFile(entry, "utf-8"), edited);
    assert.notEqual(gitApply(dir, ["--check", plan.patchFile]).status, 0);
    gitApply(dir, ["--reject", plan.patchFile]);
    assert(await exists(`${entry}.rej`), "conflict: .rej written");
    assert(
      (await fs.readFile(entry, "utf-8")).includes("./my-env"),
      "conflict: edit kept",
    );
  },

  // Two runs: the second patch does not overwrite the first
  async patchNameTaken(root) {
    const { dir } = await pair(root, "patch-name", BASE, BASE);
    await fs.appendFile(path.join(dir, "src/index.ts"), EDIT);
    await fs.appendFile(path.join(dir, "README.md"), EDIT);
    const first = await addTo(dir, { modules: ["auth"] });
    assert.equal(first.plan.patchFile, "better-ts-stack-add.patch");
    const second = await addTo(dir, { modules: ["docker"] });
    assert.equal(second.plan.patchFile, "better-ts-stack-add-2.patch");
    assert.match(
      await read(dir, second.plan.patchFile),
      /git apply better-ts-stack-add-2\.patch/,
    );
    assert(
      (await read(dir, first.plan.patchFile)).includes("src/index.ts"),
      "patch name: first kept",
    );
  },

  // Modules in several runs give the same project as all at once
  async severalRuns(root) {
    const { dir, expected } = await pair(root, "several-runs", BASE, {
      ...BASE,
      useAuth: true,
      payments: "stripe",
      useDocker: true,
    });
    await addTo(dir, { modules: ["auth"] });
    await addTo(dir, { modules: ["docker"] });
    const { plan } = await addTo(dir, {
      modules: ["payments"],
      payments: "stripe",
    });
    assert.equal(plan.patchFile, undefined, "several runs: no patch");
    await assertSameProject("several runs", dir, expected);
  },

  // Run from an app folder, add works on the whole monorepo
  async monorepoAppFolder(root) {
    const mono = {
      ...BASE,
      framework: "nextjs",
      monorepo: true,
      apiFramework: "express",
      owner: "api",
    };
    const { dir, expected } = await pair(root, "mono-app", mono, {
      ...mono,
      useAuth: true,
    });
    // The record is in the root package.json only
    const web = JSON.parse(await read(dir, "apps/web/package.json"));
    assert.equal(web.betterTsStack, undefined, "mono app: no app record");
    const project = await readProject(path.join(dir, "apps/web"));
    assert.equal(project.dir, dir, "mono app: root found");
    assert.equal(project.isOurs, true, "mono app: ours");
    const run = runCli(
      ["add", "auth", "--yes", "--no-install"],
      path.join(dir, "apps/web"),
    );
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /npm run db:generate/);
    assert.match(run.stdout, /npm run db:migrate/);
    await assertSameProject("mono app", dir, expected);
  },

  // Projects from 2.2.0 to 2.5.x keep the record in better-ts-stack.json
  // (from 2.2.0 without ai and payments): it moves into package.json, with
  // the version the project was made with
  async oldStackFile(root) {
    const { dir, expected } = await pair(root, "old-stack", BASE, {
      ...BASE,
      ai: "vercel",
    });
    const manifest = JSON.parse(await read(dir, "package.json"));
    const stack = { ...manifest.betterTsStack, cliVersion: "2.2.0" };
    delete stack.ai;
    delete stack.payments;
    delete manifest.betterTsStack;
    await fs.writeFile(
      path.join(dir, "package.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );
    await fs.writeFile(
      path.join(dir, LEGACY_STACK_FILE),
      JSON.stringify(stack),
    );
    const { plan } = await addTo(dir, { modules: ["ai"], ai: "vercel" });
    assert.deepEqual(plan.removed, [LEGACY_STACK_FILE], "old stack: moved");
    const after = JSON.parse(await read(dir, "package.json"));
    assert.equal(after.betterTsStack.cliVersion, "2.2.0", "old stack: version");
    after.betterTsStack.cliVersion = JSON.parse(
      await read(expected, "package.json"),
    ).betterTsStack.cliVersion;
    await fs.writeFile(
      path.join(dir, "package.json"),
      JSON.stringify(after, null, 2) + "\n",
    );
    await assertSameProject("old stack file", dir, expected);
  },

  // Modules a stack cannot take stop with an error
  async errors() {
    const mono = {
      ...BASE,
      framework: "nextjs",
      monorepo: true,
      apiFramework: "express",
    };
    const cases = [
      [
        { ...BASE, framework: "nextjs", database: "none" },
        { modules: ["auth"] },
        /needs a database\. Choose one with --database: better-ts-stack add auth --database prisma/,
      ],
      [
        { ...BASE, framework: "tanstack" },
        { modules: ["rate-limit"] },
        /Express and NestJS/,
      ],
      [
        { ...BASE, database: "none", useAuth: true },
        { modules: ["payments"], payments: "polar" },
        /Payments need a database/,
      ],
      [
        BASE,
        { modules: ["database"], database: "mongoose" },
        /already uses prisma/,
      ],
      [
        { ...mono, owner: "web", database: "none" },
        { modules: ["auth"] },
        /owns users and data/,
      ],
      [
        { ...BASE, ai: "vercel" },
        { modules: ["ai"], ai: "tanstack" },
        /already has AI chat with vercel/,
      ],
      [
        { ...BASE, useAuth: true, payments: "polar" },
        { modules: ["payments"], payments: "stripe" },
        /already has payments with polar/,
      ],
    ];
    for (const [stack, request, message] of cases) {
      assert.throws(() => applyAddRequest(stack, request), message);
    }
    // A project on another database library cannot store our users, and
    // gets no second library
    for (const modules of [["auth"], ["database"]]) {
      assert.throws(
        () =>
          applyAddRequest(
            { ...BASE, database: "none" },
            { modules, database: "prisma" },
            "typeorm",
          ),
        /uses typeorm/,
      );
    }
    // Payments bring auth, and auth brings the database named
    const none = { ...BASE, framework: "nextjs", database: "none" };
    const withAll = applyAddRequest(none, {
      modules: ["payments"],
      payments: "stripe",
      database: "drizzle",
    });
    assert.deepEqual(withAll.added, ["database", "auth", "payments"]);
    assert.equal(withAll.choices.database, "drizzle");
    assert.deepEqual(
      applyAddRequest(BASE, { modules: ["payments"], payments: "stripe" })
        .added,
      ["auth", "payments"],
    );
    // Auth without a database works where an api runs it
    for (const stack of [
      { ...BASE, database: "none" },
      { ...mono, owner: "api", database: "none" },
    ]) {
      assert.deepEqual(applyAddRequest(stack, { modules: ["auth"] }).added, [
        "auth",
      ]);
    }
  },
};

// --- 5: the real CLI -------------------------------------------------------

async function checkCli(root) {
  const { dir } = await pair(root, "cli", BASE, BASE);
  const snapshot = async () =>
    Promise.all(
      (await listFiles(dir)).map(async (file) => [file, await read(dir, file)]),
    );
  const before = await snapshot();

  const help = runCli(["add", "--help"], root);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /better-ts-stack add \[module\.\.\.\]/);

  const dry = runCli(["add", "auth", "--cwd", dir, "--yes", "--dry-run"], root);
  assert.equal(dry.status, 0, dry.stdout + dry.stderr);
  assert.match(dry.stdout, /src\/lib\/auth\.ts/);
  assert.match(dry.stdout, /Dry run/);
  assert.deepEqual(await snapshot(), before, "cli: --dry-run wrote nothing");

  const failures = [
    [["redis", "--yes"], /"redis" cannot be added/],
    [["database", "--database", "none", "--yes"], /Invalid value "none"/],
    [["--yes"], /Name the modules to add/],
    [["ai", "--yes"], /--ai vercel or --ai tanstack/],
    [["payments", "--yes"], /--payments polar or --payments stripe/],
    [["auth", "--ai", "none", "--yes"], /Invalid value "none"/],
    // Without a terminal nobody can answer the prompts
    [[], /interactive terminal/],
  ];
  for (const [args, message] of failures) {
    const run = runCli(["add", ...args, "--cwd", dir], root);
    assert.equal(run.status, 1, `cli add ${args.join(" ")}: exit code`);
    assert.match(run.stdout + run.stderr, message, `cli add ${args.join(" ")}`);
  }
  for (const [cwd, message] of [
    [path.join(root, "missing"), /does not exist/],
    [root, /No project found/],
  ]) {
    const run = runCli(["add", "auth", "--cwd", cwd, "--yes"], root);
    assert.equal(run.status, 1, `cli --cwd ${cwd}: exit code`);
    assert.match(run.stdout + run.stderr, message);
  }
  assert.deepEqual(await snapshot(), before, "cli: errors wrote nothing");

  // A file the user edited: the next steps say how to apply the patch
  await fs.appendFile(path.join(dir, "src/index.ts"), EDIT);
  const run = runCli(
    ["add", "auth", "docker", "--cwd", dir, "--yes", "--no-install"],
    root,
  );
  assert.equal(run.status, 0, run.stdout + run.stderr);
  for (const step of [
    /git apply better-ts-stack-add\.patch/,
    /npm install/,
    /prisma:migrate/,
    /docker:up/,
  ]) {
    assert.match(run.stdout, step, "cli: next steps");
  }
  assert(await exists(path.join(dir, "Dockerfile")), "cli: files written");

  const again = runCli(["add", "auth", "--cwd", dir, "--yes"], root);
  assert.equal(again.status, 0);
  assert.match(again.stdout, /already has auth/);
  assert.match(again.stdout, /Nothing to add/);
}

// --- 6: projects other tools made ------------------------------------------

const FOREIGN = path.join(__dirname, "fixtures/foreign");
const FOREIGN_ADDS = {
  express: {
    modules: ADD_MODULES,
    ai: "vercel",
    payments: "stripe",
  },
  nextjs: {
    modules: ["auth", "ai", "payments", "docker", "ci", "agents", "vscode"],
    ai: "vercel",
    payments: "stripe",
  },
  // A project without a database gets one with auth
  nestjs: {
    modules: [
      "database",
      "auth",
      "ai",
      "docker",
      "rate-limit",
      "ci",
      "agents",
      "vscode",
    ],
    ai: "tanstack",
    database: "drizzle",
  },
  tanstack: {
    modules: ["auth", "ai", "payments", "docker", "ci", "agents", "vscode"],
    ai: "tanstack",
    payments: "polar",
  },
};
// Their tsconfig alias, as the fixtures set it
const FOREIGN_ALIASES = { nextjs: "@/", tanstack: "@/" };
const CODE = /\.(ts|tsx|mts|js|mjs)$/;

async function resolvesTo(dir, from, specifier, alias) {
  let base;
  if (specifier.startsWith(".")) {
    base = path.join(dir, path.dirname(from), specifier);
  } else if (alias && specifier.startsWith(alias)) {
    base = path.join(dir, "src", specifier.slice(alias.length));
  } else {
    return undefined;
  }
  base = base.replace(/\.js$/, "");
  for (const suffix of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (await exists(base + suffix)) return true;
  }
  return false;
}

async function checkForeign(root, framework) {
  const dir = path.join(root, `foreign-${framework}`);
  await fs.cp(path.join(FOREIGN, framework), dir, { recursive: true });
  for (const name of ["env", "gitignore"]) {
    if (await exists(path.join(dir, name))) {
      await fs.rename(path.join(dir, name), path.join(dir, `.${name}`));
    }
  }
  const original = new Map();
  for (const file of await listFiles(dir)) {
    original.set(file, await read(dir, file));
  }

  const project = await readProject(dir);
  assert.equal(project.isOurs, false, `${framework}: not ours`);
  assert.equal(project.choices.framework, framework, `${framework}: framework`);
  const request = FOREIGN_ADDS[framework];
  const { choices, added } = applyAddRequest(
    project.choices,
    request,
    project.scan.otherDatabase,
  );
  assert.deepEqual(added, request.modules, `${framework}: added`);
  const plan = await planAdd(
    dir,
    project.projectName,
    project.choices,
    choices,
    { layout: project.layout },
  );
  assert.deepEqual(plan.asks, [], `${framework}: nothing to ask`);
  assert.deepEqual(plan.replaced, [], `${framework}: nothing replaced`);
  assert.ok(plan.guideFile, `${framework}: guide written`);
  await applyAdd(dir, plan);

  // Their files: only package.json, .env, and what was appended to changed
  const allowed = new Set([...plan.merged, ...plan.appended]);
  for (const [file, content] of original) {
    if (allowed.has(file)) continue;
    assert.equal(await read(dir, file), content, `${framework}: kept ${file}`);
  }
  for (const file of plan.appended) {
    assert.ok(
      (await read(dir, file)).startsWith(original.get(file).trimEnd()),
      `${framework}: ${file} appended to`,
    );
  }

  // Every import of the new files resolves
  const manifest = JSON.parse(await read(dir, "package.json"));
  const packages = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
  };
  const builtins = require("node:module").builtinModules;
  // Import and export statements at the start of a line, not comments
  const pattern =
    /^\s*(?:import|export)\s[^;'"]*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm;
  for (const file of plan.created.filter((f) => CODE.test(f))) {
    for (const [, from, bare] of (await read(dir, file)).matchAll(pattern)) {
      const specifier = from ?? bare;
      // The Prisma client exists once prisma generate has run
      if (/\/generated\//.test(specifier)) continue;
      const local = await resolvesTo(
        dir,
        file,
        specifier,
        FOREIGN_ALIASES[framework],
      );
      if (local !== undefined) {
        assert.ok(local, `${framework}: ${file} imports ${specifier}`);
        continue;
      }
      if (specifier.startsWith("node:") || /\?url$/.test(specifier)) continue;
      const parts = specifier.split("/");
      const name = specifier.startsWith("@")
        ? parts.slice(0, 2).join("/")
        : parts[0];
      if (builtins.includes(name)) continue;
      assert.ok(packages[name], `${framework}: ${file} needs package ${name}`);
    }
  }

  const schema = path.join(dir, "prisma/schema.prisma");
  if (await exists(schema)) {
    assert.match(await read(dir, "prisma/schema.prisma"), /model User \{/);
  }
  const env = envEntries(await read(dir, ".env"));
  assert.ok(env.BETTER_AUTH_SECRET, `${framework}: auth keys in .env`);
  const guide = await read(dir, plan.guideFile);
  if (framework === "tanstack") assert.match(guide, /queryClient/);
}

// --- main ------------------------------------------------------------------

async function main() {
  const [matrixPath, frameworkArg] = process.argv.slice(2);
  if (!matrixPath) {
    throw new Error(
      "Usage: node scripts/test-add.cjs <matrix.json> [framework]",
    );
  }
  const framework = frameworkArg && readFramework(frameworkArg);
  const matrix = JSON.parse(await fs.readFile(matrixPath, "utf-8"));
  const cases = matrix.cases.filter(
    (c) =>
      (process.env.FULL_MATRIX === "1" || c.sample) &&
      (!framework || c.config.framework === framework),
  );

  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bts-add-"));
  const failures = [];
  try {
    console.log(`Adding modules back to ${cases.length} stacks`);
    let done = 0;
    failures.push(
      ...(await pool(cases, async (matrixCase) => {
        await checkMatrixCase(root, matrixCase);
        if (++done % 25 === 0) console.log(`  ${done}/${cases.length}`);
      })),
    );

    const singles = cases.filter((c) => !c.config.monorepo);
    console.log(`Reading ${singles.length} stacks without their record`);
    failures.push(...(await pool(singles, (c) => checkDetection(root, c))));

    for (const [name, scenario] of Object.entries(SCENARIOS)) {
      try {
        await scenario(root);
        console.log(`${name}: ok`);
      } catch (error) {
        failures.push(error);
        console.log(`FAIL ${name}: ${error.message.split("\n")[0]}`);
      }
    }

    try {
      await checkCli(root);
      console.log("cli: ok");
    } catch (error) {
      failures.push(error);
      console.log(`FAIL cli: ${error.message.split("\n")[0]}`);
    }

    for (const name of Object.keys(FOREIGN_ADDS)) {
      if (framework && name !== framework) continue;
      try {
        await checkForeign(root, name);
        console.log(`foreign ${name}: ok`);
      } catch (error) {
        failures.push(error);
        console.log(`FAIL foreign ${name}: ${error.message.split("\n")[0]}`);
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
  console.log("All add checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
