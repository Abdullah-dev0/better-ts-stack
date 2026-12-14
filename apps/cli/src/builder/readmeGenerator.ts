// Writes the README.md of a generated project
import fs from "fs-extra";
import path from "node:path";

import { generateNextSteps } from "../output/nextSteps";
import {
  buildError,
  Database,
  Framework,
  getAppDuties,
  MergedConfig,
  ProjectConfig,
} from "../types";
import { GENERATED_SECRETS } from "./configGenerator";

const DOCS_URL = "https://better-ts-stack.abdullahtech.me/docs";

const FRAMEWORK_LABELS: Record<Framework, string> = {
  express: "Express 5",
  nestjs: "NestJS 12",
  nextjs: "Next.js 16 (App Router)",
  tanstack: "TanStack Start",
};

const DATABASE_LABELS: Record<Exclude<Database, "none">, string> = {
  prisma: "Prisma with PostgreSQL",
  drizzle: "Drizzle with PostgreSQL",
  mongoose: "Mongoose with MongoDB",
};

// Renders rows as a Markdown table; pipes inside cells are escaped
function table(headers: string[], rows: string[][]): string[] {
  const cell = (text: string) => text.replace(/\|/g, "\\|");
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ];
}

// Builds the README content from the project's choices and merged config
export function renderReadme(
  config: ProjectConfig,
  mergedConfig: MergedConfig,
  targetDir: string
): string {
  const isFullstack = config.applicationType === "fullstack";
  // A monorepo app that does not own users and data: Better Auth, the AI chat
  // route, and the payments plugin run in the other app
  const isRemote = !getAppDuties(config).isOwner;
  const lines: string[] = [
    `# ${config.projectName}`,
    "",
    `Created with [better-ts-stack](${DOCS_URL}).`,
    "",
    "## Stack",
    "",
    `- **Framework:** ${FRAMEWORK_LABELS[config.framework]}`,
  ];

  if (config.database !== "none") {
    lines.push(`- **Database:** ${DATABASE_LABELS[config.database]}`);
  }
  if (config.useAuth && isRemote) {
    lines.push(
      isFullstack
        ? "- **Auth:** sign-in pages and a dashboard for Better Auth, which runs in `apps/api`"
        : "- **Auth:** each request's session is checked with `apps/web`, which runs Better Auth; `GET /api/me` is a protected example"
    );
  } else if (config.useAuth) {
    lines.push(
      isFullstack
        ? "- **Auth:** Better Auth with email and password, email verification, password reset, and GitHub and Google sign-in"
        : "- **Auth:** Better Auth on `/api/auth` with email and password, email verification, password reset, GitHub and Google sign-in, and bearer tokens; `GET /api/me` is a protected example"
    );
  }
  if (config.ai !== "none") {
    const sdk = config.ai === "vercel" ? "Vercel AI SDK" : "TanStack AI";
    const where = isFullstack
      ? "to the `/chat` page, whose stop button also cancels the model call"
      : "; closing the request cancels the model call";
    lines.push(
      isRemote
        ? `- **AI chat:** the \`/chat\` page; its ${sdk} route, \`POST /api/chat\`, runs in \`apps/api\``
        : `- **AI chat:** ${sdk} streams replies from \`POST /api/chat\` ${where}${config.useAuth ? ", for signed-in users only" : ""}`
    );
  }
  if (config.payments !== "none" && isRemote) {
    const provider = config.payments === "stripe" ? "Stripe" : "Polar";
    lines.push(
      `- **Payments:** a ${provider} billing card on the dashboard; the plugin, keys, and webhook are in \`apps/api\``
    );
  } else if (config.payments === "stripe") {
    lines.push(
      "- **Payments:** Stripe subscriptions through the Better Auth plugin, with a Stripe customer created on sign-up and the webhook on `POST /api/auth/stripe/webhook`"
    );
  } else if (config.payments === "polar") {
    lines.push(
      "- **Payments:** Polar checkout, customer portal, and webhooks through the Better Auth plugin, with the Polar customer created at the first checkout and the webhook on `POST /api/auth/polar/webhooks`"
    );
  }
  if (config.useRateLimit) {
    lines.push(
      `- **Rate limiting:** 100 requests per client IP in 15 minutes${config.useAuth && !isRemote ? ", and 10 sign-up or login attempts" : ""}`
    );
  }
  if (config.useDocker) {
    lines.push(
      config.app
        ? "- **Docker:** a Dockerfile built from the monorepo root, run by the root Compose file"
        : "- **Docker:** Dockerfile and Compose file"
    );
  }
  if (config.useCi) {
    lines.push(
      "- **CI:** GitHub Actions builds, type-checks, and lints every push to `main` and every pull request"
    );
  }
  if (config.useVscode) {
    lines.push(
      "- **VS Code:** workspace settings and recommended extensions in `.vscode/`"
    );
  }
  if (config.useAgents) {
    lines.push(
      "- **AI agents:** `AGENTS.md` describes the stack, commands, and rules for coding agents"
    );
  }
  lines.push(`- **Package manager:** ${config.packageManager}`, "");

  const steps = generateNextSteps(config, targetDir, false, true);
  lines.push(
    "## Getting started",
    "",
    ...steps.map((step, index) => {
      const isCommand = /^(npm|pnpm|bun|docker) /.test(step);
      return `${index + 1}. ${isCommand ? `\`${step}\`` : step}`;
    }),
    ""
  );

  // "pre" and "post" hooks run on their own, so only the commands to type
  // are listed
  const scripts = Object.entries(mergedConfig.scripts).filter(
    ([name]) => !/^(pre|post)./.test(name)
  );
  if (scripts.length > 0) {
    lines.push(
      "## Scripts",
      "",
      ...table(
        ["Command", "Runs"],
        scripts.map(([name, command]) => [
          `\`${config.packageManager} run ${name}\``,
          `\`${command}\``,
        ])
      ),
      ""
    );
  }

  const envVars = Object.entries(mergedConfig.envVars);
  if (envVars.length > 0) {
    lines.push(
      "## Environment variables",
      "",
      "`.env` holds your local values and is not committed. `.env.example` lists the same variables for other developers.",
      "",
      ...table(
        ["Variable", "Default"],
        envVars.map(([key, value]) => [
          `\`${key}\``,
          GENERATED_SECRETS.includes(key)
            ? "A random value generated in `.env`"
            : `\`${value}\``,
        ])
      ),
      ""
    );
  }

  lines.push(
    "## Learn more",
    "",
    `- [${isFullstack ? "Full-stack" : "Backend"} guide](${DOCS_URL}/modules/${isFullstack ? "frontend" : "backend"})`
  );
  if (config.database !== "none") {
    lines.push(`- [Database guide](${DOCS_URL}/modules/database)`);
  }
  if (config.ai !== "none") {
    lines.push(`- [AI chat guide](${DOCS_URL}/modules/ai)`);
  }
  if (config.payments !== "none") {
    lines.push(`- [Payments guide](${DOCS_URL}/modules/payments)`);
  }
  if (config.useAuth) lines.push(`- [Auth guide](${DOCS_URL}/modules/auth)`);
  if (config.useDocker) {
    lines.push(`- [Docker guide](${DOCS_URL}/modules/docker)`);
  }
  lines.push(`- [Troubleshooting](${DOCS_URL}/troubleshooting)`, "");

  return lines.join("\n");
}

// Writes README.md into the project
export async function generateReadme(
  targetDir: string,
  config: ProjectConfig,
  mergedConfig: MergedConfig
): Promise<void> {
  try {
    await fs.writeFile(
      path.join(targetDir, "README.md"),
      renderReadme(config, mergedConfig, targetDir),
      "utf-8"
    );
  } catch (error) {
    throw buildError(error, "README_ERROR", "Failed to generate README.md");
  }
}
