// What a project already has of each module, found from its dependencies and
// files, so add can say so before it puts a second one next to it
import fs from "fs-extra";
import { readdir } from "node:fs/promises";
import path from "node:path";

import { AddModule } from "../types";

// Packages that do the module's job, by name or by scope ("@clerk/")
const PACKAGES: Partial<Record<AddModule, string[]>> = {
  auth: [
    "better-auth",
    "next-auth",
    "@auth/core",
    "@clerk/",
    "lucia",
    "passport",
    "@nestjs/passport",
    "@kinde-oss/",
    "@supabase/auth-helpers-nextjs",
  ],
  ai: [
    "ai",
    "@ai-sdk/",
    "@tanstack/ai",
    "openai",
    "@anthropic-ai/sdk",
    "langchain",
    "@langchain/",
  ],
  payments: [
    "stripe",
    "@better-auth/stripe",
    "@polar-sh/",
    "@lemonsqueezy/",
    "@paddle/",
  ],
  "rate-limit": [
    "express-rate-limit",
    "@nestjs/throttler",
    "rate-limiter-flexible",
    "@upstash/ratelimit",
  ],
};

// Files that do the module's job
const FILES: Partial<Record<AddModule, string[]>> = {
  docker: [
    "Dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
    "compose.yml",
    "compose.yaml",
  ],
  agents: ["AGENTS.md", "CLAUDE.md"],
  vscode: [".vscode/settings.json"],
};

// Database libraries the auth and payments modules cannot use
const OTHER_DATABASE_PACKAGES: Record<string, string> = {
  typeorm: "TypeORM",
  sequelize: "Sequelize",
  kysely: "Kysely",
  "@mikro-orm/core": "MikroORM",
  knex: "Knex",
};

export interface ProjectScan {
  // What was found for each module, such as "next-auth" or "Dockerfile"
  existing: Partial<Record<AddModule, string[]>>;
  // A database library other than Prisma, Drizzle, and Mongoose
  otherDatabase?: string;
}

export async function scanProject(
  dir: string,
  dependencies: string[]
): Promise<ProjectScan> {
  const existing: ProjectScan["existing"] = {};
  const found = (module: AddModule, what: string) => {
    (existing[module] ??= []).push(what);
  };

  for (const [module, names] of Object.entries(PACKAGES)) {
    for (const name of dependencies) {
      if (
        names.some((n) => (n.endsWith("/") ? name.startsWith(n) : name === n))
      )
        found(module as AddModule, name);
    }
  }
  for (const [module, files] of Object.entries(FILES)) {
    for (const file of files) {
      if (await fs.pathExists(path.join(dir, file)))
        found(module as AddModule, file);
    }
  }
  const workflows = path.join(dir, ".github/workflows");
  if (await fs.pathExists(workflows)) {
    for (const file of await readdir(workflows)) {
      if (/\.ya?ml$/.test(file)) found("ci", `.github/workflows/${file}`);
    }
  }

  const otherDatabase = Object.entries(OTHER_DATABASE_PACKAGES).find(([name]) =>
    dependencies.includes(name)
  )?.[1];
  return { existing, otherDatabase };
}
