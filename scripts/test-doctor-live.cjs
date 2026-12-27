// Run with Docker Desktop or a Linux Docker daemon. All databases are disposable.
const assert = require("node:assert/strict");
const { execFileSync, execSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "bts-live-"));
const app = path.join(root, "generated");
const external = path.join(root, "external");
const name = path.basename(root).toLowerCase();
const env = {
  ...process.env,
  DATABASE_URL: undefined,
  MONGODB_URI: undefined,
  COMPOSE_PROJECT_NAME: name,
};
const compose = (...args) =>
  execFileSync("docker", ["compose", ...args], {
    cwd: app,
    env,
    encoding: "utf8",
  });
const port = (service, internal) =>
  compose("port", service, internal).trim().split(":").pop();

function cli(...args) {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "apps/cli/src/index.ts", ...args],
    {
      cwd: path.resolve(__dirname, ".."),
      encoding: "utf8",
      env,
    },
  );
  assert.ifError(result.error);
  assert.equal(result.stderr, "");
  return result;
}

function doctor(dir, status) {
  const result = cli("doctor", "--cwd", dir, "--json");
  assert.equal(result.status, status, result.stdout);
  assert.doesNotMatch(result.stdout, /test-password|bad-password/);
  const { checks } = JSON.parse(result.stdout);
  return checks.map(({ status, message }) => status + " " + message).join("\n");
}

let started = false;
try {
  const generated = cli(
    app,
    "--yes",
    "--no-git",
    "--docker",
    "--monorepo",
    "--owner",
    "api",
    "--database",
    "prisma",
  );
  assert.equal(generated.status, 0, generated.stdout);
  fs.writeFileSync(
    path.join(app, "docker-compose.yml"),
    `services:
  db:
    image: postgres:17-alpine
    environment:
      POSTGRES_PASSWORD: test-password
    ports: ["127.0.0.1::5432"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres && test ! -f /tmp/unhealthy"]
      interval: 1s
      retries: 1
      start_period: 15s
  mongo:
    image: mongo:8
    ports: ["127.0.0.1::27017"]
    healthcheck:
      test: ["CMD", "mongosh", "--quiet", "--eval", "db.runCommand({ ping: 1 })"]
      interval: 2s
      retries: 10
`,
  );
  started = true;
  compose("up", "-d", "--wait");
  const pg = `postgresql://postgres:test-password@127.0.0.1:${port("db", "5432")}/postgres`;
  const mongo = `mongodb://127.0.0.1:${port("mongo", "27017")}/test`;
  const api = path.join(app, "apps/api");
  fs.writeFileSync(path.join(api, ".env"), "DATABASE_URL=" + pg);
  const db = path.join(app, "packages/db");
  const migration = path.join(db, "prisma/migrations/001_init");
  fs.mkdirSync(migration, { recursive: true });
  fs.writeFileSync(
    path.join(migration, "migration.sql"),
    "CREATE TABLE doctor_prisma(id int);",
  );
  const before = doctor(api, 1); // no dependencies installed in the generated project
  assert.match(before, /PostgreSQL connection verified/);
  assert.match(before, /Pending Prisma migrations: 001_init/);
  assert.match(before, /pass Compose service db: running \(healthy\)/);
  console.log(
    "Generated monorepo, healthy Compose services and pending Prisma migration passed",
  );

  fs.mkdirSync(external);
  fs.writeFileSync(
    path.join(external, "package.json"),
    JSON.stringify({
      name: "external",
      private: true,
      dependencies: {
        express: "5",
        "drizzle-orm": "0.45.4",
        pg: "8",
        prisma: "7",
        dotenv: "18",
      },
    }),
  );
  execSync("npm install --no-audit --no-fund --prefer-offline", {
    cwd: external,
    stdio: "inherit",
  });
  const modules = path.join(external, "node_modules");
  execFileSync(
    process.execPath,
    [
      path.join(modules, "prisma/build/index.js"),
      "migrate",
      "deploy",
      "--schema",
      "prisma/schema.prisma",
    ],
    {
      cwd: db,
      env: { ...env, DATABASE_URL: pg, NODE_PATH: modules },
      stdio: "inherit",
    },
  );
  assert.match(doctor(app, 1), /No pending Prisma migrations/);
  console.log("Applied Prisma migration passed");

  const manifest = path.join(external, "package.json");
  const pkg = JSON.parse(fs.readFileSync(manifest));
  delete pkg.dependencies.prisma;
  fs.writeFileSync(manifest, JSON.stringify(pkg));
  const file = path.join(external, ".env");
  fs.writeFileSync(file, "DATABASE_URL=" + pg);
  const journal = path.join(external, "drizzle/meta");
  fs.mkdirSync(journal, { recursive: true });
  fs.writeFileSync(
    path.join(journal, "_journal.json"),
    JSON.stringify({
      version: "7",
      dialect: "postgresql",
      entries: [
        {
          idx: 0,
          version: "7",
          when: 1000,
          tag: "0000_init",
          breakpoints: true,
        },
      ],
    }),
  );
  fs.writeFileSync(
    path.join(external, "drizzle/0000_init.sql"),
    "CREATE TABLE doctor_drizzle(id int);",
  );
  assert.match(doctor(external, 0), /Pending Drizzle migrations: 0000_init/);
  execFileSync(
    process.execPath,
    [
      "-e",
      `
    const { drizzle } = require("drizzle-orm/node-postgres");
    const { migrate } = require("drizzle-orm/node-postgres/migrator");
    const db = drizzle(process.env.DATABASE_URL);
    migrate(db, { migrationsFolder: "drizzle" }).finally(() => db.$client.end());
  `,
    ],
    { cwd: external, env: { ...env, DATABASE_URL: pg } },
  );
  assert.match(doctor(external, 0), /No pending Drizzle migrations/);
  fs.writeFileSync(
    file,
    "DATABASE_URL=" + pg.replace("test-password", "bad-password"),
  );
  assert.match(doctor(external, 1), /fail PostgreSQL connection failed/);
  console.log(
    "Existing app, Drizzle migrations and rejected credentials passed",
  );

  fs.writeFileSync(
    manifest,
    JSON.stringify({ dependencies: { express: "5" } }),
  );
  fs.writeFileSync(file, "MONGODB_URI=" + mongo);
  fs.copyFileSync(
    path.join(app, "docker-compose.yml"),
    path.join(external, "compose.yaml"),
  );
  const output = cli("doctor", "--cwd", external).stdout;
  assert.match(output, /Stack  express · Docker · npm/);
  assert.doesNotMatch(output, /compose\.yaml/);
  assert.match(doctor(external, 0), /pass MongoDB ping succeeded/);
  compose("exec", "-T", "db", "touch", "/tmp/unhealthy");
  compose("exec", "-T", "db", "sleep", "3");
  assert.match(
    doctor(external, 1),
    /fail Compose service db: running \(unhealthy\)/,
  );
  console.log("MongoDB ping and unhealthy Compose service passed");
} finally {
  if (started) compose("down", "--volumes");
  fs.rmSync(root, { recursive: true });
  assert(!fs.existsSync(root));
}
