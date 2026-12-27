/** Generate every supported combination into [output-dir] (default: a new temp dir). */
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs/promises");
const { existsSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { build, planBuild } = require("../apps/cli/dist/builder");
const { FRAMEWORKS } = require("./lib.cjs");
const { markSamples } = require("./samples.cjs");

const BACKEND_ENTRY_FILES = {
  express: "dist/index.js",
  nestjs: "dist/main.js",
};

const AI_BY_PACKAGE_MANAGER = {
  npm: "none",
  pnpm: "vercel",
  bun: "tanstack",
};

// --dry-run must list exactly the files a build writes
async function assertPlanMatchesBuild(config, target) {
  const plan = await planBuild(config, target);
  const entries = await fs.readdir(target, {
    recursive: true,
    withFileTypes: true,
  });
  const written = entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path
        .relative(target, path.join(entry.parentPath, entry.name))
        .replaceAll(path.sep, "/"),
    );
  assert.deepEqual(
    [...plan.files].sort(),
    written.sort(),
    `${config.projectName}: --dry-run files`,
  );
}

// The website's stack builder keeps its own copy of the CLI's rules and file
// lists: it must offer every case unchanged, list exactly the files the CLI
// wrote, and count the same number of cases
async function assertBuilderMatches(cases) {
  const { require: requireTs } = require("tsx/cjs/api");
  const stack = requireTs("../apps/web/lib/stack.ts", __filename);
  const { parseCliArgs } = require("../apps/cli/dist/args");
  for (const name of ["add", "doctor", "upgrade", "my-app"]) {
    const command = stack.buildArgs(stack.DEFAULT_CHOICES, name);
    const args = parseCliArgs(command.join(" ").split(" ").slice(1));
    assert.equal(path.basename(args.projectPath), name);
  }
  for (const name of ["con", "prn", "aux", "nul", "com1", "lpt9"]) {
    assert.equal(stack.isValidProjectName(name), false);
    assert.equal(
      stack.fromSearchParams({ name }).projectName,
      stack.PROJECT_NAME,
    );
  }
  assert.equal(stack.countMatrixCases(), cases.length, "builder case count");
  for (const { name, target, config } of cases) {
    const choices = {
      framework: config.framework,
      database: config.database,
      packageManager: config.packageManager,
      ai: config.ai,
      payments: config.payments,
      monorepo: Boolean(config.monorepo),
      apiFramework: config.monorepo
        ? config.apiFramework
        : stack.DEFAULT_CHOICES.apiFramework,
      owner: config.owner ?? "web",
      useAuth: config.useAuth,
      useDocker: config.useDocker,
      useRateLimit: config.useRateLimit,
      useCi: config.useCi,
      useAgents: config.useAgents,
      useVscode: config.useVscode,
    };
    assert.deepEqual(
      stack.normalizeChoices(choices),
      choices,
      `${name}: builder choices`,
    );
    const entries = await fs.readdir(target, {
      recursive: true,
      withFileTypes: true,
    });
    const written = entries
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path
          .relative(target, path.join(entry.parentPath, entry.name))
          .replaceAll(path.sep, "/"),
      );
    assert.deepEqual(
      stack
        .listProjectFiles(choices)
        .map((file) => file.path)
        .sort(),
      written.sort(),
      `${name}: builder files`,
    );
  }
}

