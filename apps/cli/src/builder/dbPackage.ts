// packages/db in a monorepo: the database schema, client, and models move out
// of the app that owns users and data into @repo/db, which both apps can
// import. The owner keeps a file at each old path that re-exports the package,
// so auth, payments, and the user's own imports go on working
import fs from "fs-extra";
import path from "node:path";

import { getModule } from "../modules/registry";
import { PackageManager, ProjectConfig } from "../types";

export const DB_PACKAGE_DIR = "packages/db";
export const DB_PACKAGE_NAME = "@repo/db";

// A file of the owner app that moves into the package. With a re-export, the
// old path keeps a file that re-exports it from the package
export interface MovedFile {
  from: string;
  to: string;
  hasReExport: boolean;
}

export interface DbPackage {
  // The owner app's folder: apps/web or apps/api
  ownerDir: string;
  moved: MovedFile[];
  // Folders of the user's own files that move too: their migrations
  movedFolders: { from: string; to: string }[];
  scripts: Record<string, string>;
}

type Database = Exclude<ProjectConfig["database"], "none">;

// The folder each framework keeps its database files in
const LIB_DIRS: Record<string, string> = {
  express: "src/lib",
  tanstack: "src/lib",
  nextjs: "lib",
};

function movedFiles(database: Database, framework: string): MovedFile[] {
  const lib = LIB_DIRS[framework];
  const move = (from: string, to: string, hasReExport = true) => ({
    from,
    to,
    hasReExport,
  });
  if (database === "prisma") {
    return [
      move("prisma/schema.prisma", "prisma/schema.prisma", false),
      move("prisma.config.ts", "prisma.config.ts", false),
      // NestJS makes its client in a provider, which stays in the app
      ...(lib ? [move(`${lib}/prisma.ts`, "src/client.ts")] : []),
    ];
  }
  if (database === "drizzle") {
    return [
      move("drizzle.config.ts", "drizzle.config.ts", false),
      lib
        ? move(`${lib}/schema.ts`, "src/schema.ts")
        : move("src/database/schema.ts", "src/schema.ts"),
      ...(lib ? [move(`${lib}/db.ts`, "src/client.ts")] : []),
    ];
  }
  // Mongoose in NestJS is its own module, with schemas made by decorators
  if (!lib) return [];
  const models = framework === "nextjs" ? "models" : "src/models";
  return [
    move(`${lib}/db.ts`, "src/client.ts"),
    move(`${models}/User.ts`, "src/models/User.ts"),
  ];
}

const SCRIPTS: Record<Database, Record<string, string>> = {
  prisma: {
    build: "prisma generate && tsc",
    dev: "prisma generate && tsc --watch --preserveWatchOutput",
    "type:check": "prisma generate && tsc --noEmit",
    "db:generate": "prisma generate",
    "db:migrate": "prisma migrate dev",
    "db:push": "prisma db push",
    "db:studio": "prisma studio",
  },
  drizzle: {
    build: "tsc",
    dev: "tsc --watch --preserveWatchOutput",
    "type:check": "tsc --noEmit",
    "db:generate": "drizzle-kit generate",
    "db:migrate": "drizzle-kit migrate",
    "db:push": "drizzle-kit push",
    "db:studio": "drizzle-kit studio",
  },
  mongoose: {
    build: "tsc",
    dev: "tsc --watch --preserveWatchOutput",
    "type:check": "tsc --noEmit",
  },
};

// The package a monorepo gets, or undefined without a database
export function getDbPackage(config: ProjectConfig): DbPackage | undefined {
  if (!config.monorepo || config.database === "none") return undefined;
  const isWebOwner = config.apiFramework === "none" || config.owner === "web";
  const framework = isWebOwner ? config.framework : config.apiFramework;
  const moved = movedFiles(config.database, framework);
  if (moved.length === 0) return undefined;
  const ownerDir = isWebOwner ? "apps/web" : "apps/api";
  const migrations: Partial<Record<Database, string>> = {
    prisma: "prisma/migrations",
    drizzle: "migrations",
  };
  const folder = migrations[config.database];
  return {
    ownerDir,
    moved,
    movedFolders: folder ? [{ from: folder, to: folder }] : [],
    scripts: SCRIPTS[config.database],
  };
}

