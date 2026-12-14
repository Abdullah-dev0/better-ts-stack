import fs from "node:fs";
import path from "node:path";

import type { CodeFix } from "../../upgrade/fixes";

// The monorepo root holding a file, when the root has packages/db and the file
// is in one of its apps
function findMonorepoRoot(file: string): string | undefined {
  let dir = path.dirname(file);
  while (dir !== path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "packages/db/package.json"))) {
      const relative = path.relative(dir, file).split(path.sep).join("/");
      return relative.startsWith("apps/") ? dir : undefined;
    }
    dir = path.dirname(dir);
  }
  return undefined;
}

// In a monorepo, Prisma now generates its client in packages/db, not in the
// app that owns the database: imports of the app's generated client go to
// @repo/db, which exports the same names
const fix: CodeFix = {
  description:
    "the generated Prisma client moved to packages/db: import it from @repo/db",
  appliesTo(projectDir) {
    // The record is in package.json, or in better-ts-stack.json before 2.6.0
    interface Stack {
      monorepo?: boolean;
      database?: string;
    }
    const read = <T>(file: string): T | undefined => {
      try {
        return JSON.parse(
          fs.readFileSync(path.join(projectDir, file), "utf-8")
        ) as T;
      } catch {
        return undefined;
      }
    };
    const stack =
      read<{ betterTsStack?: Stack }>("package.json")?.betterTsStack ??
      read<Stack>("better-ts-stack.json");
    return stack?.monorepo === true && stack.database === "prisma";
  },
  run(project) {
    for (const file of project.getSourceFiles()) {
      if (!findMonorepoRoot(file.getFilePath())) continue;
      for (const declaration of [
        ...file.getImportDeclarations(),
        ...file.getExportDeclarations(),
      ]) {
        const specifier = declaration.getModuleSpecifierValue();
        if (
          specifier &&
          /^\.{1,2}\/(?:.*\/)?generated\/(?:prisma\/)?client(?:\.js)?$/.test(
            specifier
          )
        ) {
          declaration.setModuleSpecifier("@repo/db");
        }
      }
    }
  },
};
export default fix;
