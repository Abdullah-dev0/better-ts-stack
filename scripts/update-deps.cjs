/**
 * Moves the dependency versions the templates write into generated projects
 * to the newest release on npm within the same major version. A newer major
 * is only listed, since it can break the templates and needs a manual change.
 *
 *   npm run deps:update             update the versions
 *   npm run deps:update -- --check  only list what is behind npm
 *
 * Covers every config.json under apps/cli/templates and the Turborepo version
 * in apps/cli/src/builder/monorepoApps.ts. Stable versions stay on stable
 * releases; a prerelease (such as nitro's -rc) moves to the newest one of the
 * same kind. Packages in HELD are never changed.
 */
const fs = require("node:fs");
const path = require("node:path");
const { exec } = require("node:child_process");
const { promisify } = require("node:util");

const execAsync = promisify(exec);
const ROOT = path.join(__dirname, "..");
const TEMPLATES = path.join(ROOT, "apps/cli/templates");
const TURBO_FILE = path.join(ROOT, "apps/cli/src/builder/monorepoApps.ts");
const TURBO_PATTERN = /(TURBO_VERSION = ")([^"]+)(")/;
const DEPENDENCY_KEYS = ["dependencies", "devDependencies", "overrides"];
const CONCURRENCY = 8;

// Packages kept at their version on purpose, with the reason. They are listed
// on every run and never changed; take one out once its reason is gone.
const HELD = {
  "@tanstack/openai-base":
    "1.3.0 needs @tanstack/ai ^1.14.0, which is not on npm yet",
};

const isCheckOnly = process.argv.includes("--check");

function findConfigs(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) findConfigs(full, found);
    else if (entry.name === "config.json") found.push(full);
  }
  return found;
}

function parseVersion(text) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(text);
  if (!match) return null;
  const [, major, minor, patch, pre] = match;
  return { text, major: +major, minor: +minor, patch: +patch, pre };
}

function compare(a, b) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

// The prerelease kind without its numbers: "261029-rc" and "rc.40" -> "-rc", "rc."
function preKind(pre) {
  return pre.replace(/\d/g, "");
}

async function fetchVersions(name) {
  const { stdout } = await execAsync(`npm view ${name} versions --json`);
  const versions = JSON.parse(stdout);
  return (Array.isArray(versions) ? versions : [versions])
    .map(parseVersion)
    .filter(Boolean);
}

// The newest version in the same major, and the newest stable major above it
function pickTargets(range, versions) {
  const prefix = /^[\^~]/.test(range) ? range[0] : "";
  const current = parseVersion(range.slice(prefix.length));
  if (!current) return null;

  let best = current;
  let newerMajor = null;
  for (const v of versions) {
    if (v.major > current.major && !v.pre) {
      if (!newerMajor || compare(v, newerMajor) > 0) newerMajor = v;
      continue;
    }
    if (v.major !== current.major) continue;
    if (v.pre && (!current.pre || preKind(v.pre) !== preKind(current.pre)))
      continue;
    const order = compare(v, best);
    if (order > 0 || (order === 0 && best.pre && !v.pre)) best = v;
  }
  return {
    next: prefix + best.text,
    newerMajor: newerMajor && newerMajor.text,
  };
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let index = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (index < items.length) {
      const i = index++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function main() {
  // Every pinned range, by package name
  const configs = findConfigs(TEMPLATES).map((file) => ({
    file,
    text: fs.readFileSync(file, "utf8"),
  }));
  const ranges = new Map();
  const addRange = (name, range) => {
    if (!ranges.has(name)) ranges.set(name, new Set());
    ranges.get(name).add(range);
  };
  for (const config of configs) {
    const json = JSON.parse(config.text);
    for (const key of DEPENDENCY_KEYS)
      for (const [name, range] of Object.entries(json[key] || {}))
        if (typeof range === "string") addRange(name, range);
  }
  const turboSource = fs.readFileSync(TURBO_FILE, "utf8");
  const turboRange = TURBO_PATTERN.exec(turboSource)[2];
  addRange("turbo", turboRange);

  const names = [...ranges.keys()].sort();
  console.log(`Asking npm about ${names.length} packages...`);
  const versionLists = await mapLimit(names, CONCURRENCY, async (name) => {
    try {
      return await fetchVersions(name);
    } catch {
      console.warn(`  could not read ${name} from npm, left as it is`);
      return [];
    }
  });

  // old range -> new range, per package
  const updates = new Map();
  const majors = [];
  const held = [];
  names.forEach((name, i) => {
    for (const range of ranges.get(name)) {
      const targets = pickTargets(range, versionLists[i]);
      if (!targets) continue;
      if (HELD[name]) {
        if (targets.next !== range || targets.newerMajor)
          held.push(`${name.padEnd(40)} ${range.padEnd(22)} ${HELD[name]}`);
        continue;
      }
      if (targets.next !== range) {
        if (!updates.has(name)) updates.set(name, new Map());
        updates.get(name).set(range, targets.next);
      }
      if (targets.newerMajor)
        majors.push(
          `${name.padEnd(40)} ${range.padEnd(22)} ${targets.newerMajor}`,
        );
    }
  });

  const updateLines = [];
  for (const [name, changes] of updates)
    for (const [from, to] of changes)
      updateLines.push(`${name.padEnd(40)} ${from.padEnd(22)} -> ${to}`);

  if (updateLines.length === 0) {
    console.log("\nEvery version is the newest in its major.");
  } else {
    console.log(
      `\n${isCheckOnly ? "Behind npm" : "Updated"} (same major):\n  ${updateLines.join("\n  ")}`,
    );
  }
  if (majors.length > 0)
    console.log(
      `\nNewer major on npm, not changed (upgrade by hand and test):\n  ${majors.join("\n  ")}`,
    );
  if (held.length > 0)
    console.log(
      `\nHeld on purpose, not changed (see HELD in this script):\n  ${held.join("\n  ")}`,
    );
  if (isCheckOnly || updates.size === 0) return;

  // Replace the exact "name": "range" text, so formatting and line endings stay
  let filesChanged = 0;
  for (const config of configs) {
    let text = config.text;
    for (const [name, changes] of updates)
      for (const [from, to] of changes)
        text = text.split(`"${name}": "${from}"`).join(`"${name}": "${to}"`);
    if (text !== config.text) {
      fs.writeFileSync(config.file, text);
      filesChanged++;
    }
  }
  const turboTarget = updates.get("turbo")?.get(turboRange);
  if (turboTarget) {
    fs.writeFileSync(
      TURBO_FILE,
      turboSource.replace(TURBO_PATTERN, `$1${turboTarget}$3`),
    );
    filesChanged++;
  }
  console.log(
    `\n${filesChanged} files changed. Next: npm run test:templates, then the cases you changed (see AGENTS.md).`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
