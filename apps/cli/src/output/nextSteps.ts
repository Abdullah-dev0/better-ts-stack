import path from "node:path";
import { cwd } from "node:process";

import { getAppDuties, ProjectConfig } from "../types";

const MONGODB_AUTH_SETUP_URL =
  "https://better-ts-stack.abdullahtech.me/docs/modules/database#mongoose-and-mongodb";

// Generates a list of instructions for the user to follow after project
// creation. The README version leaves out the cd step, which only makes
// sense in the terminal
export function generateNextSteps(
  config: ProjectConfig,
  targetDir: string,
  depsInstalled: boolean,
  isForReadme = false
): string[] {
  const steps: string[] = [];
  const isFullstack = config.applicationType === "fullstack";

  // Step 1: cd into project directory, unless it was created in place
  // Quoted when it has spaces, so the command can be pasted as it is
  const relativeDir = path.relative(cwd(), targetDir);
  if (relativeDir && !isForReadme) {
    steps.push(
      /\s/.test(relativeDir) ? `cd "${relativeDir}"` : `cd ${relativeDir}`
    );
  }

  // Step 2: Set environment variables
  steps.push(...getEnvSteps(config));

  // Step 3: Install dependencies if not already done
  if (!depsInstalled) {
    steps.push(`${config.packageManager} install`);
  }

  // Step 4: Database-specific steps. With Docker, Compose runs the database
  const hasDockerDatabase = config.useDocker && config.database !== "none";
  if (hasDockerDatabase) {
    steps.push("docker compose up -d db");
  }

  if (
    (config.database === "prisma" || config.database === "drizzle") &&
    !hasDockerDatabase
  ) {
    steps.push(
      "Ensure PostgreSQL is running locally or update DATABASE_URL in .env"
    );
  }

  if (config.database === "prisma") {
    steps.push(`${config.packageManager} run prisma:generate`);
    steps.push(`${config.packageManager} run prisma:migrate`);
  } else if (config.database === "drizzle") {
    steps.push(`${config.packageManager} run db:generate`);
    steps.push(`${config.packageManager} run db:migrate`);
  } else if (config.database === "mongoose") {
    if (!hasDockerDatabase) {
      steps.push(
        "Ensure MongoDB is running locally or update MONGODB_URI in .env"
      );
    }

    // The Compose database already runs as a replica set
    if (!hasDockerDatabase) steps.push(...getMongoAuthSteps(config));
  }

  // Step 5: Start dev server
  steps.push(`${config.packageManager} run dev`);

  if (config.useAuth) {
    steps.push(
      isFullstack
        ? "Visit /sign-up to create your first account"
        : !getAppDuties(config).isOwner
          ? "Sign up on the web app, then open its /api/me, which it forwards here"
          : "Create a user with POST /api/auth/sign-up/email, then call GET /api/me with the set-auth-token header as a bearer token"
    );
  }

  if (config.ai !== "none" && isFullstack) {
    steps.push("Visit /chat to talk to the model");
  }

  if (config.useDocker) {
    steps.push(
      `To run the app in Docker instead: ${config.packageManager} run docker:up`
    );
  }

  return steps;
}

// The keys and URLs to set in an app's .env: the owner's in a monorepo, which
// calls this with that app's config and path
export function getEnvSteps(config: ProjectConfig, envFile = ".env"): string[] {
  const steps: string[] = [];
  const isFullstack = config.applicationType === "fullstack";
  if (config.database !== "none") {
    steps.push(
      `Review the generated ${envFile} and set your database connection details`
    );
  }

  // A monorepo app that does not own users and data has no Better Auth, model
  // key, or payment keys of its own: they belong to the other app
  const isRemote = !getAppDuties(config).isOwner;

  if (config.useAuth && isRemote) {
    steps.push(
      isFullstack
        ? `Check API_URL in ${envFile}, and list the providers set up in apps/api/.env in AUTH_PROVIDERS`
        : `Check AUTH_URL in ${envFile}, which is the web app's address`
    );
  } else if (config.useAuth) {
    steps.push(
      `Review BETTER_AUTH_URL in ${envFile}, and add GitHub, Google, or Resend keys when you need them`
    );
  }

  if (config.ai === "vercel" && !isRemote) {
    steps.push(
      `Set AI_GATEWAY_API_KEY in ${envFile} (Vercel AI Gateway); AI_MODEL picks the model`
    );
  } else if (config.ai === "tanstack" && !isRemote) {
    steps.push(`Set OPENAI_API_KEY in ${envFile}; AI_MODEL picks the model`);
  }

  if (config.payments === "stripe" && !isRemote) {
    steps.push(
      `Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in ${envFile}, and add your prices to plans in the auth config`
    );
  } else if (config.payments === "polar" && !isRemote) {
    steps.push(
      `Set POLAR_ACCESS_TOKEN and POLAR_WEBHOOK_SECRET in ${envFile}; POLAR_SERVER stays sandbox until you set it to production`
    );
  }
  return steps;
}

// Better Auth's MongoDB adapter uses transactions, which need a replica set
export function getMongoAuthSteps(config: ProjectConfig): string[] {
  if (
    config.database !== "mongoose" ||
    !config.useAuth ||
    config.applicationType !== "fullstack"
  ) {
    return [];
  }
  return [
    "Better Auth uses MongoDB transactions: run MongoDB as a replica set (or use Atlas) " +
      `and create the "user", "session", "account", ${config.payments === "stripe" ? '"verification", and "subscription"' : 'and "verification"'} collections before signing up. ` +
      `See ${MONGODB_AUTH_SETUP_URL}`,
  ];
}
