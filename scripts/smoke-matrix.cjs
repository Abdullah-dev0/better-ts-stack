/** Start built matrix projects in production mode and check HTTP responses. */
// Run after check-matrix.cjs has installed and built the projects. Only cases
// without a database are covered, since the others need a running server.
const fs = require("node:fs");
const path = require("node:path");
const {
  PORT,
  backendChecks,
  fullstackChecks,
  aiChecks,
  request,
  waitForServer,
} = require("./http-checks.cjs");
const { readFramework, reportCase, spawnTree } = require("./lib.cjs");
const { inScope } = require("./samples.cjs");
const matrix = JSON.parse(fs.readFileSync(process.argv[2]));
const framework = readFramework(process.argv[3]);
const filter = process.argv[4];
// A browser app on another origin, which the backends are started to allow
const LISTED_ORIGIN = "http://localhost:5173";

function startServer(cwd, log) {
  const fd = fs.openSync(log, "a");
  const { stop } = spawnTree("npm run start", cwd, fd, {
    PORT: String(PORT),
    CORS_ORIGIN: LISTED_ORIGIN,
  });
  return () => {
    stop();
    fs.closeSync(fd);
  };
}

// Without a reset page, the API emails a token. A link with an empty
// callbackURL goes to Better Auth's error page even for a valid token.
async function checkPasswordReset(log) {
  const post = (route, body) =>
    request(`/api/auth/${route}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: `http://localhost:${PORT}`,
      },
      body: JSON.stringify(body),
    });
  await post("request-password-reset", { email: "smoke@test.dev" });
  const email = fs.readFileSync(log, "utf8").split("Reset your password").at(-1);
  const token = email.match(/POST \/api\/auth\/reset-password: (\S+)/)?.[1];
  const reset = await post("reset-password", { token, newPassword: "updated123" });
  return [
    ["no broken reset link", false, email.includes("/api/auth/reset-password/")],
    ["reset with emailed token", 200, reset.status],
  ];
}

async function main() {
  const results = [];
  for (const c of matrix.cases.filter(
    (c) =>
      c.config.framework === framework &&
      // check-monorepo.cjs runs the monorepos
      !c.config.monorepo &&
      c.config.packageManager === "npm" &&
      !c.config.useDocker &&
      c.config.database === "none" &&
      inScope(c, filter),
  )) {
    const log = path.join(matrix.root, c.name + ".smoke.log");
    const stop = startServer(c.target, log);
    let checks;
    try {
      await waitForServer(`http://localhost:${PORT}/`);
      checks =
        framework === "express" || framework === "nestjs"
          ? await backendChecks(
              c.config.useAuth,
              c.config.useRateLimit,
              LISTED_ORIGIN,
            )
          : await fullstackChecks(c.config.useAuth, c.config.payments);
      checks.push(...(await aiChecks(c.config)));
      if (c.config.useAuth && ["express", "nestjs"].includes(framework)) {
        checks.push(...(await checkPasswordReset(log)));
      }
    } catch (error) {
      checks = [["server", "running", error.message]];
    } finally {
      stop();
    }
    reportCase(results, c.name, log, checks);
  }

  fs.writeFileSync(
    path.join(matrix.root, (filter || framework) + "-smoke-results.json"),
    JSON.stringify(results, null, 2),
  );
  if (results.length === 0) throw new Error("No matching matrix cases");
  if (results.some((result) => result.failed)) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
