// Command-line flag parsing; every flag is optional and falls back to a prompt
import { parseArgs } from "node:util";

import {
  AddModule,
  addModuleOptions,
  AddRequest,
  aiOptions,
  AiSdk,
  ApiFramework,
  apiFrameworkOptions,
  backendFrameworkOptions,
  buildError,
  Database,
  DataOwner,
  Framework,
  frontendFrameworkOptions,
  ownerOptions,
  PackageManager,
  packageManagerOptions,
  Payments,
  paymentsOptions,
  StackChoices,
} from "./types";

const FRAMEWORKS: Framework[] = [
  ...backendFrameworkOptions,
  ...frontendFrameworkOptions,
].map((option) => option.value);
const DATABASES: Database[] = ["none", "prisma", "drizzle", "mongoose"];
const API_FRAMEWORKS: ApiFramework[] = apiFrameworkOptions.map(
  (option) => option.value
);
const OWNERS: DataOwner[] = ownerOptions.map((option) => option.value);
const AI_SDKS: AiSdk[] = aiOptions.map((option) => option.value);
const PAYMENTS: Payments[] = paymentsOptions.map((option) => option.value);
const PACKAGE_MANAGERS: PackageManager[] = packageManagerOptions.map(
  (option) => option.value
);

export const HELP_TEXT = `Usage: better-ts-stack [project-path] [options]
       better-ts-stack doctor [options]            (see doctor --help)
       better-ts-stack add [module...] [options]   (see add --help)
       better-ts-stack upgrade [options]           (see upgrade --help)

Options left out are asked interactively, unless --yes is given.

  --framework <name>      ${FRAMEWORKS.join(" | ")} (the web app in a monorepo)
  --monorepo              Turborepo with apps/web and apps/api
  --api <name>            ${API_FRAMEWORKS.join(" | ")}: the api of a monorepo
  --owner <app>           ${OWNERS.join(" | ")}: the monorepo app that owns users and data
                          (auth, database, AI chat route)
  --database <name>       ${DATABASES.join(" | ")}
  --pm <name>             ${PACKAGE_MANAGERS.join(" | ")}
  --auth, --no-auth       Add authentication
  --ai <name>             ${AI_SDKS.join(" | ")}: a streaming AI chat endpoint
  --payments <name>       ${PAYMENTS.join(" | ")}: subscriptions (needs --auth and
                          a database)
  --docker, --no-docker   Add Docker files
  --rate-limit, --no-rate-limit
                          Add rate limiting (Express and NestJS)
  --ci, --no-ci           Add a GitHub Actions workflow
  --no-agents             Leave out AGENTS.md for AI coding agents (added by
                          default)
  --vscode, --no-vscode   Add VS Code settings and recommended extensions
  --git, --no-git         Initialize a git repository
  --install, --no-install Install dependencies
  -y, --yes               Use defaults for missing options and skip confirmation
  --dry-run               List the files, dependencies, scripts, environment
                          variables, and commands without writing anything
  -h, --help              Show this help
  -v, --version           Show the version

Examples:
  better-ts-stack my-api --framework nestjs --database prisma --auth --yes
  better-ts-stack . --framework nextjs --database drizzle --pm pnpm
  better-ts-stack my-app --monorepo --framework nextjs --api express --database prisma --auth --yes
`;

const ADD_MODULES: AddModule[] = addModuleOptions.map((option) => option.value);

export const ADD_HELP_TEXT = `Usage: better-ts-stack add [module...] [options]

Adds modules to an Express, NestJS, Next.js, or TanStack Start project. It
creates the new files and adds the new dependencies, scripts, and .env keys.
--yes keeps files with conflicting names. Use --overwrite to replace them.

In a project made with better-ts-stack (betterTsStack in package.json), files
you have not changed are updated, and changes to files you edited go to
better-ts-stack-add.patch. In any other project, your own files are kept and
better-ts-stack-add.md says how to wire the modules into them.

Modules: ${ADD_MODULES.join(" | ")}
Modules left out are asked interactively, unless --yes is given.

  --ai <name>             ${AI_SDKS.filter((sdk) => sdk !== "none").join(" | ")}: the SDK of the AI chat
  --payments <name>       ${PAYMENTS.filter((provider) => provider !== "none").join(" | ")} (adds auth too)
  --database <name>       ${DATABASES.filter((name) => name !== "none").join(" | ")}: the database,
                          added with auth and payments when the project
                          has none
  --cwd <path>            The project (default: the current directory)
  --overwrite             Replace files you edited and your app's own files
                          with ours, instead of a patch or a guide
  --install, --no-install Install dependencies (with --yes: when node_modules
                          exists)
  -y, --yes               Skip confirmation
  --dry-run               List the changes without writing anything
  -h, --help              Show this help

Examples:
  better-ts-stack add auth
  better-ts-stack add docker ci --yes
  better-ts-stack add ai --ai vercel --cwd my-app
  better-ts-stack add auth --database prisma --yes
`;

