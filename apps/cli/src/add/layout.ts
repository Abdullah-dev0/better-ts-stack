// Where a project better-ts-stack did not create keeps its files, so the
// files of a module land in the right folders and import through its alias
import fs from "fs-extra";
import path from "node:path";

import { Framework } from "../types";

export interface ProjectLayout {
  // Moves a path of our template to the same place in the project
  mapPath: (file: string) => string;
  // Rewrites the import alias and the entry file of our template to the
  // project's
  rewriteContent: (file: string, content: string) => string;
  // Notes for the guide, such as a missing import alias
  notes: string[];
}

// The alias each template imports through, and the folder it points to
const TEMPLATE_ALIASES: Partial<Record<Framework, { prefix: string }>> = {
  nextjs: { prefix: "@/" },
  tanstack: { prefix: "~/" },
};

// Next.js folders that move under src/ in a project that uses it
const NEXT_SRC_ENTRIES = ["app", "components", "lib", "hooks"];
const NEXT_SRC_FILES = ["proxy.ts", "middleware.ts"];

const CODE_FILE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;

// JSON with comments and trailing commas, as tsconfig.json allows
export function parseJsonc(text: string): unknown {
  let result = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      result += char;
      if (char === "\\") result += text[++i] ?? "";
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
      result += char;
    } else if (char === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      result += "\n";
    } else if (char === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2);
      if (i === -1) break;
      i++;
    } else {
      result += char;
    }
  }
  return JSON.parse(result.replace(/,(\s*[}\]])/g, "$1"));
}

// The alias that points at the source folder, such as "@/" for "./src/*"
async function readAlias(
  dir: string,
  target: string
): Promise<string | undefined> {
  const file = path.join(dir, "tsconfig.json");
  if (!(await fs.pathExists(file))) return undefined;
  let tsconfig: { compilerOptions?: { paths?: Record<string, string[]> } };
  try {
    tsconfig = parseJsonc(await fs.readFile(file, "utf-8")) as typeof tsconfig;
  } catch {
    return undefined;
  }
  const normalize = (value: string) => value.replace(/^\.\//, "");
  for (const [key, values] of Object.entries(
    tsconfig.compilerOptions?.paths ?? {}
  )) {
    if (
      key.endsWith("/*") &&
      values.some((value) => normalize(value) === normalize(target))
    ) {
      return key.slice(0, -1);
    }
  }
  return undefined;
}

// The entry file of an Express project, from its scripts: "src/server.ts"
async function readExpressEntry(dir: string): Promise<string | undefined> {
  const file = path.join(dir, "package.json");
  if (!(await fs.pathExists(file))) return undefined;
  const { scripts = {}, main } = (await fs.readJson(file)) as {
    scripts?: Record<string, string>;
    main?: string;
  };
  for (const text of [scripts.dev, scripts.start, main]) {
    const name = /(?:src|dist)\/([\w.-]+)\.(?:ts|js)\b/.exec(text ?? "")?.[1];
    if (name) return name;
  }
  return undefined;
}

export async function readLayout(
  dir: string,
  framework: Framework
): Promise<ProjectLayout> {
  const notes: string[] = [];
  let mapPath = (file: string) => file;

  // Our Express app starts in src/index.ts; theirs may be src/server.ts
  if (framework === "express") {
    const entry = await readExpressEntry(dir);
    if (entry && entry !== "index") {
      return {
        mapPath: (file) => (file === "src/index.ts" ? `src/${entry}.ts` : file),
        rewriteContent: (_, content) =>
          content.replace(/\bdist\/index\.js\b/g, `dist/${entry}.js`),
        notes,
      };
    }
  }

  // create-next-app asks whether to use src/; our template does not
  let sourceFolder = "./*";
  if (
    framework === "nextjs" &&
    (await fs.pathExists(path.join(dir, "src/app")))
  ) {
    sourceFolder = "./src/*";
    mapPath = (file) =>
      NEXT_SRC_ENTRIES.includes(file.split("/")[0]) ||
      NEXT_SRC_FILES.includes(file)
        ? `src/${file}`
        : file;
  }
  if (framework === "tanstack") sourceFolder = "./src/*";

  const ours = TEMPLATE_ALIASES[framework];
  if (!ours) return { mapPath, rewriteContent: (_, c) => c, notes };

  const theirs = await readAlias(dir, sourceFolder);
  if (!theirs) {
    notes.push(
      `The new files import through the "${ours.prefix}" alias. Add it to compilerOptions.paths in tsconfig.json: "${ours.prefix}*": ["${sourceFolder}"]`
    );
  }
  const alias = theirs ?? ours.prefix;
  const pattern = new RegExp(
    `((?:from|import)\\s*\\(?\\s*["'])${ours.prefix.replace("/", "\\/")}`,
    "g"
  );
  return {
    mapPath,
    rewriteContent: (file, content) =>
      alias === ours.prefix || !CODE_FILE.test(file)
        ? content
        : content.replace(pattern, `$1${alias}`),
    notes,
  };
}
