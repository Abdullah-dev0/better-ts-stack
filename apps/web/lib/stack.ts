// The stack builder at /builder: the choices it offers, the command they map
// to, the link that shares them, and the files the CLI would write for them
import { MODULE_FILES } from "./stack-files";

export type Framework = "express" | "nestjs" | "nextjs" | "tanstack";
export type Database = "none" | "prisma" | "drizzle" | "mongoose";
export type PackageManager = "npm" | "pnpm" | "bun";
export type Ai = "none" | "vercel" | "tanstack";
export type Payments = "none" | "polar" | "stripe";
export type ApiFramework = "express" | "nestjs" | "none";
export type Owner = "web" | "api";

export interface StackChoices {
  framework: Framework;
  database: Database;
  packageManager: PackageManager;
  ai: Ai;
  payments: Payments;
  // A Turborepo with this framework in apps/web and apiFramework in apps/api
  monorepo: boolean;
  apiFramework: ApiFramework;
  // The monorepo app that runs auth, the database, AI chat, and payments
  owner: Owner;
  useAuth: boolean;
  useDocker: boolean;
  useRateLimit: boolean;
  useCi: boolean;
  useAgents: boolean;
  useVscode: boolean;
}

export const PROJECT_NAME = "my-app";

export const DEFAULT_CHOICES: StackChoices = {
  framework: "nestjs",
  database: "prisma",
  packageManager: "npm",
  ai: "none",
  payments: "none",
  monorepo: false,
  apiFramework: "express",
  owner: "web",
  useAuth: true,
  useDocker: true,
  useRateLimit: false,
  useCi: false,
  useAgents: true,
  useVscode: false,
};

export interface StackOption<T extends string> {
  value: T;
  label: string;
  description: string;
}

export const FRAMEWORK_OPTIONS: (StackOption<Framework> & {
  kind: "backend" | "full-stack";
})[] = [
  {
    value: "express",
    label: "Express",
    kind: "backend",
    description: "Express 5 API server",
  },
  {
    value: "nestjs",
    label: "NestJS",
    kind: "backend",
    description: "NestJS 12 API server",
  },
  {
    value: "nextjs",
    label: "Next.js",
    kind: "full-stack",
    description: "App Router, React 19",
  },
  {
    value: "tanstack",
    label: "TanStack Start",
    kind: "full-stack",
    description: "Vite, Nitro, React 19",
  },
];

export const DATABASE_OPTIONS: StackOption<Database>[] = [
  { value: "none", label: "None", description: "No database" },
  { value: "prisma", label: "Prisma", description: "PostgreSQL ORM" },
  { value: "drizzle", label: "Drizzle", description: "PostgreSQL ORM" },
  { value: "mongoose", label: "Mongoose", description: "MongoDB ODM" },
];

export const AI_OPTIONS: StackOption<Ai>[] = [
  { value: "none", label: "None", description: "No AI chat" },
  {
    value: "vercel",
    label: "Vercel AI SDK",
    description: "Streams through the Vercel AI Gateway",
  },
  {
    value: "tanstack",
    label: "TanStack AI",
    description: "Streams through the OpenAI adapter",
  },
];

export const PAYMENTS_OPTIONS: StackOption<Payments>[] = [
  { value: "none", label: "None", description: "No payments" },
  {
    value: "polar",
    label: "Polar",
    description: "Subscriptions, handles sales tax for you",
  },
  { value: "stripe", label: "Stripe", description: "Subscriptions" },
];

export const API_OPTIONS: StackOption<ApiFramework>[] = [
  {
    value: "express",
    label: "Express api",
    description: "apps/api on Express 5",
  },
  {
    value: "nestjs",
    label: "NestJS api",
    description: "apps/api on NestJS 12",
  },
  { value: "none", label: "No api", description: "apps/web on its own" },
];

export const OWNER_OPTIONS: StackOption<Owner>[] = [
  {
    value: "web",
    label: "Web app",
    description: "apps/web runs auth, the database, AI chat, and payments",
  },
  {
    value: "api",
    label: "Api",
    description: "apps/api runs them, and apps/web asks it for sessions",
  },
];