export const UPGRADE_HELP_TEXT = `Usage: better-ts-stack upgrade [options]

Brings a project made with an older better-ts-stack up to this version's
templates. It makes the project as the old version made it and as this one
makes it, and merges the difference into your files: files you did not change
are updated, your edits are kept and merged, and where you and the new version
changed the same lines the file gets git conflict markers. When conflicts are
left, better-ts-stack-upgrade.md says how to finish, for you or your coding
agent.

The project needs a git repository with no uncommitted changes. The result is
committed on a new branch, better-ts-stack/upgrade-<version>, so going back is
switching branches. Then it installs and runs type:check and build.

  --cwd <path>            The project (default: the current directory)
  --overwrite             Replace files you edited with ours instead of
                          merging
  --no-branch             Stay on the current branch, and do not commit
  --no-verify             Do not install, type-check, and build at the end
  --install, --no-install Install dependencies (default: with the check)
  -y, --yes               Skip confirmation
  --dry-run               List the changes without writing anything
  -h, --help              Show this help

Examples:
  npx better-ts-stack@latest upgrade
  npx better-ts-stack@latest upgrade --dry-run
`;

export interface UpgradeArgs {
  cwd?: string;
  overwrite: boolean;
  // Work on a new branch and commit there
  useBranch: boolean;
  // Install, type-check, and build at the end
  verify: boolean;
  installDeps?: boolean;
}

export interface AddArgs {
  request: AddRequest;
  cwd?: string;
  overwrite: boolean;
  installDeps?: boolean;
}

export const DOCTOR_HELP_TEXT = `Usage: better-ts-stack doctor [options]

Check an Express, NestJS, Next.js, or TanStack Start project without changing
files. Checks dependencies, environment variables, database connectivity,
pending PostgreSQL migrations and Docker health. Connects to configured
databases, including remote hosts. Run only in projects you trust.
Generated projects also get template and upgrade checks.

  --cwd <path>   Project folder (default: the current directory)
  --json         Print a machine-readable report
  -h, --help     Show help

Exit code 1 means a check failed or the project could not be read.
`;

export interface DoctorArgs {
  cwd?: string;
  json: boolean;
}

export interface CliArgs {
  doctor?: DoctorArgs;
  // Set when the command is "add"
  add?: AddArgs;
  // Set when the command is "upgrade"
  upgrade?: UpgradeArgs;
  projectPath?: string;
  choices: Partial<StackChoices>;
  yes: boolean;
  dryRun: boolean;
  help: boolean;
  version: boolean;
}

function parseChoice<T extends string>(
  flag: string,
  value: string | undefined,
  allowed: T[]
): T | undefined {
  if (value === undefined) return undefined;
  if (!allowed.includes(value as T)) {
    throw buildError(
      `Invalid value "${value}" for --${flag}. Use one of: ${allowed.join(", ")}`,
      "INVALID_ARGUMENT"
    );
  }
  return value as T;
}

// better-ts-stack add [module...]: the flags of the add command
function parseAddArgs(argv: string[]): CliArgs {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      allowNegative: true,
      options: {
        ai: { type: "string" },
        payments: { type: "string" },
        database: { type: "string" },
        cwd: { type: "string" },
        overwrite: { type: "boolean" },
        install: { type: "boolean" },
        yes: { type: "boolean", short: "y" },
        "dry-run": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    throw buildError(error, "INVALID_ARGUMENT");
  }
  const { values, positionals } = parsed;

  for (const name of positionals) {
    if (!ADD_MODULES.includes(name as AddModule)) {
      throw buildError(
        `"${name}" cannot be added. Use one of: ${ADD_MODULES.join(", ")}`,
        "INVALID_ARGUMENT"
      );
    }
  }
  const modules = new Set(positionals as AddModule[]);
  // --ai and --payments name the variant, and add the module on their own
  const ai = parseChoice(
    "ai",
    values.ai,
    AI_SDKS.filter((sdk) => sdk !== "none")
  );
  const payments = parseChoice(
    "payments",
    values.payments,
    PAYMENTS.filter((provider) => provider !== "none")
  );
  const database = parseChoice(
    "database",
    values.database,
    DATABASES.filter((name) => name !== "none")
  );
  if (ai) modules.add("ai");
  if (payments) modules.add("payments");
  if (database) modules.add("database");

  return {
    add: {
      request: { modules: [...modules], ai, payments, database },
      cwd: values.cwd,
      overwrite: values.overwrite ?? false,
      installDeps: values.install,
    },
    choices: {},
    yes: values.yes ?? false,
    dryRun: values["dry-run"] ?? false,
    help: values.help ?? false,
    version: false,
  };
}

