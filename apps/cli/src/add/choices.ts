// The rules for adding modules to a stack, the same ones the create prompts
// follow, applied to a stack that already exists
import {
  AddModule,
  AddRequest,
  buildError,
  getApplicationType,
  StackChoices,
} from "../types";

// True when the stack already has the module
export function hasModule(choices: StackChoices, module: AddModule): boolean {
  const present: Record<AddModule, boolean> = {
    database: choices.database !== "none",
    auth: choices.useAuth,
    ai: choices.ai !== "none",
    payments: choices.payments !== "none",
    docker: choices.useDocker,
    "rate-limit": choices.useRateLimit,
    ci: choices.useCi,
    agents: choices.useAgents,
    vscode: choices.useVscode,
  };
  return present[module];
}

// Why the module needs a database the stack does not have yet, or
// undefined. Better Auth in a web app stores users in the database; an api
// server can run it without one (in memory)
export function needsDatabase(
  choices: StackChoices,
  module: AddModule
): string | undefined {
  if (choices.database !== "none") return undefined;
  const isFullstack = getApplicationType(choices.framework) === "fullstack";
  const hasServer = choices.monorepo && choices.apiFramework !== "none";
  if (module === "payments") return "Payments need a database";
  if (module !== "auth" || !isFullstack) return undefined;
  if (hasServer && choices.owner === "api") return undefined;
  return choices.monorepo
    ? "Auth in the web app needs a database, and this monorepo's web app owns users and data"
    : `Auth for ${choices.framework} needs a database`;
}

// Why the module cannot be added to the stack, or undefined when it can.
// A database the module needs is added with it.
// otherDatabase: a database library the project uses that ours cannot
export function whyNotAddable(
  choices: StackChoices,
  module: AddModule,
  otherDatabase?: string
): string | undefined {
  const isFullstack = getApplicationType(choices.framework) === "fullstack";
  const hasServer = choices.monorepo && choices.apiFramework !== "none";
  if (otherDatabase && choices.database === "none") {
    if (module === "database") {
      return `This project uses ${otherDatabase}. better-ts-stack adds Prisma, Drizzle, or Mongoose, and not a second database library`;
    }
    if (module === "auth" || module === "payments") {
      return `This project uses ${otherDatabase}. Our auth and payments store users through Prisma, Drizzle, or Mongoose: add one of them to the project first`;
    }
  }

  switch (module) {
    case "rate-limit":
      return isFullstack && !hasServer
        ? `Rate limiting is available for Express and NestJS. Better Auth in ${choices.framework} already limits its own endpoints`
        : undefined;
    default:
      return undefined;
  }
}

export interface AddResult {
  choices: StackChoices;
  // The modules the request adds, in a fixed order
  added: AddModule[];
  // The modules the request named that the stack already has
  present: AddModule[];
}

// The stack with the requested modules added. The SDK and the provider must
// be set in the request for "ai" and "payments"
export function applyAddRequest(
  current: StackChoices,
  request: AddRequest,
  otherDatabase?: string
): AddResult {
  const choices = { ...current };
  const added: AddModule[] = [];
  const present: AddModule[] = [];
  const modules = new Set(request.modules);
  if (request.database) modules.add("database");

  // Payments come with auth
  if (modules.has("payments") && !hasModule(current, "payments")) {
    modules.add("auth");
  }
  // Auth and payments bring the database they need
  const reason = [...modules]
    .filter((module) => !hasModule(current, module))
    .map((module) => needsDatabase(current, module))
    .find(Boolean);
  if (reason && !otherDatabase) {
    if (!request.database) {
      throw buildError(
        `${reason}. Choose one with --database: ${addCommand(request, "prisma")} (or drizzle, mongoose)`,
        "INVALID_ARGUMENT"
      );
    }
    modules.add("database");
  }

  // The database goes first and auth next, so the modules after them see
  // them
  const order: AddModule[] = [
    "database",
    "auth",
    "ai",
    "payments",
    "docker",
    "rate-limit",
    "ci",
    "agents",
    "vscode",
  ];
  for (const module of order.filter((m) => modules.has(m))) {
    if (hasModule(choices, module)) {
      if (
        module === "database" &&
        request.database &&
        request.database !== choices.database
      ) {
        throw buildError(
          `The project already uses ${choices.database}`,
          "INVALID_ARGUMENT"
        );
      }
      if (module === "ai" && request.ai && request.ai !== choices.ai) {
        throw buildError(
          `The project already has AI chat with ${choices.ai}`,
          "INVALID_ARGUMENT"
        );
      }
      if (
        module === "payments" &&
        request.payments &&
        request.payments !== choices.payments
      ) {
        throw buildError(
          `The project already has payments with ${choices.payments}`,
          "INVALID_ARGUMENT"
        );
      }
      present.push(module);
      continue;
    }

    const why = whyNotAddable(choices, module, otherDatabase);
    if (why) throw buildError(why, "INVALID_ARGUMENT");

    switch (module) {
      case "database":
        if (!request.database) {
          throw buildError(
            `Choose the database with --database: ${addCommand(request, "prisma")} (or drizzle, mongoose)`,
            "INVALID_ARGUMENT"
          );
        }
        choices.database = request.database;
        break;
      case "auth":
        choices.useAuth = true;
        break;
      case "ai":
        if (!request.ai)
          throw buildError("No AI SDK chosen", "INVALID_ARGUMENT");
        choices.ai = request.ai;
        break;
      case "payments":
        if (!request.payments) {
          throw buildError("No payments provider chosen", "INVALID_ARGUMENT");
        }
        choices.payments = request.payments;
        break;
      case "docker":
        choices.useDocker = true;
        break;
      case "rate-limit":
        choices.useRateLimit = true;
        break;
      case "ci":
        choices.useCi = true;
        break;
      case "agents":
        choices.useAgents = true;
        break;
      case "vscode":
        choices.useVscode = true;
        break;
    }
    added.push(module);
  }

  return { choices, added, present };
}

// The add command for the request, with the database named
export function addCommand(request: AddRequest, database: string): string {
  return [
    "better-ts-stack add",
    ...request.modules,
    ...(request.ai ? [`--ai ${request.ai}`] : []),
    ...(request.payments ? [`--payments ${request.payments}`] : []),
    `--database ${database}`,
  ].join(" ");
}