async function main() {
  const root = process.argv[2]
    ? path.resolve(process.argv[2])
    : await fs.mkdtemp(path.join(os.tmpdir(), "better-ts-stack-"));
  const cases = [];
  for (const framework of FRAMEWORKS) {
    for (const database of ["none", "prisma", "drizzle", "mongoose"]) {
      for (const useAuth of [false, true]) {
        if (
          (framework === "nextjs" || framework === "tanstack") &&
          database === "none" &&
          useAuth
        )
          continue;
        // Rate limiting is offered for the backends only
        const rateLimitChoices = BACKEND_ENTRY_FILES[framework]
          ? [false, true]
          : [false];
        for (const useRateLimit of rateLimitChoices)
          for (const packageManager of ["npm", "pnpm", "bun"]) {
            for (const useDocker of [false, true])
              // check-matrix and smoke-matrix run the npm local cases, so those
              // get every AI choice; Docker builds the others with one SDK each
              for (const ai of packageManager === "npm" && !useDocker
                ? ["none", "vercel", "tanstack"]
                : [AI_BY_PACKAGE_MANAGER[packageManager]])
                // Payments need auth and a database
                for (const payments of useAuth && database !== "none"
                  ? ["none", "polar", "stripe"]
                  : ["none"]) {
                  const name = `${framework}-${database}-${useAuth ? "auth" : "plain"}${useRateLimit ? "-ratelimit" : ""}${ai === "none" ? "" : `-ai-${ai}`}${payments === "none" ? "" : `-pay-${payments}`}-${packageManager}-${useDocker ? "docker" : "local"}`;
                  const target = path.join(root, name);
                  const config = {
                    projectName: name,
                    framework,
                    applicationType: BACKEND_ENTRY_FILES[framework]
                      ? "backend"
                      : "fullstack",
                    database,
                    useAuth,
                    ai,
                    payments,
                    useRateLimit,
                    useDocker,
                    useCi: !useDocker,
                    useAgents: useDocker,
                    useVscode: useDocker,
                    packageManager,
                    initGit: false,
                    installDeps: false,
                  };
                  await build(config, target);
                  await assertPlanMatchesBuild(config, target);
                  if (useDocker && database !== "none") {
                    const compose = await fs.readFile(
                      path.join(target, "docker-compose.yml"),
                      "utf8",
                    );
                    // The local database credentials must stay on this machine
                    assert.match(
                      compose,
                      /- "127\.0\.0\.1:(5432:5432|27017:27017)"/,
                      `${name}: database port`,
                    );
                  }
                  if (useAuth && database === "drizzle") {
                    const dir = {
                      nextjs: "lib",
                      nestjs: "src/database",
                    }[framework];
                    const schema = await fs.readFile(
                      path.join(target, dir ?? "src/lib", "schema.ts"),
                      "utf8",
                    );
                    for (const index of [
                      "session_user_id_idx",
                      "account_user_id_idx",
                      "verification_identifier_idx",
                    ])
                      assert(schema.includes(index), `${name}: ${index}`);
                  }
                  const files = await fs.readdir(target, { recursive: true });
                  assert(!files.some((file) => file.endsWith(".hbs")), name);
                  assert(files.includes(".gitignore"), name);
                  assert(files.includes("README.md"), name);
                  assert(!files.includes("better-ts-stack.json"), name);
                  const { betterTsStack: stack } = JSON.parse(
                    await fs.readFile(path.join(target, "package.json")),
                  );
                  assert.deepEqual(
                    [
                      stack.framework,
                      stack.database,
                      stack.packageManager,
                      stack.auth,
                      stack.ai,
                      stack.payments,
                      stack.docker,
                    ],
                    [
                      framework,
                      database,
                      packageManager,
                      useAuth,
                      ai,
                      payments,
                      useDocker,
                    ],
                    `${name}: betterTsStack`,
                  );
                  assert.equal(
                    files.some((file) => file.endsWith("ci.yml")),
                    config.useCi,
                    `${name}: ci.yml`,
                  );
                  assert.equal(
                    files.includes("AGENTS.md"),
                    config.useAgents,
                    `${name}: AGENTS.md`,
                  );
                  if (config.useAgents) {
                    const agents = await fs.readFile(
                      path.join(target, "AGENTS.md"),
                      "utf8",
                    );
                    // Every condition rendered, and none left a run of blank lines
                    assert(
                      !agents.includes("{{") && !agents.includes("\n\n\n"),
                      `${name}: AGENTS.md`,
                    );
                  }
                  const manifest = JSON.parse(
                    await fs.readFile(path.join(target, "package.json")),
                  );
                  for (const version of Object.values({
                    ...manifest.dependencies,
                    ...manifest.devDependencies,
                  })) {
                    // A caret range on an exact version; prereleases such as
                    // Nitro's 3.0.x-beta are allowed
                    assert(
                      /^\^?\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(version),
                      `${name}: ${version}`,
                    );
                  }
                  assert(
                    !JSON.stringify(manifest.scripts).includes("{{"),
                    name,
                  );
                  if (BACKEND_ENTRY_FILES[framework])
                    assert.equal(
                      manifest.scripts.start,
                      `cross-env NODE_ENV=production ${packageManager === "bun" ? "bun" : "node"} ${BACKEND_ENTRY_FILES[framework]}`,
                    );
                  // pnpm 11+ ignores package.json "pnpm" and needs build approvals
                  assert(!manifest.pnpm, `${name}: package.json pnpm field`);
                  assert.equal(
                    files.includes("pnpm-workspace.yaml"),
                    packageManager === "pnpm",
                    `${name}: pnpm-workspace.yaml`,
                  );
                  // NODE_ENV comes from the scripts, so .env must not pin it
                  const env = await fs.readFile(
                    path.join(target, ".env"),
                    "utf8",
                  );
                  assert(!/^NODE_ENV=/m.test(env), `${name}: NODE_ENV in .env`);
                  // The provider's keys are listed for the user to fill in
                  assert.equal(
                    /^STRIPE_SECRET_KEY=/m.test(env),
                    payments === "stripe",
                    `${name}: STRIPE_SECRET_KEY`,
                  );
                  assert.equal(
                    /^POLAR_ACCESS_TOKEN=/m.test(env),
                    payments === "polar",
                    `${name}: POLAR_ACCESS_TOKEN`,
                  );
                  cases.push({ name, target, config });
                }
          }
      }
    }
  }
  cases.push(...(await generateMonorepos(root)));
  await checkCliDefaults(root);
  await assertBuilderMatches(cases);
  markSamples(cases);
  const report = { root, cases };
  await fs.writeFile(
    path.join(root, "matrix.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(
    `Generated and checked ${cases.length} combinations, ${cases.filter((c) => c.sample).length} of them sampled for the slow checks (FULL_MATRIX=1 runs all). Matrix: ${path.join(root, "matrix.json")}`,
  );
}

// The cases above call build() directly; this runs the real CLI with --yes, so
// argument parsing, the defaults, and the prompts' checks are covered too
async function checkCliDefaults(root) {
  const cli = path.join(__dirname, "../apps/cli/dist/index.js");
  const dir = path.join(root, "cli-defaults");
  await fs.mkdir(dir, { recursive: true });
  const runs = [
    ...FRAMEWORKS.map((framework) => [framework, ["--framework", framework]]),
    ["monorepo", ["--monorepo"]],
    // Auth without a database: in memory on its own, in the api in a monorepo
    ["express-auth", ["--framework", "express", "--auth"]],
    ["monorepo-auth", ["--monorepo", "--auth"]],
  ];
  for (const [name, flags] of runs) {
    const r = spawnSync(
      process.execPath,
      [cli, name, ...flags, "--no-git", "--no-install", "--yes"],
      { cwd: dir, encoding: "utf8" },
    );
    assert.equal(r.status, 0, `--yes ${name} failed:\n${r.stdout}${r.stderr}`);
    const manifest = JSON.parse(
      await fs.readFile(path.join(dir, name, "package.json")),
    );
    assert(manifest.betterTsStack, `--yes ${name}: betterTsStack`);
  }
  // A wrong combination still fails with a message, not a crash
  const bad = spawnSync(
    process.execPath,
    [cli, "bad", "--api", "express", "--no-git", "--no-install", "--yes"],
    { cwd: dir, encoding: "utf8" },
  );
  assert.equal(bad.status, 1);
  assert.match(bad.stdout + bad.stderr, /Add --monorepo/);
  const emptyPath = spawnSync(
    process.execPath,
    [cli, "", "--yes", "--dry-run"],
    { cwd: dir, encoding: "utf8" },
  );
  assert.equal(emptyPath.status, 1);
  assert.match(emptyPath.stderr, /Project name is required/);
}
// Monorepo layouts. Auth in the api runs without a database (Better Auth's
// memory store), so check-monorepo.cjs can sign up without PostgreSQL; the
// cases with a database only build
const MONOREPO_LAYOUTS = [
  // The web app on its own owns everything
  {
    layout: "solo",
    api: false,
    useAuth: false,
    owner: "web",
    database: "none",
  },
  {
    layout: "plain",
    api: true,
    useAuth: false,
    owner: "web",
    database: "none",
  },
  {
    layout: "dataapi",
    api: true,
    useAuth: false,
    owner: "api",
    database: "drizzle",
  },
  // Without a database, auth has to run in the api
  {
    layout: "authapi",
    api: true,
    useAuth: true,
    owner: "api",
    database: "none",
  },
  {
    layout: "authweb",
    api: true,
    useAuth: true,
    owner: "web",
    database: "drizzle",
  },
  // The payments plugin runs in the owner; the web app only adds the client
  {
    layout: "payapi",
    api: true,
    useAuth: true,
    owner: "api",
    database: "drizzle",
    payments: "stripe",
  },
  // Mongoose in packages/db, owned by the api and by the web app
  {
    layout: "mongoapi",
    api: true,
    useAuth: true,
    owner: "api",
    database: "mongoose",
  },
  {
    layout: "mongoweb",
    api: true,
    useAuth: true,
    owner: "web",
    database: "mongoose",
  },
  // Prisma in packages/db, owned by the api (NestJS keeps its own provider)
  {
    layout: "prismaapi",
    api: true,
    useAuth: true,
    owner: "api",
    database: "prisma",
  },
  {
    layout: "payweb",
    api: true,
    useAuth: true,
    owner: "web",
    database: "prisma",
    payments: "polar",
  },
];

async function generateMonorepos(root) {
  const cases = [];
  let index = 0;
  for (const framework of ["nextjs", "tanstack"])
    for (const layout of MONOREPO_LAYOUTS)
      for (const apiFramework of layout.api
        ? ["express", "nestjs"]
        : ["none"]) {
        const { useAuth, owner, database, payments = "none" } = layout;
        // Each package manager and AI SDK comes around in turn
        const packageManager = ["npm", "pnpm", "bun"][index % 3];
        const ai = ["vercel", "tanstack", "none"][
          (index + Math.floor(index / 3)) % 3
        ];
        // Every other case has the root .vscode
        const useVscode = index % 2 === 0;
        // Every other pair of cases runs in Docker
        const useDocker = Math.floor(index / 2) % 2 === 0;
        index++;
        const name = `mono-${framework}-${apiFramework}-${layout.layout}-ai-${ai}-${packageManager}${useVscode ? "-vscode" : ""}${useDocker ? "-docker" : ""}`;
        const target = path.join(root, name);
        const config = {
          projectName: name,
          framework,
          applicationType: "fullstack",
          monorepo: true,
          apiFramework,
          owner,
          database,
          useAuth,
          ai,
          payments,
          useRateLimit: false,
          useDocker,
          useCi: true,
          useAgents: true,
          useVscode,
          packageManager,
          initGit: false,
          installDeps: false,
        };
        await build(config, target);
        await assertPlanMatchesBuild(config, target);
        const files = await fs.readdir(target, { recursive: true });
        assert(!files.some((file) => file.endsWith(".hbs")), name);
        const manifest = JSON.parse(
          await fs.readFile(path.join(target, "package.json")),
        );
        const stack = manifest.betterTsStack;
        assert.deepEqual(
          [stack.monorepo, stack.framework, stack.api, stack.owner],
          [true, framework, apiFramework, owner],
          `${name}: betterTsStack`,
        );
        assert.equal(manifest.scripts.build, "turbo run build", name);
        // The database code lives in packages/db, except for Mongoose in
        // NestJS, whose schemas belong to its Mongoose module
        const ownerFramework = owner === "api" ? apiFramework : framework;
        const hasDbPackage =
          database !== "none" &&
          !(database === "mongoose" && ownerFramework === "nestjs");
        assert.equal(
          existsSync(path.join(target, "packages/db/package.json")),
          hasDbPackage,
          `${name}: packages/db`,
        );
        if (hasDbPackage) {
          const ownerDir = owner === "api" ? "apps/api" : "apps/web";
          const ownerManifest = JSON.parse(
            await fs.readFile(path.join(target, ownerDir, "package.json")),
          );
          assert(ownerManifest.dependencies["@repo/db"], `${name}: @repo/db`);
          assert(
            !Object.values(ownerManifest.scripts).some((script) =>
              /\bprisma\b|drizzle-kit/.test(script),
            ),
            `${name}: database scripts left in ${ownerDir}`,
          );
          for (const file of [
            "prisma/schema.prisma",
            "prisma.config.ts",
            "drizzle.config.ts",
          ]) {
            assert(
              !existsSync(path.join(target, ownerDir, file)),
              `${name}: ${file}`,
            );
          }
          const turbo = JSON.parse(
            await fs.readFile(path.join(target, "turbo.json")),
          );
          assert.deepEqual(turbo.tasks.build.dependsOn, ["^build"], name);
        }
        // Docker: a Dockerfile in each app, built from the root, and one
        // Compose file at the root
        const appDirs = apiFramework === "none" ? ["web"] : ["web", "api"];
        for (const file of [
          "docker-compose.yml",
          ".dockerignore",
          ...appDirs.map((app) => `apps/${app}/Dockerfile`),
        ]) {
          assert.equal(
            existsSync(path.join(target, file)),
            useDocker,
            `${name}: ${file}`,
          );
        }
        for (const app of appDirs) {
          assert(
            !existsSync(path.join(target, "apps", app, "docker-compose.yml")),
            `${name}: no Compose file in apps/${app}`,
          );
        }
        assert.equal(
          manifest.scripts["docker:up"],
          useDocker ? "docker compose up -d --build" : undefined,
          name,
        );
        if (useDocker) {
          const compose = await fs.readFile(
            path.join(target, "docker-compose.yml"),
            "utf8",
          );
          assert.equal(compose.includes("  api:"), apiFramework !== "none");
          assert.equal(compose.includes("  db:"), database !== "none", name);
        }
        assert(manifest.packageManager.startsWith(`${packageManager}@`), name);
        // VS Code opens the root: one .vscode there, with the workspace
        // TypeScript it points to installed at the root
        const rootFiles = await fs.readdir(target);
        assert.equal(
          rootFiles.includes(".vscode"),
          useVscode,
          `${name}: .vscode`,
        );
        assert.equal(
          Boolean(manifest.devDependencies.typescript),
          useVscode,
          `${name}: root typescript`,
        );
        if (useVscode) {
          const settings = JSON.parse(
            await fs.readFile(path.join(target, ".vscode/settings.json")),
          );
          assert.equal(
            settings["typescript.tsdk"],
            "node_modules/typescript/lib",
            name,
          );
          assert.deepEqual(
            settings["eslint.workingDirectories"],
            [{ mode: "auto" }],
            name,
          );
          const { recommendations } = JSON.parse(
            await fs.readFile(path.join(target, ".vscode/extensions.json")),
          );
          assert(recommendations.includes("bradlc.vscode-tailwindcss"), name);
          assert.equal(new Set(recommendations).size, recommendations.length);
        }
        // Agents opened at the root get the root commands, not an app's
        const agents = await fs.readFile(
          path.join(target, "AGENTS.md"),
          "utf8",
        );
        assert.match(
          agents,
          new RegExp(`\`${packageManager} run type:check\``),
        );
        assert.doesNotMatch(agents, /\n\n\n|\bcd /, `${name}: AGENTS.md`);
        assert.equal(
          await fs.readFile(path.join(target, "CLAUDE.md"), "utf8"),
          "@AGENTS.md\n",
          name,
        );
        // Setup steps run at the root in every shell, Windows PowerShell 5.1
        // included, which cannot run &&
        const readme = await fs.readFile(
          path.join(target, "README.md"),
          "utf8",
        );
        assert.doesNotMatch(readme, /&&|\bcd /, `${name}: README steps`);
        const apps = layout.api ? ["apps/web", "apps/api"] : ["apps/web"];
        assert.deepEqual(
          (await fs.readdir(path.join(target, "apps"))).sort(),
          apps.map((app) => app.slice(5)).sort(),
          `${name}: apps`,
        );
        for (const app of apps) {
          const appFiles = await fs.readdir(path.join(target, app));
          // One workspace file and one stack record, at the root
          assert(!appFiles.includes("pnpm-workspace.yaml"), `${name}: ${app}`);
          const appManifest = JSON.parse(
            await fs.readFile(path.join(target, app, "package.json")),
          );
          assert(!appManifest.betterTsStack, `${name}: ${app} record`);
        }
        // The owner holds the database and auth; the web app forwards /api/*
        // only when there is an api
        const ownerDir = owner === "web" ? "apps/web" : "apps/api";
        for (const app of apps) {
          const env = await fs.readFile(path.join(target, app, ".env"), "utf8");
          const isOwner = app === ownerDir;
          if (database !== "none") {
            assert.equal(
              /^(DATABASE_URL|MONGODB_URI)=/m.test(env),
              isOwner,
              `${name}: ${app}`,
            );
          }
          if (useAuth) {
            assert.equal(
              /^BETTER_AUTH_SECRET=/m.test(env),
              isOwner,
              `${name}: ${app}`,
            );
          }
          if (app === "apps/web") {
            assert.equal(/^API_URL=/m.test(env), layout.api, `${name}: proxy`);
          }
          assert.equal(
            /^(STRIPE_SECRET_KEY|POLAR_ACCESS_TOKEN)=/m.test(env),
            payments !== "none" && isOwner,
            `${name}: ${app} payment keys`,
          );
          // An app's README must not tell its reader to set up what runs in
          // the other app
          if (layout.api && !isOwner) {
            assert.doesNotMatch(
              await fs.readFile(path.join(target, app, "README.md"), "utf8"),
              /BETTER_AUTH_URL|Better Auth on |sign-up or login attempts|AI_GATEWAY_API_KEY|OPENAI_API_KEY|STRIPE_SECRET_KEY|POLAR_ACCESS_TOKEN/,
              `${name}: ${app} README`,
            );
            assert.doesNotMatch(
              await fs.readFile(path.join(target, app, "AGENTS.md"), "utf8"),
              /lib\/auth\.ts|lib\/email\.ts|api\/auth\/|Emails go through Resend/,
              `${name}: ${app} AGENTS.md`,
            );
          }
        }
        cases.push({ name, target, config, layout: layout.layout });
      }
  return cases;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