// better-ts-stack upgrade: the flags of the upgrade command
function parseUpgradeArgs(argv: string[]): CliArgs {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: false,
      allowNegative: true,
      options: {
        cwd: { type: "string" },
        overwrite: { type: "boolean" },
        branch: { type: "boolean" },
        verify: { type: "boolean" },
        install: { type: "boolean" },
        yes: { type: "boolean", short: "y" },
        "dry-run": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    throw buildError(error, "INVALID_ARGUMENT");
  }
  const { values } = parsed;
  return {
    upgrade: {
      cwd: values.cwd,
      overwrite: values.overwrite ?? false,
      useBranch: values.branch ?? true,
      verify: values.verify ?? true,
      installDeps: values.install,
    },
    choices: {},
    yes: values.yes ?? false,
    dryRun: values["dry-run"] ?? false,
    help: values.help ?? false,
    version: false,
  };
}

export function parseCliArgs(argv: string[]): CliArgs {
  // Prefix a project named after a command with ./ to create it.
  if (argv[0] === "doctor") {
    let parsed;
    try {
      parsed = parseArgs({
        args: argv.slice(1),
        options: {
          cwd: { type: "string" },
          json: { type: "boolean" },
          help: { type: "boolean", short: "h" },
        },
      });
    } catch (error) {
      throw buildError(error, "INVALID_ARGUMENT");
    }
    const { cwd, json, help } = parsed.values;
    return {
      doctor: { cwd, json: json ?? false },
      choices: {},
      yes: false,
      dryRun: false,
      help: help ?? false,
      version: false,
    };
  }
  if (argv[0] === "add") return parseAddArgs(argv.slice(1));
  if (argv[0] === "upgrade") return parseUpgradeArgs(argv.slice(1));

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      allowNegative: true,
      options: {
        framework: { type: "string" },
        monorepo: { type: "boolean" },
        api: { type: "string" },
        owner: { type: "string" },
        database: { type: "string" },
        pm: { type: "string" },
        auth: { type: "boolean" },
        ai: { type: "string" },
        payments: { type: "string" },
        docker: { type: "boolean" },
        "rate-limit": { type: "boolean" },
        ci: { type: "boolean" },
        agents: { type: "boolean" },
        vscode: { type: "boolean" },
        git: { type: "boolean" },
        install: { type: "boolean" },
        yes: { type: "boolean", short: "y" },
        "dry-run": { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    throw buildError(error, "INVALID_ARGUMENT");
  }

  const { values, positionals } = parsed;
  if (positionals.length > 1) {
    throw buildError(
      `Expected one project path, got: ${positionals.join(" ")}`,
      "INVALID_ARGUMENT"
    );
  }

  const choices: Partial<StackChoices> = {
    framework: parseChoice("framework", values.framework, FRAMEWORKS),
    monorepo: values.monorepo,
    apiFramework: parseChoice("api", values.api, API_FRAMEWORKS),
    owner: parseChoice("owner", values.owner, OWNERS),
    database: parseChoice("database", values.database, DATABASES),
    packageManager: parseChoice("pm", values.pm, PACKAGE_MANAGERS),
    useAuth: values.auth,
    ai: parseChoice("ai", values.ai, AI_SDKS),
    payments: parseChoice("payments", values.payments, PAYMENTS),
    useDocker: values.docker,
    useRateLimit: values["rate-limit"],
    useCi: values.ci,
    useAgents: values.agents,
    useVscode: values.vscode,
    initGit: values.git,
    installDeps: values.install,
  };

  return {
    projectPath: positionals[0],
    // Keep only the flags that were passed, so the rest can take defaults
    choices: Object.fromEntries(
      Object.entries(choices).filter(([, value]) => value !== undefined)
    ),
    yes: values.yes ?? false,
    dryRun: values["dry-run"] ?? false,
    help: values.help ?? false,
    version: values.version ?? false,
  };
}