export const PACKAGE_MANAGER_OPTIONS: (StackOption<PackageManager> & {
  runner: string;
})[] = [
  { value: "npm", label: "npm", runner: "npx", description: "runs with npx" },
  {
    value: "pnpm",
    label: "pnpm",
    runner: "pnpm dlx",
    description: "runs with pnpm dlx",
  },
  { value: "bun", label: "bun", runner: "bunx", description: "runs with bunx" },
];

export function isBackend(framework: Framework): boolean {
  return framework === "express" || framework === "nestjs";
}

// A monorepo with an Express or NestJS app in apps/api
export function hasApiApp(choices: StackChoices): boolean {
  return choices.monorepo && choices.apiFramework !== "none";
}

// Better Auth stores users and sessions, so full-stack auth needs a database,
// unless a monorepo api runs it
export function canUseAuth(choices: StackChoices): boolean {
  return (
    isBackend(choices.framework) ||
    choices.database !== "none" ||
    hasApiApp(choices)
  );
}

// Rate limiting is offered for Express and NestJS, alone or as a monorepo api
export function canUseRateLimit(choices: StackChoices): boolean {
  return isBackend(choices.framework) || hasApiApp(choices);
}

// Better Auth in the web app stores its users in the database, so without one
// the api has to own them
export function mustApiOwn(choices: StackChoices): boolean {
  return choices.useAuth && choices.database === "none";
}

// The payment plugin runs inside Better Auth and keeps customers in the database
export function canUsePayments(choices: StackChoices): boolean {
  return choices.useAuth && canUseAuth(choices) && choices.database !== "none";
}

// Drops options that the CLI would reject for the chosen framework and database
export function normalizeChoices(choices: StackChoices): StackChoices {
  // The web app of a monorepo is Next.js or TanStack Start
  const monorepo = choices.monorepo && !isBackend(choices.framework);
  const base: StackChoices = {
    ...choices,
    monorepo,
    apiFramework: monorepo
      ? choices.apiFramework
      : DEFAULT_CHOICES.apiFramework,
  };
  const normalized: StackChoices = {
    ...base,
    useAuth: base.useAuth && canUseAuth(base),
    useRateLimit: base.useRateLimit && canUseRateLimit(base),
  };
  return {
    ...normalized,
    payments: canUsePayments(normalized) ? normalized.payments : "none",
    owner: !hasApiApp(normalized)
      ? "web"
      : mustApiOwn(normalized)
        ? "api"
        : normalized.owner,
  };
}

// The command for these choices; the package manager comes from the runner,
// so it needs no --pm flag
export function buildCommand(
  choices: StackChoices,
  projectName: string = PROJECT_NAME
): string[] {
  const runner =
    PACKAGE_MANAGER_OPTIONS.find((o) => o.value === choices.packageManager)
      ?.runner ?? "npx";
  const [first, ...rest] = buildArgs(choices, projectName);
  return [`${runner} ${first}`, ...rest];
}

// The command for these choices without its runner (npx, pnpm dlx, bunx), for
// pages that let the reader pick the package manager
export function buildArgs(
  choices: Omit<StackChoices, "packageManager">,
  projectName: string = PROJECT_NAME
): string[] {
  // A bare subcommand would run against the current project.
  const projectPath =
    projectName === "add" || projectName === "upgrade"
      ? `./${projectName}`
      : projectName;
  const parts = [
    `better-ts-stack ${projectPath}`,
    `--framework ${choices.framework}`,
  ];
  if (choices.monorepo)
    parts.push("--monorepo", `--api ${choices.apiFramework}`);
  if (choices.database !== "none") parts.push(`--database ${choices.database}`);
  if (choices.useAuth) parts.push("--auth");
  if (choices.ai !== "none") parts.push(`--ai ${choices.ai}`);
  if (choices.payments !== "none") parts.push(`--payments ${choices.payments}`);
  // The web app owns users and data unless told otherwise
  if (choices.owner === "api") parts.push("--owner api");
  if (choices.useRateLimit) parts.push("--rate-limit");
  if (choices.useDocker) parts.push("--docker");
  if (choices.useCi) parts.push("--ci");
  // AGENTS.md is added by default
  if (!choices.useAgents) parts.push("--no-agents");
  if (choices.useVscode) parts.push("--vscode");
  parts.push("--yes");
  return parts;
}

