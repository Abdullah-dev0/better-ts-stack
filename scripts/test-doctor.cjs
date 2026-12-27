// Run the CLI from source so the focused checks need no build or install.
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "bts-doctor-"));
const app = path.join(root, "app");

function cli(...args) {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "apps/cli/src/index.ts", ...args],
    {
      cwd: path.resolve(__dirname, ".."),
      encoding: "utf8",
      env: {
        ...process.env,
        BETTER_AUTH_SECRET: "",
        PORT: undefined,
        API_URL: undefined,
        DATABASE_URL: undefined,
        MONGODB_URI: "",
      },
    },
  );
  assert.ifError(result.error);
  return result;
}

function report(dir, status) {
  const result = cli("doctor", "--cwd", dir, "--json");
  assert.equal(result.status, status, result.stdout + result.stderr);
  assert.equal(result.stderr, "");
  return JSON.parse(result.stdout);
}

function snapshot() {
  return fs
    .readdirSync(app, { recursive: true })
    .sort()
    .map((name) => {
      const file = path.join(app, name);
      return [name, fs.statSync(file).isFile() ? fs.readFileSync(file) : null];
    });
}

try {
  assert.match(cli("doctor", "--help").stdout, /--json/);
  assert.equal(cli("doctor", "--fix").status, 1);
  assert.match(report(root, 1).error, /No project found/);

  for (const framework of ["express", "nestjs", "nextjs", "tanstack"]) {
    const dir = path.join(__dirname, "fixtures/foreign", framework);
    const result = report(dir, 1);
    assert.equal(result.isOurs, false);
    assert(result.stack.includes(framework));
    assert(
      result.checks.some((check) =>
        check.message.includes("Missing dependencies"),
      ),
    );
  }

  const external = path.join(root, "external");
  fs.mkdirSync(path.join(external, "node_modules/express"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(external, "package.json"),
    JSON.stringify({
      name: "external",
      dependencies: { express: "^5.0.0" },
    }),
  );
  fs.writeFileSync(
    path.join(external, "node_modules/express/package.json"),
    '{"version":"5.1.0"}',
  );
  fs.writeFileSync(
    path.join(external, ".env.example"),
    "CUSTOM_KEY=\nOTHER_KEY=\n",
  );
  fs.writeFileSync(
    path.join(external, ".env.local"),
    "CUSTOM_KEY=never-print-this\n",
  );
  const single = cli("doctor", "--cwd", external);
  assert.equal(single.status, 0);
  assert.match(single.stdout, /Stack  express · npm/);
  assert.match(single.stdout, /1 passed · 1 warning · 0 failed/);

  for (const lock of ["pnpm-lock.yaml", "package-lock.json"])
    fs.writeFileSync(path.join(external, lock), "");
  assert.match(cli("doctor", "--cwd", external).stdout, /2 warnings/);
  const warnings = JSON.stringify(report(external, 0));
  assert.match(warnings, /Multiple lockfiles/);
  assert.match(warnings, /OTHER_KEY/);
  assert.doesNotMatch(warnings, /CUSTOM_KEY|never-print-this/);

  fs.writeFileSync(
    path.join(external, "node_modules/express/package.json"),
    '{"version":"4.0.0"}',
  );
  assert.match(
    JSON.stringify(report(external, 0)),
    /Dependency versions differ/,
  );

  const generated = cli(
    app,
    "--yes",
    "--monorepo",
    "--api",
    "nestjs",
    "--owner",
    "api",
    "--auth",
    "--database",
    "prisma",
    "--no-git",
  );
  assert.equal(generated.status, 0, generated.stderr);
  fs.writeFileSync(
    path.join(app, "apps/api/.env"),
    "DATABASE_URL=postgresql://postgres:private@127.0.0.1:1/test\nPORT=3001\n",
  );
  const web = path.join(app, "apps/web");
  const before = snapshot();
  const result = report(web, 1);
  assert.equal(result.isOurs, true);
  assert.match(JSON.stringify(result), /PostgreSQL connection failed/);
  assert.doesNotMatch(JSON.stringify(result), /private/);
  assert.match(JSON.stringify(result), /Template files present/);
  assert.match(
    JSON.stringify(result),
    /apps\/api: Missing or empty.*BETTER_AUTH_SECRET/,
  );
  assert.doesNotMatch(
    JSON.stringify(result),
    /apps\/web: Missing or empty.*?BETTER_AUTH_SECRET/,
  );
  assert.deepEqual(snapshot(), before);
  fs.writeFileSync(
    path.join(web, ".env.local"),
    "API_URL=http://localhost:3101\n",
  );
  assert.match(
    JSON.stringify(report(web, 1)),
    /API_URL points to a different port/,
  );
  fs.unlinkSync(path.join(app, "turbo.json"));
  assert.match(
    JSON.stringify(report(app, 1)),
    /Missing template files: turbo.json/,
  );

  for (const overwrite of [false, true]) {
    const dir = path.join(root, overwrite ? "replace" : "keep");
    assert.equal(cli(dir, "--yes", "--no-git").status, 0);
    const file = path.join(dir, "Dockerfile");
    fs.writeFileSync(file, "# mine");
    const added = cli(
      "add",
      "docker",
      "--cwd",
      dir,
      "--yes",
      "--no-install",
      ...(overwrite ? ["--overwrite"] : []),
    );
    assert.equal(added.status, 0, added.stderr);
    assert.equal(fs.readFileSync(file, "utf8") === "# mine", !overwrite);
  }
  console.log("Doctor and add collision checks passed");
} finally {
  fs.rmSync(root, { recursive: true });
  assert(!fs.existsSync(root));
}
