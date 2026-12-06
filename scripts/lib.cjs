/** Helpers shared by the matrix scripts. */
const { spawn, spawnSync } = require("node:child_process");

const FRAMEWORKS = ["express", "nestjs", "nextjs", "tanstack"];

// The framework the check, smoke, and Docker scripts run
function readFramework(value) {
  if (!FRAMEWORKS.includes(value))
    throw new Error("Choose express, nestjs, nextjs, or tanstack");
  return value;
}

// Runs a command in a shell, with its output in the log file fd. The package
// manager runs the real work as a grandchild, and killing the shell alone
// leaves it running, so stop() ends the whole process tree
function spawnTree(command, cwd, fd, env = {}) {
  // One command string: Node.js deprecates arguments passed with shell
  const child = spawn(command, {
    cwd,
    stdio: ["ignore", fd, fd],
    shell: true,
    detached: process.platform !== "win32",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", ...env },
  });
  const stop = () => {
    if (process.platform === "win32")
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
    else process.kill(-child.pid, "SIGKILL");
  };
  return { child, stop };
}

// Adds a case's checks to results and prints the ones that failed. Each check
// is [label, expected, actual]
function reportCase(results, name, log, checks) {
  const failed = checks.filter(([, expected, actual]) => expected !== actual);
  results.push({ name, log, checks, failed: failed.length });
  console.log(name, failed.length ? "FAIL" : "ok");
  for (const [label, expected, actual] of failed)
    console.log(`  ${label}: expected ${expected}, got ${actual}`);
}

module.exports = { FRAMEWORKS, readFramework, reportCase, spawnTree };
