/** Install, build, type-check, and lint each monorepo of a matrix, then start both apps and check them through the web app, and again in Docker when it has Docker. */
// Usage: node scripts/check-monorepo.cjs <matrix.json> [case-name]
const fs = require("node:fs");
const path = require("node:path");
const {
  PORT,
  DUMMY_PAYMENT_ENV,
  aiChecks,
  burstStatuses,
  paymentChecks,
  request,
  waitForServer,
} = require("./http-checks.cjs");

const { reportCase, spawnTree } = require("./lib.cjs");
const { inScope } = require("./samples.cjs");

const API_PORT = 3001;
const matrix = JSON.parse(fs.readFileSync(process.argv[2]));
// pnpm's folder names push deep paths past Windows' 260-character limit, and
// vite build then fails with ERR_PACKAGE_IMPORT_NOT_DEFINED
if (process.platform === "win32" && matrix.root.length > 90) {
  console.warn(
    `Warning: ${matrix.root} is ${matrix.root.length} characters long. pnpm cases may fail on Windows' path limit; use a short folder such as C:\\bts`,
  );
}
const filter = process.argv[3];

// Resolves with the exit code, or null when the command ran past 15 minutes
function run(command, cwd, fd, env) {
  const { child, stop } = spawnTree(command, cwd, fd, env);
  return new Promise((resolve) => {
    const timer = setTimeout(stop, 15 * 60 * 1000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

function start(pm, cwd, port, fd, payments) {
  return spawnTree(`${pm} run start`, cwd, fd, {
    PORT: String(port),
    AI_GATEWAY_API_KEY: "dummy",
    OPENAI_API_KEY: "dummy",
    ...DUMMY_PAYMENT_ENV[payments],
  }).stop;
}

// Each check returns [label, expected, actual]; every request goes to the web
// app, which answers it or forwards it to the api
async function monorepoChecks({ apiFramework, useAuth, owner, database }) {
  const checks = [["GET /", 200, (await request("/")).status]];
  // Without an api there is nothing to forward to
  if (apiFramework === "none") return checks;
  if (!useAuth) {
    // No route answers /api/me, so the api's 404 handler does
    checks.push([
      "GET /api/me reaches the api",
      404,
      (await request("/api/me")).status,
    ]);
    return checks;
  }

  checks.push(
    ["GET /api/me without a session", 401, (await request("/api/me")).status],
    // One app asks the other for every session, from its own address: a per-IP
    // limit there would turn away every visitor at once
    [
      "many session checks",
      "401",
      await burstStatuses(() => request("/api/me")),
    ],
  );
  // Only an api on the in-memory store can sign up without a database server
  if (owner !== "api" || database !== "none") return checks;

  const signUp = await request("/api/auth/sign-up/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: `http://localhost:${PORT}`,
    },
    body: JSON.stringify({
      email: "mono@test.dev",
      password: "pw123456",
      name: "Mono",
    }),
  });
  const cookie = (signUp.headers.get("set-cookie") ?? "").split(";")[0];
  checks.push(
    ["sign up through the proxy", 200, signUp.status],
    ["session cookie set", true, cookie.includes("session_token")],
    [
      "GET /dashboard signed in",
      200,
      (await request("/dashboard", { headers: { cookie } })).status,
    ],
    [
      "GET /api/me signed in",
      200,
      (await request("/api/me", { headers: { cookie } })).status,
    ],
  );

  // A signed-out visitor gets a redirect, or a page without the user's email
  const pages = await Promise.all(
    Array.from({ length: 110 }, () =>
      request("/dashboard", { headers: { cookie }, redirect: "manual" }),
    ),
  );
  checks.push([
    "dashboard stays signed in under load",
    0,
    pages.filter((page) => !page.text.includes("mono@test.dev")).length,
  ]);
  return checks;
}

// A gzipped reply reaches the browser only once it is complete, so the web app
// must pass the api's stream on uncompressed. The headers arrive before the
// model call, which fails here for lack of a real key
async function streamChecks({ ai, apiFramework, useAuth, owner, database }) {
  // Only a chat route in the api goes through the proxy, and signing in needs
  // the in-memory store, as in monorepoChecks
  if (!ai || ai === "none" || apiFramework === "none" || owner !== "api")
    return [];
  if (useAuth && database !== "none") return [];
  const headers = {
    "content-type": "application/json",
    "accept-encoding": "gzip",
    origin: `http://localhost:${PORT}`,
  };
  if (useAuth) {
    const signIn = await request("/api/auth/sign-in/email", {
      method: "POST",
      headers,
      body: JSON.stringify({ email: "mono@test.dev", password: "pw123456" }),
    });
    headers.cookie = (signIn.headers.get("set-cookie") ?? "").split(";")[0];
  }
  const message = { id: "m1", role: "user" };
  const body =
    ai === "vercel"
      ? { messages: [{ ...message, parts: [{ type: "text", text: "hi" }] }] }
      : {
          threadId: "t1",
          runId: "r1",
          state: {},
          messages: [{ ...message, content: "hi" }],
          tools: [],
          context: [],
          forwardedProps: {},
        };
  const reply = await request("/api/chat", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return [
    ["POST /api/chat streams", 200, reply.status],
    ["chat stream not compressed", null, reply.headers.get("content-encoding")],
  ];
}

// The root Compose file runs both apps and the database. The test moves the
// database to a port of its own, pushes the schema from the installed owner
// app, and gives both apps the dummy keys
const COMPOSE_PROJECT = "bts-mono-test";
const POSTGRES_HOST_PORT = 45432;
const MONGO_HOST_PORT = 47017;

async function dockerChecks(c, fd) {
  const { apiFramework, database, owner, payments } = c.config;
  const hasApi = apiFramework !== "none";
  const env = {
    AI_GATEWAY_API_KEY: "dummy",
    OPENAI_API_KEY: "dummy",
    ...DUMMY_PAYMENT_ENV[payments],
  };
  const environment = Object.entries(env)
    .map(([name, value]) => `      - ${name}=${value}`)
    .join("\n");
  const services = [
    `  web:\n    environment:\n${environment}`,
    hasApi && `  api:\n    environment:\n${environment}`,
    database !== "none" &&
      `  db:\n    ports: !override\n      - "127.0.0.1:${database === "mongoose" ? `${MONGO_HOST_PORT}:27017` : `${POSTGRES_HOST_PORT}:5432`}"`,
  ].filter(Boolean);
  fs.writeFileSync(
    path.join(c.target, "compose.test.yml"),
    `services:\n${services.join("\n")}\n`,
  );
  const compose = `docker compose -p ${COMPOSE_PROJECT} -f docker-compose.yml -f compose.test.yml`;
  try {
    if (database !== "none") {
      const up = await run(`${compose} up -d --wait db`, c.target, fd);
      if (up !== 0) return [["docker compose up db", 0, up]];
      // Better Auth's collections, created before the first sign-up as the
      // database docs describe
      if (database === "mongoose") {
        const created = await run(
          `${compose} exec -T db mongosh myapp --quiet --eval "['user', 'session', 'account', 'verification', 'subscription'].forEach((name) => db.createCollection(name))"`,
          c.target,
          fd,
        );
        if (created !== 0) return [["database setup", 0, created]];
      }
    }
    if (database === "prisma" || database === "drizzle") {
      // The schema lives in packages/db, or in the owner app before it
      const ownerDir = fs.existsSync(
        path.join(c.target, "packages/db/package.json"),
      )
        ? "packages/db"
        : hasApi && owner === "api"
          ? "apps/api"
          : "apps/web";
      const push =
        database === "prisma" ? "prisma db push" : "drizzle-kit push --force";
      const pushed = await run(
        `npx ${push}`,
        path.join(c.target, ownerDir),
        fd,
        {
          DATABASE_URL: `postgresql://postgres:postgres@localhost:${POSTGRES_HOST_PORT}/postgres`,
        },
      );
      if (pushed !== 0) return [["database schema push", 0, pushed]];
    }
    const up = await run(`${compose} up -d --build --wait`, c.target, fd);
    if (up !== 0) return [["docker compose up", 0, up]];
    const label = (checks) =>
      checks.map(([name, ...rest]) => [`docker: ${name}`, ...rest]);
    return label([
      ...(await monorepoChecks(c.config)),
      ...(await aiChecks(c.config)),
      ...(await paymentChecks(c.config)),
    ]);
  } finally {
    await run(`${compose} logs`, c.target, fd);
    await run(`${compose} down -v --rmi local`, c.target, fd);
    fs.rmSync(path.join(c.target, "compose.test.yml"), { force: true });
  }
}

async function main() {
  const results = [];
  for (const c of matrix.cases.filter(
    (c) => c.config.monorepo && inScope(c, filter),
  )) {
    const pm = c.config.packageManager;
    const log = path.join(matrix.root, `${c.name}.monorepo.log`);
    const fd = fs.openSync(log, "a");
    let checks = [];
    for (const command of [
      `${pm} install`,
      `${pm} run build`,
      `${pm} run type:check`,
      `${pm} run lint`,
    ]) {
      const status = await run(command, c.target, fd);
      checks.push([command, 0, status]);
      if (status !== 0) break;
    }
    // The root .vscode points VS Code at the TypeScript in the root node_modules
    if (c.config.useVscode) {
      checks.push([
        "root TypeScript for VS Code",
        true,
        fs.existsSync(
          path.join(c.target, "node_modules/typescript/lib/tsserver.js"),
        ),
      ]);
    }

    const isBuilt = checks.every(([, expected, actual]) => expected === actual);
    // A Mongoose app needs MongoDB to start, which only the Docker check runs
    if (isBuilt && c.config.database !== "mongoose") {
      const hasApi = c.config.apiFramework !== "none";
      const stopApi = hasApi
        ? start(
            pm,
            path.join(c.target, "apps/api"),
            API_PORT,
            fd,
            c.config.payments,
          )
        : () => {};
      const stopWeb = start(
        pm,
        path.join(c.target, "apps/web"),
        PORT,
        fd,
        c.config.payments,
      );
      try {
        if (hasApi) await waitForServer(`http://localhost:${API_PORT}/health`);
        await waitForServer(`http://localhost:${PORT}/`);
        checks.push(...(await monorepoChecks(c.config)));
        checks.push(...(await aiChecks(c.config)));
        checks.push(...(await streamChecks(c.config)));
        // The provider sends webhooks to the web app, which forwards them to
        // the api when the api owns users
        checks.push(...(await paymentChecks(c.config)));
      } catch (error) {
        checks.push(["servers", "running", error.message]);
      } finally {
        stopWeb();
        stopApi();
      }
    }
    // Docker builds from the lockfile the install above wrote
    if (isBuilt && c.config.useDocker && process.env.SKIP_DOCKER !== "1") {
      try {
        checks.push(...(await dockerChecks(c, fd)));
      } catch (error) {
        checks.push(["docker", "running", error.message]);
      }
    }
    fs.closeSync(fd);

    reportCase(results, c.name, log, checks);
  }
  fs.writeFileSync(
    path.join(matrix.root, "monorepo-results.json"),
    JSON.stringify(results, null, 2),
  );
  if (results.some((result) => result.failed)) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
