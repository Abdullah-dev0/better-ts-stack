import { spawnSync } from "node:child_process";

import type { Check } from "./index";

interface Container {
  Service: string;
  State: string;
  Health: string;
  ExitCode: number;
}

export function checkDocker(dir: string, compose: boolean): Check[] {
  const docker = (...args: string[]) =>
    spawnSync("docker", args, { cwd: dir, encoding: "utf8" });

  const engine = docker("info", "--format", "{{.ServerVersion}}");
  if (engine.status !== 0) {
    return [
      {
        status: "warn",
        message: engine.error
          ? "Docker CLI unavailable"
          : "Docker daemon unavailable. Check your Docker context or start Docker",
      },
    ];
  }
  const checks: Check[] = [
    {
      status: "pass",
      message: `Docker Engine ${engine.stdout.trim()} is running`,
    },
  ];
  if (!compose) return checks;

  const services = docker("compose", "config", "--services");
  const ps = docker("compose", "ps", "--all", "--format", "json");
  if (services.status !== 0 || ps.status !== 0) {
    checks.push({
      status: "warn",
      message: "Cannot inspect Compose services. Check docker compose config",
    });
    return checks;
  }

  // Compose reports one JSON object per line. Older versions return an array.
  const output = ps.stdout.trim();
  const containers: Container[] = output.startsWith("[")
    ? (JSON.parse(output) as Container[])
    : output
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Container);
  for (const service of services.stdout.trim().split(/\r?\n/).filter(Boolean)) {
    const instances = containers.filter((item) => item.Service === service);
    if (!instances.length) {
      checks.push({
        status: "warn",
        message: `Compose service ${service} has no container`,
      });
    }
    for (const { State, Health, ExitCode } of instances) {
      const failed =
        Health === "unhealthy" ||
        State === "dead" ||
        (State === "exited" && ExitCode !== 0);
      const running = State === "running" && (!Health || Health === "healthy");
      checks.push({
        status: failed ? "fail" : running ? "pass" : "warn",
        message: `Compose service ${service}: ${State}${Health ? ` (${Health})` : ""}`,
      });
    }
  }
  return checks;
}
