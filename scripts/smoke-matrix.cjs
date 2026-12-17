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