export type FileSource =
  | "base"
  | "database"
  | "auth"
  | "ai"
  | "monorepo"
  | "docker"
  | "rate-limit"
  | "ci"
  | "agents"
  | "vscode";

export interface ProjectFile {
  path: string;
  source: FileSource;
}

// Files the builder writes itself instead of copying them from a module
const GENERATED_FILES = ["package.json", ".env", ".env.example", "README.md"];

// A monorepo has these at its root only, not in each app
const ROOT_ONLY_FILES = ["pnpm-workspace.yaml"];

// One app of the project: the whole project, or apps/web or apps/api
interface AppChoices extends Omit<StackChoices, "framework"> {
  framework: Framework;
  // The app that runs auth, the database, and AI chat
  isOwner: boolean;
  // A web app that forwards /api/* to the monorepo api
  hasProxy: boolean;
}

// Mirrors selectModules() in apps/cli/src/builder/moduleSelector.ts. The
// payment modules only add packages, so they list no files
function selectModules(app: AppChoices): [string, FileSource][] {
  const { framework } = app;
  const isFullstack = !isBackend(framework);
  const modules: [string, FileSource][] = [[`base/${framework}`, "base"]];
  if (app.database !== "none")
    modules.push([`${app.database}/${framework}`, "database"]);
  if (app.useDocker) modules.push(["docker", "docker"]);
  if (app.useAuth) {
    if (isFullstack) modules.push([`auth-ui/${framework}`, "auth"]);
    modules.push([
      `${app.isOwner ? "auth" : "auth-remote"}/${framework}`,
      "auth",
    ]);
  }
  if (app.ai !== "none") {
    if (isFullstack) modules.push([`ai-page/${app.ai}/${framework}`, "ai"]);
    if (app.isOwner) modules.push([`ai/${app.ai}/${framework}`, "ai"]);
  }
  if (app.payments !== "none" && isFullstack)
    modules.push([`billing-ui/${app.payments}/${framework}`, "auth"]);
  if (app.hasProxy) modules.push([`proxy/${framework}`, "monorepo"]);
  if (app.useRateLimit) modules.push([`rate-limit/${framework}`, "rate-limit"]);
  if (app.useCi) modules.push(["ci", "ci"]);
  if (app.useAgents) modules.push(["agents", "agents"]);
  if (app.useVscode) modules.push(["vscode", "vscode"]);
  return modules;
}

// Mirrors planBuild() in apps/cli/src/builder/buildPlanner.ts
function listAppFiles(app: AppChoices): Map<string, FileSource> {
  // Later modules overwrite files of earlier ones, so each path is listed once
  const files = new Map<string, FileSource>();
  for (const file of GENERATED_FILES) files.set(file, "base");
  if (app.packageManager === "pnpm") files.set("pnpm-workspace.yaml", "base");
  // The CLI writes TanStack Start's route tree for the routes the project has
  if (app.framework === "tanstack") files.set("src/routeTree.gen.ts", "base");
  for (const [id, source] of selectModules(app)) {
    for (const file of MODULE_FILES[id] ?? []) {
      if (!files.has(file)) files.set(file, source);
    }
  }
  return files;
}

