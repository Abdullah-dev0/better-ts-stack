import fs from "fs-extra";
import { connect } from "node:net";
import path from "node:path";
import { parseEnv } from "node:util";

import { loadBuildInputs } from "../builder/buildPlanner";
import { DEFAULT_PORT, ProjectConfig } from "../types";
import { checkDatabase } from "./database";
import type { Check } from "./index";

async function readEnv(dir: string, file: string) {
  const target = path.join(dir, file);
  return (await fs.pathExists(target))
    ? parseEnv(await fs.readFile(target, "utf8"))
    : {};
}

// Check whether the local app port is already in use.
function listening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

const REQUIRED = [
  "DATABASE_URL",
  "MONGODB_URI",
  "BETTER_AUTH_URL",
  "BETTER_AUTH_SECRET",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "POLAR_ACCESS_TOKEN",
  "POLAR_WEBHOOK_SECRET",
  "AUTH_URL",
  "API_URL",
];

export async function checkEnvironment(
  dir: string,
  app: ProjectConfig,
  isOurs: boolean,
  migrationDir: string
): Promise<Check[]> {
  const config = isOurs ? app : undefined;
  const checks: Check[] = [];
  const local = await readEnv(dir, ".env");
  if (config?.applicationType !== "backend") {
    Object.assign(local, await readEnv(dir, ".env.local"));
  }
  const expected = config
    ? (await loadBuildInputs(config)).mergedConfig.envVars
    : await readEnv(dir, ".env.example");
  const value = (key: string) => (process.env[key] ?? local[key])?.trim();
  const relevant = (key: string) => key in expected || key in local;

  // An example in a third-party app may include optional settings.
  const missing = Object.keys(expected).filter(
    (key) => !value(key) && (!config || REQUIRED.includes(key))
  );
  if (missing.length) {
    checks.push({
      status: config ? "fail" : "warn",
      message: `Missing or empty in the environment: ${missing.join(", ")}. Review .env.example`,
    });
  }

  const secret = relevant("BETTER_AUTH_SECRET") && value("BETTER_AUTH_SECRET");
  if (
    secret &&
    (secret.length < 32 || secret === "please-change-me-to-a-random-string")
  ) {
    checks.push({
      status: config ? "fail" : "warn",
      message:
        "Replace BETTER_AUTH_SECRET with a random secret of at least 32 characters",
    });
  }
  for (const key of ["BETTER_AUTH_URL", "AUTH_URL", "API_URL"]) {
    if (!relevant(key)) continue;
    const url = value(key);
    if (url && (!URL.canParse(url) || !/^https?:\/\//i.test(url))) {
      checks.push({
        status: config ? "fail" : "warn",
        message: `Set ${key} to an absolute HTTP or HTTPS URL`,
      });
    }
  }
  const proxy = value("API_URL");
  if (config?.app?.role === "web" && proxy && URL.canParse(proxy)) {
    const url = new URL(proxy);
    if (["localhost", "127.0.0.1"].includes(url.hostname)) {
      const api = await readEnv(path.resolve(dir, "../api"), ".env");
      const port = Number(process.env.PORT ?? api.PORT ?? DEFAULT_PORT);
      if (url.port && Number(url.port) !== port) {
        checks.push({
          status: "warn",
          message:
            "API_URL points to a different port than apps/api PORT. Check the local proxy",
        });
      }
    }
  }
  if (config) {
    for (const provider of ["GITHUB", "GOOGLE"]) {
      const id = `${provider}_CLIENT_ID`;
      const key = `${provider}_CLIENT_SECRET`;
      if (id in expected && Boolean(value(id)) !== Boolean(value(key))) {
        checks.push({
          status: "warn",
          message: `Set both ${id} and ${key} to enable sign-in`,
        });
      }
    }
    for (const key of ["AI_GATEWAY_API_KEY", "OPENAI_API_KEY"]) {
      if (key in expected && !value(key))
        checks.push({ status: "warn", message: `Set ${key} to use AI chat` });
    }
  }

  const port = Number(value("PORT") ?? (config ? DEFAULT_PORT : 0));
  if (config || value("PORT") !== undefined) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      checks.push({
        status: "fail",
        message: "PORT must be an integer from 1 to 65535",
      });
    } else if (await listening(port)) {
      checks.push({
        status: "warn",
        message: `Port ${port} is already listening. Check whether the app is running`,
      });
    }
  }

  const database = app.database;
  const mongo =
    database === "mongoose" || (database === "none" && relevant("MONGODB_URI"));
  const key = mongo ? "MONGODB_URI" : "DATABASE_URL";
  if (database !== "none" || relevant(key)) {
    const url = value(key) || (mongo && !isOurs && value("DATABASE_URL"));
    if (url) {
      checks.push(...(await checkDatabase(url, database, migrationDir)));
    } else if (!isOurs && !(key in expected)) {
      checks.push({
        status: "warn",
        message: `Set ${key} to check database connectivity`,
      });
    }
  }
  if (
    Object.keys(expected).length &&
    !checks.some((check) => check.status !== "pass")
  ) {
    checks.push({ status: "pass", message: "Environment settings checked" });
  }
  return checks;
}
