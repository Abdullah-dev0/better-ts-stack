/**
 * A release of better-ts-stack built from its git tag and packed, as npm
 * publishes it, so the tests can run an old version without downloading it
 * from npm (where every download would count as a user).
 *
 * packRelease("2.6.2") returns the path of better-ts-stack-2.6.2.tgz, kept in
 * the temp folder for the next run. npx runs it with
 * `npx --yes --package=<tarball> better-ts-stack ...`, and the upgrade command
 * uses it for its baseline when BTS_UPGRADE_PACKAGE names it.
 */
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

function run(command, args, cwd) {
  // npm is a .cmd file on Windows, which Node.js starts only through a shell:
  // one command string, each argument a fixed word or a quoted temp path
  const result =
    command === "npm"
      ? spawnSync(
          [
            command,
            ...args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)),
          ].join(" "),
          { cwd, encoding: "utf-8", shell: true },
        )
      : spawnSync(command, args, { cwd, encoding: "utf-8" });
  assert.equal(
    result.status,
    0,
    `${command} ${args.join(" ")}:\n${result.stdout}${result.stderr}`,
  );
  return result.stdout.trim();
}

function hasTag(tag) {
  return (
    spawnSync("git", ["rev-parse", "-q", "--verify", `refs/tags/${tag}`], {
      cwd: ROOT,
    }).status === 0
  );
}

function packRelease(version) {
  assert.match(version, /^\d+\.\d+\.\d+$/, `not a release: ${version}`);
  const cacheDir = path.join(os.tmpdir(), "bts-releases");
  const tarball = path.join(cacheDir, `better-ts-stack-${version}.tgz`);
  if (fs.existsSync(tarball)) return tarball;

  // CI checks out without tags
  const tag = `v${version}`;
  if (!hasTag(tag)) {
    run("git", [
      "fetch",
      "-q",
      "--depth=1",
      "origin",
      `refs/tags/${tag}:refs/tags/${tag}`,
    ]);
  }

  fs.mkdirSync(cacheDir, { recursive: true });
  const source = fs.mkdtempSync(path.join(os.tmpdir(), `bts-src-${version}-`));
  run("git", ["worktree", "add", "-q", "--detach", source, tag], ROOT);
  try {
    // Only the CLI's dependencies; the scripts would set up git hooks
    run(
      "npm",
      [
        "ci",
        "--workspace",
        "better-ts-stack",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
      ],
      source,
    );
    // prepack builds the CLI, as it does when the release is published
    run(
      "npm",
      [
        "pack",
        "--workspace",
        "better-ts-stack",
        "--pack-destination",
        cacheDir,
      ],
      source,
    );
  } finally {
    // git cannot always delete node_modules on Windows, so Node.js does
    fs.rmSync(source, { recursive: true, force: true, maxRetries: 3 });
    run("git", ["worktree", "prune"], ROOT);
  }
  assert(fs.existsSync(tarball), `npm pack made no ${tarball}`);
  return tarball;
}

module.exports = { packRelease };