// Mirrors getMonorepoApps() in apps/cli/src/builder/monorepoApps.ts and
// planMonorepo() in buildPlanner.ts
function listMonorepoFiles(choices: StackChoices): Map<string, FileSource> {
  const isWebOwner = !hasApiApp(choices) || choices.owner === "web";
  // Each app's Dockerfile is written with the root files, not the module
  const shared = { ...choices, useDocker: false, useCi: false };
  const apps: [string, AppChoices][] = [
    [
      "apps/web",
      {
        ...shared,
        database: isWebOwner ? choices.database : "none",
        useRateLimit: false,
        isOwner: isWebOwner,
        hasProxy: hasApiApp(choices),
      },
    ],
  ];
  if (choices.apiFramework !== "none")
    apps.push([
      "apps/api",
      {
        ...shared,
        framework: choices.apiFramework,
        database: isWebOwner ? "none" : choices.database,
        ai: isWebOwner ? "none" : choices.ai,
        isOwner: !isWebOwner,
        hasProxy: false,
      },
    ]);

  const files = new Map<string, FileSource>();
  for (const file of ROOT_FILES) files.set(file, "monorepo");
  if (choices.packageManager === "pnpm")
    files.set("pnpm-workspace.yaml", "monorepo");
  if (choices.useCi) files.set(".github/workflows/ci.yml", "ci");
  // One Compose file at the root runs both apps, each built from its Dockerfile
  if (choices.useDocker) {
    files.set("docker-compose.yml", "docker");
    files.set(".dockerignore", "docker");
  }
  // VS Code and agents opened at the root read these, next to each app's own
  if (choices.useVscode) {
    files.set(".vscode/settings.json", "vscode");
    files.set(".vscode/extensions.json", "vscode");
  }
  if (choices.useAgents) {
    files.set("AGENTS.md", "agents");
    files.set("CLAUDE.md", "agents");
  }
  for (const [dir, app] of apps) {
    for (const [file, source] of listAppFiles(app))
      if (!ROOT_ONLY_FILES.includes(file)) files.set(`${dir}/${file}`, source);
    if (choices.useDocker) files.set(`${dir}/Dockerfile`, "docker");
  }
  // The owner's database files move into packages/db. Files with a re-export
  // stay at their old path, re-exporting the package
  const ownerDir = isWebOwner ? "apps/web" : "apps/api";
  // An api owns only when there is one
  const ownerFramework = (
    isWebOwner ? choices.framework : choices.apiFramework
  ) as Framework;
  const moved =
    choices.database === "none"
      ? []
      : listDbMoves(choices.database, ownerFramework);
  if (moved.length > 0) {
    for (const [from, to, hasReExport] of moved) {
      if (!hasReExport) files.delete(`${ownerDir}/${from}`);
      files.set(`packages/db/${to}`, "database");
    }
    for (const file of [
      "src/index.ts",
      "package.json",
      "tsconfig.json",
      ".gitignore",
    ])
      files.set(`packages/db/${file}`, "database");
  }
  return files;
}

// Mirrors movedFiles() in apps/cli/src/builder/dbPackage.ts: [from the owner
// app, to packages/db, keeps a re-export at the old path]
function listDbMoves(
  database: Exclude<Database, "none">,
  framework: Framework
): [string, string, boolean][] {
  const lib = { express: "src/lib", tanstack: "src/lib", nextjs: "lib" }[
    framework as "express" | "tanstack" | "nextjs"
  ] as string | undefined;
  if (database === "prisma")
    return [
      ["prisma/schema.prisma", "prisma/schema.prisma", false],
      ["prisma.config.ts", "prisma.config.ts", false],
      ...(lib
        ? [
            [`${lib}/prisma.ts`, "src/client.ts", true] as [
              string,
              string,
              boolean,
            ],
          ]
        : []),
    ];
  if (database === "drizzle")
    return [
      ["drizzle.config.ts", "drizzle.config.ts", false],
      [
        lib ? `${lib}/schema.ts` : "src/database/schema.ts",
        "src/schema.ts",
        true,
      ],
      ...(lib
        ? [[`${lib}/db.ts`, "src/client.ts", true] as [string, string, boolean]]
        : []),
    ];
  // Mongoose in NestJS is its own module, with schemas made by decorators
  if (!lib) return [];
  return [
    [`${lib}/db.ts`, "src/client.ts", true],
    [
      `${framework === "nextjs" ? "models" : "src/models"}/User.ts`,
      "src/models/User.ts",
      true,
    ],
  ];
}

// The files a monorepo has at its root, next to apps/
const ROOT_FILES = ["package.json", "turbo.json", ".gitignore", "README.md"];

export function listProjectFiles(choices: StackChoices): ProjectFile[] {
  const files = choices.monorepo
    ? listMonorepoFiles(choices)
    : listAppFiles({ ...choices, isOwner: true, hasProxy: false });
  return [...files].map(([path, source]) => ({ path, source }));
}

