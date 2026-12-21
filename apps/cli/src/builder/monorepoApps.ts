// The two apps of a monorepo: their folders, ports, and configs
import { PackageManager, ProjectConfig } from "../types";
import { getDbPackage } from "./dbPackage";

export const WEB_PORT = 3000;
export const API_PORT = 3001;
const WEB_URL = `http://localhost:${WEB_PORT}`;

export const TURBO_VERSION = "^2.11.17";

// The root scripts of a monorepo with Docker
export const DOCKER_SCRIPTS = {
  "docker:build": "docker compose build",
  "docker:up": "docker compose up -d --build",
  "docker:down": "docker compose down",
  "docker:logs": "docker compose logs -f",
};

export interface MonorepoApp {
  dir: "apps/web" | "apps/api";
  config: ProjectConfig;
}

// The app that owns users and data gets Better Auth, the database, and the AI
// chat route; without an api the web app owns them. The prompts settle owner
export function getMonorepoApps(config: ProjectConfig): MonorepoApp[] {
  const { apiFramework } = config;
  const isWebOwner = apiFramework === "none" || config.owner === "web";
  const hasDbPackage = getDbPackage(config) !== undefined;
  const shared = {
    packageManager: config.packageManager,
    useAuth: config.useAuth,
    // Each app gets a Dockerfile built from the root; the root holds the
    // Compose file (see generateMonorepoDocker)
    useDocker: config.useDocker,
    // CI runs once at the root; git and the install also run there
    useCi: false,
    useAgents: config.useAgents,
    useVscode: config.useVscode,
    monorepo: false,
    apiFramework: config.apiFramework,
    owner: config.owner,
    initGit: false,
    installDeps: false,
  };

  const web: ProjectConfig = {
    ...shared,
    projectName: "web",
    applicationType: "fullstack",
    framework: config.framework,
    database: isWebOwner ? config.database : "none",
    // The web app shows the chat page; the route runs in the owner
    ai: config.ai,
    // The web app adds the client plugin; the server plugin runs in the owner
    payments: config.payments,
    useRateLimit: false,
    app: {
      role: "web",
      isOwner: isWebOwner,
      envOverrides: {},
      hasDbPackage: hasDbPackage && isWebOwner,
    },
  };

  if (apiFramework === "none") return [{ dir: "apps/web", config: web }];

  const api: ProjectConfig = {
    ...shared,
    projectName: "api",
    applicationType: "backend",
    framework: apiFramework,
    database: isWebOwner ? "none" : config.database,
    ai: isWebOwner ? "none" : config.ai,
    payments: isWebOwner ? "none" : config.payments,
    useRateLimit: config.useRateLimit,
    app: {
      role: "api",
      isOwner: !isWebOwner,
      hasDbPackage: hasDbPackage && !isWebOwner,
      envOverrides: {
        PORT: String(API_PORT),
        // Browsers only call the web app, which forwards to the api; Better
        // Auth trusts the web origin through CORS_ORIGIN
        CORS_ORIGIN: WEB_URL,
        // Email links and OAuth callbacks go to the site the user is on
        ...(config.useAuth && !isWebOwner && { BETTER_AUTH_URL: WEB_URL }),
      },
    },
  };

  return [
    { dir: "apps/web", config: web },
    { dir: "apps/api", config: api },
  ];
}

// Runs a script of one app from the root. No cd and &&, which Windows
// PowerShell 5.1 cannot run
export function runInApp(
  packageManager: PackageManager,
  appDir: string,
  script: string
): string {
  const commands: Record<PackageManager, string> = {
    npm: `npm run ${script} -w ${appDir}`,
    pnpm: `pnpm --dir ${appDir} run ${script}`,
    bun: `bun run --cwd ${appDir} ${script}`,
  };
  return commands[packageManager];
}