// The packages of each database; the versions come from the owner app
const PACKAGES: Record<Database, { dependencies: string[]; dev: string[] }> = {
  prisma: {
    dependencies: ["@prisma/adapter-pg", "@prisma/client", "dotenv"],
    dev: ["@types/node", "prisma", "typescript"],
  },
  drizzle: {
    dependencies: ["dotenv", "drizzle-orm", "pg"],
    dev: ["@types/node", "@types/pg", "drizzle-kit", "typescript"],
  },
  mongoose: {
    dependencies: ["mongoose"],
    dev: ["@types/node", "typescript"],
  },
};

// Tools that now run in the package, not in the owner app
const MOVED_DEV_DEPENDENCIES = ["prisma", "drizzle-kit"];

const TSCONFIG = {
  compilerOptions: {
    target: "ES2022",
    module: "NodeNext",
    moduleResolution: "NodeNext",
    outDir: "dist",
    rootDir: "src",
    declaration: true,
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    types: ["node"],
  },
  include: ["src"],
};

const PRISMA_GENERATOR = `generator client {
  provider            = "prisma-client"
  output              = "../src/generated/prisma"
  moduleFormat        = "esm"
  importFileExtension = "js"
}`;

export function workspaceVersion(packageManager: PackageManager): string {
  return packageManager === "npm" ? "*" : "workspace:*";
}

// How the package's copy of a file differs from the owner app's: its imports
// and the paths of the config files
function rewriteMovedFile(file: MovedFile, content: string, pkg: DbPackage) {
  const env = `../../${pkg.ownerDir}/.env`;
  if (file.to === "prisma/schema.prisma") {
    return content.replace(/generator client \{[\s\S]*?\n\}/, PRISMA_GENERATOR);
  }
  if (file.to === "prisma.config.ts") {
    // The .env stays in the owner app
    return content.replace(
      'import "dotenv/config";\nimport { defineConfig } from "prisma/config";\n',
      `import { config } from "dotenv";\nimport { defineConfig } from "prisma/config";\n\nconfig({ path: "${env}" });\n`
    );
  }
  if (file.to === "drizzle.config.ts") {
    return content
      .replace(/config\(\{ path: "\.env" \}\);/, `config({ path: "${env}" });`)
      .replace(/schema: "[^"]*"/, 'schema: "./src/schema.ts"');
  }
  return content
    .replace(
      /from "(?:\.\.?\/)+generated\/(?:prisma\/)?client(?:\.js)?"/g,
      'from "./generated/prisma/client.js"'
    )
    .replace(/from "\.\/schema(?:\.js)?"/g, 'from "./schema.js"');
}

function reExport(file: MovedFile, content: string): string {
  const subpath = `${DB_PACKAGE_NAME}/${file.to.replace(/^src\//, "").replace(/\.ts$/, "")}`;
  const lines = [
    `// Moved to ${DB_PACKAGE_DIR}/${file.to}; this file keeps the old imports working`,
    `export * from "${subpath}";`,
  ];
  if (/^export default /m.test(content)) {
    lines.push(`export { default } from "${subpath}";`);
  }
  return lines.join("\n") + "\n";
}

function sortKeys(record: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record).sort(([a], [b]) => a.localeCompare(b))
  );
}

