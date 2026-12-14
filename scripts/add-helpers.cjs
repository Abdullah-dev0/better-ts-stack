/**
 * Helpers shared by test-add.cjs and test-upgrade.cjs: reading a generated
 * project and comparing it with the direct build of the same stack.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const CONCURRENCY = Number(process.env.BTS_CONCURRENCY ?? 4);

async function listFiles(dir) {
  const entries = await fs.readdir(dir, {
    recursive: true,
    withFileTypes: true,
  });
  return (
    entries
      .filter((entry) => entry.isFile())
      // The project's git repository is not one of its files
      .filter((entry) => !entry.parentPath.split(path.sep).includes(".git"))
      .map((entry) =>
        path
          .relative(dir, path.join(entry.parentPath, entry.name))
          .replaceAll(path.sep, "/"),
      )
      .sort()
  );
}

const read = (dir, file) => fs.readFile(path.join(dir, file), "utf-8");
const exists = (file) =>
  fs.access(file).then(
    () => true,
    () => false,
  );

// JSON with its keys sorted, so key order does not count
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  }
  return value;
}

function envEntries(text) {
  return Object.fromEntries(
    [...text.matchAll(/^([A-Z0-9_]+)=(.*)$/gm)].map((m) => [m[1], m[2]]),
  );
}

// The project after add or upgrade must hold exactly the files of the
// direct build
// With ignoreLineEndings, CRLF and LF count as the same: a Windows checkout
// of this repository has some CRLF templates, and older releases wrote LF
async function assertSameProject(
  label,
  actualDir,
  expectedDir,
  { ignoreLineEndings = false } = {},
) {
  assert.deepEqual(
    await listFiles(actualDir),
    await listFiles(expectedDir),
    `${label}: files`,
  );
  for (const file of await listFiles(expectedDir)) {
    const normalize = (text) =>
      ignoreLineEndings ? text.replace(/\r\n/g, "\n") : text;
    const actual = normalize(await read(actualDir, file));
    const expected = normalize(await read(expectedDir, file));
    const base = path.basename(file);
    if (base === "package.json") {
      assert.deepEqual(
        canonical(JSON.parse(actual)),
        canonical(JSON.parse(expected)),
        `${label}: ${file}`,
      );
    } else if (base === ".env") {
      // BETTER_AUTH_SECRET is random in each build
      const keys = (text) => Object.keys(envEntries(text)).sort();
      assert.deepEqual(keys(actual), keys(expected), `${label}: ${file} keys`);
    } else if (base === ".env.example") {
      assert.deepEqual(
        envEntries(actual),
        envEntries(expected),
        `${label}: ${file}`,
      );
    } else {
      assert.equal(actual, expected, `${label}: ${file}`);
    }
  }
}

async function pool(items, worker) {
  let next = 0;
  const failures = [];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const item = items[next++];
        try {
          await worker(item);
        } catch (error) {
          failures.push(error);
          console.log(`FAIL ${error.message.split("\n")[0]}`);
        }
      }
    }),
  );
  return failures;
}

function toConfig(stack, projectName) {
  const isBackend = ["express", "nestjs"].includes(stack.framework);
  return {
    projectName,
    applicationType: isBackend ? "backend" : "fullstack",
    ...stack,
  };
}

function stackOf(config) {
  return {
    framework: config.framework,
    monorepo: Boolean(config.monorepo),
    apiFramework: config.monorepo ? config.apiFramework : "none",
    owner: config.owner ?? "web",
    database: config.database,
    packageManager: config.packageManager,
    useAuth: config.useAuth,
    ai: config.ai,
    payments: config.payments,
    useDocker: config.useDocker,
    useRateLimit: config.useRateLimit,
    useCi: config.useCi,
    useAgents: config.useAgents,
    useVscode: config.useVscode,
    initGit: false,
    installDeps: false,
  };
}

module.exports = {
  assertSameProject,
  canonical,
  CONCURRENCY,
  envEntries,
  exists,
  listFiles,
  pool,
  read,
  stackOf,
  toConfig,
};