export interface TreeNode {
  name: string;
  path: string;
  source: FileSource;
  children: TreeNode[];
}

// Nests flat paths into folders, folders first, each level sorted by name
export function buildTree(files: ProjectFile[]): TreeNode[] {
  const root: TreeNode = { name: "", path: "", source: "base", children: [] };
  for (const file of files) {
    let node = root;
    const segments = file.path.split("/");
    segments.forEach((name, i) => {
      const path = segments.slice(0, i + 1).join("/");
      let child = node.children.find((c) => c.name === name);
      if (!child) {
        child = { name, path, source: file.source, children: [] };
        node.children.push(child);
      }
      node = child;
    });
  }

  const sort = (nodes: TreeNode[]): TreeNode[] =>
    nodes
      .sort((a, b) => {
        const aIsDir = a.children.length > 0;
        const bIsDir = b.children.length > 0;
        if (aIsDir !== bIsDir) return aIsDir ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map((n) => ({ ...n, children: sort(n.children) }));

  return sort(root.children);
}

// Same rules as projectNameSchema in apps/cli/src/validators/index.ts
export function isValidProjectName(name: string): boolean {
  return (
    /^[a-z0-9-]+$/.test(name) &&
    !name.startsWith("-") &&
    !name.endsWith("-") &&
    name.length <= 214 &&
    !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(name)
  );
}

type Extra = Exclude<FileSource, "base" | "database" | "ai" | "monorepo">;

const EXTRA_KEYS = {
  auth: "useAuth",
  docker: "useDocker",
  "rate-limit": "useRateLimit",
  ci: "useCi",
  agents: "useAgents",
  vscode: "useVscode",
} as const satisfies Record<Extra, keyof StackChoices>;

const EXTRAS = Object.keys(EXTRA_KEYS) as Extra[];

// The query string that reopens the builder with these choices
export function toSearchParams(
  choices: StackChoices,
  projectName: string = PROJECT_NAME
): string {
  const params = new URLSearchParams({
    framework: choices.framework,
    database: choices.database,
    pm: choices.packageManager,
    with: EXTRAS.filter((extra) => choices[EXTRA_KEYS[extra]]).join(","),
  });
  if (choices.monorepo) params.set("monorepo", choices.apiFramework);
  if (choices.owner === "api") params.set("owner", "api");
  if (choices.ai !== "none") params.set("ai", choices.ai);
  if (choices.payments !== "none") params.set("payments", choices.payments);
  if (projectName !== PROJECT_NAME && isValidProjectName(projectName))
    params.set("name", projectName);
  // Commas are safe in a query string and read better unescaped
  return params.toString().replaceAll("%2C", ",");
}

export type SearchParams = Record<string, string | string[] | undefined>;

function pickOption<T extends string>(
  options: readonly StackOption<T>[],
  value: string | string[] | undefined,
  fallback: T
): T {
  return options.find((option) => option.value === value)?.value ?? fallback;
}

// Reads a shared link; anything missing or unknown falls back to the default
export function fromSearchParams(params: SearchParams): {
  choices: StackChoices;
  projectName: string;
} {
  const choices: StackChoices = {
    ...DEFAULT_CHOICES,
    framework: pickOption(
      FRAMEWORK_OPTIONS,
      params.framework,
      DEFAULT_CHOICES.framework
    ),
    database: pickOption(
      DATABASE_OPTIONS,
      params.database,
      DEFAULT_CHOICES.database
    ),
    packageManager: pickOption(
      PACKAGE_MANAGER_OPTIONS,
      params.pm,
      DEFAULT_CHOICES.packageManager
    ),
    ai: pickOption(AI_OPTIONS, params.ai, DEFAULT_CHOICES.ai),
    payments: pickOption(
      PAYMENTS_OPTIONS,
      params.payments,
      DEFAULT_CHOICES.payments
    ),
    monorepo: API_OPTIONS.some((option) => option.value === params.monorepo),
    apiFramework: pickOption(
      API_OPTIONS,
      params.monorepo,
      DEFAULT_CHOICES.apiFramework
    ),
    owner: pickOption(OWNER_OPTIONS, params.owner, DEFAULT_CHOICES.owner),
  };
  if (typeof params.with === "string") {
    const picked = params.with.split(",");
    for (const extra of EXTRAS)
      choices[EXTRA_KEYS[extra]] = picked.includes(extra);
  }
  const name = params.name;
  return {
    choices: normalizeChoices(choices),
    projectName:
      typeof name === "string" && isValidProjectName(name)
        ? name
        : PROJECT_NAME,
  };
}

// Ready-made stacks: buttons in the builder and the recipes on the home page.
// A preset leaves the package manager alone.
export interface StackPreset {
  id: string;
  label: string;
  description: string;
  choices: Omit<StackChoices, "packageManager">;
}

export const STACK_PRESETS: StackPreset[] = [
  {
    id: "minimal",
    label: "minimal api",
    description: "Express with strict TypeScript and nothing else to delete.",
    choices: {
      framework: "express",
      database: "none",
      ai: "none",
      payments: "none",
      monorepo: false,
      apiFramework: "express",
      owner: "web",
      useAuth: false,
      useDocker: false,
      useRateLimit: false,
      useCi: false,
      useAgents: true,
      useVscode: false,
    },
  },
  {
    id: "api",
    label: "production api",
    description:
      "NestJS on PostgreSQL with sign-in, rate limits, Docker, and CI.",
    choices: {
      framework: "nestjs",
      database: "drizzle",
      ai: "none",
      payments: "none",
      monorepo: false,
      apiFramework: "express",
      owner: "web",
      useAuth: true,
      useDocker: true,
      useRateLimit: true,
      useCi: true,
      useAgents: true,
      useVscode: false,
    },
  },
  {
    id: "saas",
    label: "saas starter",
    description:
      "Next.js with Prisma and sign-in, sign-up, and password reset pages.",
    choices: {
      framework: "nextjs",
      database: "prisma",
      ai: "none",
      payments: "none",
      monorepo: false,
      apiFramework: "express",
      owner: "web",
      useAuth: true,
      useDocker: true,
      useRateLimit: false,
      useCi: true,
      useAgents: true,
      useVscode: false,
    },
  },
  {
    id: "vite",
    label: "full-stack on vite",
    description:
      "TanStack Start with Drizzle and Better Auth, served by Nitro.",
    choices: {
      framework: "tanstack",
      database: "drizzle",
      ai: "none",
      payments: "none",
      monorepo: false,
      apiFramework: "express",
      owner: "web",
      useAuth: true,
      useDocker: false,
      useRateLimit: false,
      useCi: false,
      useAgents: true,
      useVscode: true,
    },
  },
];

export function matchesPreset(
  choices: StackChoices,
  preset: StackPreset
): boolean {
  return (
    Object.keys(preset.choices) as (keyof StackPreset["choices"])[]
  ).every((key) => choices[key] === preset.choices[key]);
}

// How many combinations scripts/generate-matrix.cjs builds and CI checks
export function countMatrixCases(): number {
  // Every package manager with and without Docker; npm without Docker gets
  // each AI choice, the other five one AI choice each
  const aiVariants = AI_OPTIONS.length + PACKAGE_MANAGER_OPTIONS.length * 2 - 1;
  let count = 0;
  for (const { value: framework } of FRAMEWORK_OPTIONS) {
    for (const { value: database } of DATABASE_OPTIONS) {
      for (const useAuth of [false, true]) {
        if (!isBackend(framework) && database === "none" && useAuth) continue;
        const rateLimitVariants = isBackend(framework) ? 2 : 1;
        const paymentVariants =
          useAuth && database !== "none" ? PAYMENTS_OPTIONS.length : 1;
        count += rateLimitVariants * aiVariants * paymentVariants;
      }
    }
  }
  // shortcut: mirrors MONOREPO_LAYOUTS by hand (two web frameworks, each alone
  // and in nine layouts with Express or NestJS); update it with that list
  return count + 2 * (1 + 9 * 2);
}