// Moves the owner's database files into packages/db and writes the package
export async function generateDbPackage(
  targetDir: string,
  config: ProjectConfig
): Promise<void> {
  const pkg = getDbPackage(config);
  if (!pkg || config.database === "none") return;
  const ownerDir = path.join(targetDir, pkg.ownerDir);
  const packageDir = path.join(targetDir, DB_PACKAGE_DIR);
  // The TanStack Mongoose client loads .env itself, so the package needs dotenv
  let importsDotenv = false;

  for (const file of pkg.moved) {
    const source = path.join(ownerDir, file.from);
    // Some templates have Windows line endings in a Windows checkout
    const content = (await fs.readFile(source, "utf-8")).replace(/\r\n/g, "\n");
    importsDotenv ||= /from "dotenv|import "dotenv/.test(content);
    await fs.outputFile(
      path.join(packageDir, file.to),
      rewriteMovedFile(file, content, pkg)
    );
    if (file.hasReExport) {
      await fs.writeFile(source, reExport(file, content));
    } else {
      await fs.remove(source);
    }
  }
  // The NestJS Prisma provider builds the client the package generates
  const prismaService = path.join(ownerDir, "src/prisma/prisma.service.ts");
  if (await fs.pathExists(prismaService)) {
    const content = await fs.readFile(prismaService, "utf-8");
    await fs.writeFile(
      prismaService,
      content.replace(
        /from "\.\.\/generated\/prisma\/client\.js"/,
        `from "${DB_PACKAGE_NAME}"`
      )
    );
  }

  const index = pkg.moved
    .filter((file) => file.to.startsWith("src/"))
    .map(
      (file) =>
        `export * from "./${file.to.replace(/^src\//, "").replace(/\.ts$/, ".js")}";`
    );
  if (config.database === "prisma") {
    index.unshift('export * from "./generated/prisma/client.js";');
  }
  // NestJS with Prisma moves nothing into src/, so the folder may not exist yet
  await fs.outputFile(
    path.join(packageDir, "src/index.ts"),
    index.join("\n") + "\n"
  );

  // The owner keeps its runtime packages, which its own files import, and
  // hands the database tools to the package
  const ownerManifestPath = path.join(ownerDir, "package.json");
  const ownerManifest = (await fs.readJson(ownerManifestPath)) as Manifest;
  const versions: Record<string, string> = {
    ...ownerManifest.devDependencies,
    ...ownerManifest.dependencies,
  };
  // dotenv comes with the Drizzle module wherever the owner lacks it
  const drizzleConfig = (await fs.readJson(
    path.join((await getModule("drizzle/express")).path, "config.json")
  )) as Manifest;
  versions.dotenv ??= drizzleConfig.dependencies?.dotenv ?? "";
  const pick = (names: string[]) =>
    sortKeys(
      Object.fromEntries(
        names
          .filter((name) => versions[name])
          .map((name) => [name, versions[name]])
      )
    );
  const { dev } = PACKAGES[config.database];
  const dependencies = [...PACKAGES[config.database].dependencies];
  if (importsDotenv && !dependencies.includes("dotenv")) {
    dependencies.push("dotenv");
  }
  await fs.writeFile(
    path.join(packageDir, "package.json"),
    JSON.stringify(
      {
        name: DB_PACKAGE_NAME,
        version: "1.0.0",
        private: true,
        type: "module",
        exports: {
          ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
          "./*": { types: "./dist/*.d.ts", default: "./dist/*.js" },
        },
        scripts: pkg.scripts,
        dependencies: pick(dependencies),
        devDependencies: pick(dev),
      },
      null,
      2
    ) + "\n"
  );
  await fs.writeFile(
    path.join(packageDir, "tsconfig.json"),
    JSON.stringify(TSCONFIG, null, 2) + "\n"
  );
  await fs.writeFile(
    path.join(packageDir, ".gitignore"),
    "node_modules\ndist\nsrc/generated\n"
  );

  const scripts = ownerManifest.scripts ?? {};
  for (const [name, script] of Object.entries(scripts)) {
    if (/\bprisma\b|drizzle-kit/.test(script)) delete scripts[name];
  }
  for (const name of MOVED_DEV_DEPENDENCIES) {
    delete ownerManifest.devDependencies?.[name];
  }
  ownerManifest.dependencies = sortKeys({
    ...ownerManifest.dependencies,
    [DB_PACKAGE_NAME]: workspaceVersion(config.packageManager),
  });
  await fs.writeFile(
    ownerManifestPath,
    JSON.stringify(ownerManifest, null, 2) + "\n"
  );
}

interface Manifest {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

// What upgrade moves in a monorepo made before packages/db: paths from the
// project root
export function getDbPackageMoves(config: ProjectConfig): ChangeMoves {
  const pkg = getDbPackage(config);
  if (!pkg) return { files: [], folders: [] };
  const from = (file: string) => `${pkg.ownerDir}/${file}`;
  const to = (file: string) => `${DB_PACKAGE_DIR}/${file}`;
  return {
    files: pkg.moved.map((file) => ({
      from: from(file.from),
      to: to(file.to),
    })),
    folders: pkg.movedFolders.map((folder) => ({
      from: from(folder.from),
      to: to(folder.to),
    })),
  };
}

export interface ChangeMoves {
  files: { from: string; to: string }[];
  folders: { from: string; to: string }[];
}

// The files the package has, for --dry-run and the website
export function listDbPackageFiles(pkg: DbPackage): string[] {
  const files = pkg.moved.map((file) => `${DB_PACKAGE_DIR}/${file.to}`);
  files.push(
    `${DB_PACKAGE_DIR}/src/index.ts`,
    `${DB_PACKAGE_DIR}/package.json`,
    `${DB_PACKAGE_DIR}/tsconfig.json`,
    `${DB_PACKAGE_DIR}/.gitignore`
  );
  return files;
}
