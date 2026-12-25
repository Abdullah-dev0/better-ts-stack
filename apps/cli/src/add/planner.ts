// Works out how adding modules changes a project. The project is generated
// twice in a temporary folder, as it was and with the modules added, and the
// difference between the two is brought into the user's files without
// touching anything they wrote
import { createTwoFilesPatch } from "diff";
import fs from "fs-extra";
import { spawnSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import { builtinModules } from "node:module";
import os from "node:os";
import path from "node:path";

import { build } from "../builder";
import { LEGACY_STACK_FILE, STACK_KEY } from "../builder/configGenerator";
import { ChangeMoves } from "../builder/dbPackage";
import { ROUTE_TREE_FILE } from "../builder/routeTree";
import {
  buildError,
  Framework,
  getApplicationType,
  ProjectConfig,
  StackChoices,
} from "../types";
import { ProjectLayout } from "./layout";
import { addPackageEntries, mergeEnvFile, mergePackageJson } from "./merge";

// Where the changes to files the user edited are written
export const PATCH_FILE = "better-ts-stack-add.patch";
// Where the steps to wire a module into a project we did not create go
export const GUIDE_FILE = "better-ts-stack-add.md";

export interface AddPlan {
  // Paths relative to the project, with forward slashes
  created: string[];
  // Files the user had not changed, replaced with their new version
  updated: string[];
  // package.json and .env files that get new entries
  merged: string[];
  // Edited files whose changes are in the patch instead
  patched: string[];
  // Files left alone, with the reason
  skipped: { file: string; reason: string }[];
  // package.json values the user changed and the new stack changes too
  conflicts: string[];
  // New .env keys, by file
  envKeys: Record<string, string[]>;
  // True when a package.json gets new dependencies
  hasNewDependencies: boolean;
  // The name the patch is written under, when there is one
  patchFile?: string;
  // Files that exist with other content: replaced only if the user says so
  asks: { file: string; content: string }[];
  // Files of the project replaced because of --overwrite
  replaced: string[];
  // Files whose change is described in the guide instead
  guided: string[];
  // Schema files that get the module's tables added at the end
  appended: string[];
  // The name the guide is written under, when there is one
  guideFile?: string;
  // Files deleted: better-ts-stack.json, whose record moves into package.json,
  // and (upgrade) files the templates no longer have that the user left alone
  removed: string[];
  // (upgrade) Edited files merged with our changes, and those with conflict
  // markers where both changed the same lines
  mergedEdits: string[];
  conflicted: string[];
  // (upgrade) Dependencies whose major version goes up: "next 15 → 16"
  majorBumps: string[];
  // (upgrade) Files moved to another path, with the user's edits
  moved: { from: string; to: string }[];
  // File contents to write, by path
  writes: Map<string, string>;
}

export interface PlanOptions {
  // Replace edited files and the project's own files with ours
  overwrite?: boolean;
  // Set for a project better-ts-stack did not create
  layout?: ProjectLayout;
}

export interface ChangeOptions {
  overwrite?: boolean;
  // "add": edited files go to a patch, and the record keeps its version.
  // "upgrade": edited files are merged in place with git merge-file, files
  // the templates dropped are deleted, and the record takes the new version
  mode: "add" | "upgrade";
  // Conflict marker labels for upgrade: the old and the new version
  labels?: [string, string];
  // (upgrade) Files and folders the new version keeps elsewhere: an edited
  // file's edits go with it, and the user's own files in a folder move
  moves?: ChangeMoves;
}

export function emptyPlan(): AddPlan {
  return {
    created: [],
    updated: [],
    merged: [],
    patched: [],
    skipped: [],
    conflicts: [],
    envKeys: {},
    hasNewDependencies: false,
    asks: [],
    replaced: [],
    guided: [],
    appended: [],
    removed: [],
    moved: [],
    mergedEdits: [],
    conflicted: [],
    majorBumps: [],
    writes: new Map(),
  };
}

// Three-way merge of one file with git merge-file: the user's version, the
// one they started from, and ours. Conflicts are left as markers
function mergeFile(
  user: string,
  base: string,
  ours: string,
  labels: [string, string]
): { content: string; conflicts: number } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "better-ts-stack-merge-"));
  try {
    const files = ["yours", "base", "ours"].map((name) => path.join(dir, name));
    [user, base, ours].forEach((text, index) =>
      fs.writeFileSync(files[index], text)
    );
    const result = spawnSync(
      "git",
      [
        "merge-file",
        "-p",
        // Conflicts show the old version's lines too: what we changed
        "--diff3",
        "-L",
        "yours",
        "-L",
        labels[0],
        "-L",
        labels[1],
        ...files,
      ],
      { encoding: "utf-8" }
    );
    // git caps the conflict count at 127. Errors such as a binary file
    // can return 255 with empty stdout, which must never replace user edits.
    if (
      result.status === null ||
      result.status < 0 ||
      result.status > 127 ||
      result.error
    ) {
      throw buildError(
        result.error ?? result.stderr,
        "GIT_ERROR",
        "git merge-file failed"
      );
    }
    return { content: result.stdout, conflicts: result.status };
  } finally {
    fs.removeSync(dir);
  }
}

function majorOf(version: unknown): number | undefined {
  const match = /(\d+)\./.exec(String(version));
  return match ? Number(match[1]) : undefined;
}

// The dependencies whose major version goes up between two package.json files
function majorBumps(file: string, before: string, after: string): string[] {
  const bumps: string[] = [];
  const read = (text: string) => {
    const json = JSON.parse(text) as Record<string, Record<string, string>>;
    return { ...json.dependencies, ...json.devDependencies };
  };
  const old = read(before);
  for (const [name, version] of Object.entries(read(after))) {
    const from = majorOf(old[name]);
    const to = majorOf(version);
    if (from !== undefined && to !== undefined && to > from) {
      const where = file === "package.json" ? "" : ` (${path.dirname(file)})`;
      bumps.push(`${name} ${from} → ${to}${where}`);
    }
  }
  return bumps;
}

export function toConfig(
  choices: StackChoices,
  projectName: string
): ProjectConfig {
  return {
    projectName,
    applicationType: getApplicationType(choices.framework),
    ...choices,
    initGit: false,
    installDeps: false,
  };
}

export async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path
        .relative(dir, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join("/")
    )
    .sort((a, b) => a.localeCompare(b));
}

async function readText(file: string): Promise<string | undefined> {
  if (!(await fs.pathExists(file))) return undefined;
  // Git may check files out with CRLF on Windows; generated files use LF.
  // Some Windows editors start the file with a byte order mark
  return (await fs.readFile(file, "utf-8"))
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n");
}

// One file's diff in the form git apply reads
function filePatch(
  file: string,
  before: string | undefined,
  after: string
): string {
  const patch = createTwoFilesPatch(
    before === undefined ? "/dev/null" : `a/${file}`,
    `b/${file}`,
    before ?? "",
    after
  );
  // jsdiff starts with a row of "=" that git apply does not need
  const body = patch.slice(patch.indexOf("---"));
  const header = `diff --git a/${file} b/${file}\n`;
  return before === undefined
    ? `${header}new file mode 100644\n${body}`
    : `${header}${body}`;
}

const patchHeader = (file: string) => `# Changes that better-ts-stack add made for files you edited. Review them,
# then run: git apply ${file}
# A hunk that does not apply is left in a .rej file with --reject. Delete this
# file afterwards.

`;

// A file name that is not taken yet: name, then name-2, name-3...
async function chooseFreeName(projectDir: string, name: string) {
  const extension = path.extname(name);
  for (let index = 1; ; index++) {
    const candidate =
      index === 1 ? name : name.replace(extension, `-${index}${extension}`);
    if (!(await fs.pathExists(path.join(projectDir, candidate)))) {
      return candidate;
    }
  }
}

export async function planAdd(
  projectDir: string,
  projectName: string,
  current: StackChoices,
  next: StackChoices,
  options: PlanOptions = {}
): Promise<AddPlan> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "better-ts-stack-"));
  try {
    const beforeDir = path.join(tempDir, "before");
    const afterDir = path.join(tempDir, "after");
    await build(toConfig(current, projectName), beforeDir);
    await build(toConfig(next, projectName), afterDir);

    if (options.layout) {
      const plan = emptyPlan();
      await planForeign(plan, {
        projectDir,
        beforeDir,
        afterDir,
        framework: next.framework,
        packageManager: next.packageManager,
        layout: options.layout,
        overwrite: options.overwrite ?? false,
      });
      return plan;
    }
    return await planChanges(beforeDir, afterDir, projectDir, {
      overwrite: options.overwrite,
      mode: "add",
    });
  } finally {
    await fs.remove(tempDir).catch(() => undefined);
  }
}

// Brings the difference between two generated folders, before and after,
// into the project, without losing what the user wrote
export async function planChanges(
  beforeDir: string,
  afterDir: string,
  projectDir: string,
  options: ChangeOptions
): Promise<AddPlan> {
  const plan = emptyPlan();
  const isUpgrade = options.mode === "upgrade";
  const labels = options.labels ?? ["before", "after"];

  // Projects from 2.2.0 to 2.5.x keep the record in a file of its own; it
  // moves into package.json. With add, the record keeps the version the
  // project was generated with: the files add did not touch are still that
  // version's. With upgrade, it takes the new version
  let cliVersion: string | undefined;
  const legacyFile = path.join(projectDir, LEGACY_STACK_FILE);
  if (await fs.pathExists(legacyFile)) {
    plan.removed.push(LEGACY_STACK_FILE);
    cliVersion = ((await fs.readJson(legacyFile)) as { cliVersion?: string })
      .cliVersion;
  }

  const patches: string[] = [];
  const afterFiles = await listFiles(afterDir);
  // Moved files the user edited: their edits go to the new path, and the old
  // path takes the new version as it is (a re-export, or nothing)
  const movedEdits = new Map<string, string>();
  if (isUpgrade) {
    for (const move of options.moves?.files ?? []) {
      if (await fs.pathExists(path.join(beforeDir, move.to))) continue;
      const before = await readText(path.join(beforeDir, move.from));
      const user = await readText(path.join(projectDir, move.from));
      if (before === undefined || user === undefined || user === before) {
        continue;
      }
      movedEdits.set(move.to, move.from);
    }
    // The user's own files in a moved folder, such as their migrations
    for (const folder of options.moves?.folders ?? []) {
      const source = path.join(projectDir, folder.from);
      if (!(await fs.pathExists(source))) continue;
      for (const file of await listFiles(source)) {
        const from = `${folder.from}/${file}`;
        const to = `${folder.to}/${file}`;
        if (await fs.pathExists(path.join(projectDir, to))) continue;
        plan.writes.set(
          to,
          await fs.readFile(path.join(source, file), "utf-8")
        );
        plan.removed.push(from);
        plan.moved.push({ from, to });
      }
    }
  }
  const movedSources = new Set(movedEdits.values());
  for (const file of afterFiles) {
    const before = await readText(path.join(beforeDir, file));
    // Written as generated; compared with line endings made the same
    const afterRaw = await fs.readFile(path.join(afterDir, file), "utf-8");
    const after = afterRaw.replace(/\r\n/g, "\n");
    const name = path.basename(file);
    // upgrade always brings the record in package.json to the new version
    const hasRecord = isUpgrade && name === "package.json";
    if (before === after && !hasRecord) continue;
    const target = path.join(projectDir, file);
    const user = await readText(target);

    const movedFrom = movedEdits.get(file);
    if (movedFrom !== undefined) {
      if (user !== undefined) {
        throw buildError(
          `Cannot move your edits from ${movedFrom} to ${file} because it already exists. Rename ${file} and run upgrade again.`,
          "UPGRADE_ERROR"
        );
      }
      const merged = mergeFile(
        (await readText(path.join(projectDir, movedFrom))) ?? "",
        (await readText(path.join(beforeDir, movedFrom))) ?? "",
        after,
        labels
      );
      plan.writes.set(file, merged.content);
      plan.moved.push({ from: movedFrom, to: file });
      if (merged.conflicts > 0) plan.conflicted.push(file);
      continue;
    }
    // Its edits went to the new path above
    if (movedSources.has(file)) {
      plan.writes.set(file, afterRaw);
      plan.updated.push(file);
      continue;
    }

    if (user === undefined) {
      if (before !== undefined && name !== ".env") {
        plan.skipped.push({ file, reason: "you deleted it" });
        continue;
      }
      // .env is not committed, so a fresh clone has none
      plan.writes.set(file, afterRaw);
      plan.created.push(file);
      if (name === ".env" || name === ".env.example") {
        plan.envKeys[file] = [...after.matchAll(/^([A-Z0-9_]+)=/gm)].map(
          (match) => match[1]
        );
      }
      continue;
    }

    if (name === "package.json") {
      const record = (JSON.parse(user) as Record<string, unknown>)[STACK_KEY];
      const merged = mergePackageJson(
        before ?? "{}",
        user,
        after,
        isUpgrade
          ? undefined
          : ((record as { cliVersion?: string } | undefined)?.cliVersion ??
              cliVersion)
      );
      plan.conflicts.push(...merged.conflicts.map((key) => `${file} ${key}`));
      if (merged.hasNewDependencies) plan.hasNewDependencies = true;
      if (isUpgrade && before !== undefined) {
        plan.majorBumps.push(...majorBumps(file, before, after));
      }
      if (merged.content !== user) {
        plan.writes.set(file, merged.content);
        plan.merged.push(file);
      }
      continue;
    }

    if (name === ".env" || name === ".env.example") {
      const merged = mergeEnvFile(user, after);
      if (merged.added.length > 0) {
        plan.writes.set(file, merged.content);
        plan.merged.push(file);
        plan.envKeys[file] = merged.added;
      }
      continue;
    }

    if (user === after) continue;

    if (user === before) {
      plan.writes.set(file, afterRaw);
      plan.updated.push(file);
      continue;
    }

    // The TanStack Router plugin rewrites it on every dev and build
    if (file.endsWith(ROUTE_TREE_FILE)) {
      plan.skipped.push({
        file,
        reason:
          "the TanStack Router plugin rewrites it on the next dev or build",
      });
      continue;
    }

    // A new file whose name was already taken
    if (before === undefined) {
      plan.asks.push({ file, content: afterRaw });
      continue;
    }

    // Edited by the user
    if (options.overwrite) {
      plan.writes.set(file, afterRaw);
      plan.replaced.push(file);
      continue;
    }
    if (isUpgrade) {
      const merged = mergeFile(user, before, after, labels);
      plan.writes.set(file, merged.content);
      (merged.conflicts === 0 ? plan.mergedEdits : plan.conflicted).push(file);
      continue;
    }
    plan.patched.push(file);
    patches.push(filePatch(file, before, after));
  }

  // Files the new templates no longer have: deleted when the user left them
  // alone, kept when they edited them
  if (isUpgrade) {
    const afterSet = new Set(afterFiles);
    for (const file of await listFiles(beforeDir)) {
      if (afterSet.has(file) || file === LEGACY_STACK_FILE) continue;
      const user = await readText(path.join(projectDir, file));
      if (user === undefined) continue;
      if (
        movedSources.has(file) ||
        user === (await readText(path.join(beforeDir, file)))
      ) {
        plan.removed.push(file);
      } else {
        plan.skipped.push({
          file,
          reason: "the new version no longer has it, and you edited it",
        });
      }
    }
  }

  if (patches.length > 0) {
    plan.patchFile = await chooseFreeName(projectDir, PATCH_FILE);
    plan.writes.set(
      plan.patchFile,
      patchHeader(plan.patchFile) + patches.join("")
    );
  }
  return plan;
}

// Writes the planned files, and the asked ones the user chose to replace
// (all of them unless told otherwise, as with --yes)
export async function applyAdd(
  projectDir: string,
  plan: AddPlan,
  replace: string[] = plan.asks.map((ask) => ask.file)
): Promise<void> {
  const writes = new Map(plan.writes);
  for (const ask of plan.asks) {
    if (replace.includes(ask.file)) writes.set(ask.file, ask.content);
  }
  // The stack record in package.json says what the project has, so the
  // manifests go last: a run stopped by an error leaves the old record, and
  // running the command again finishes the job
  const isManifest = (file: string) => path.basename(file) === "package.json";
  const ordered = [...writes].sort(
    ([a], [b]) =>
      Number(isManifest(a)) - Number(isManifest(b)) ||
      Number(a === "package.json") - Number(b === "package.json")
  );
  const write = async ([file, content]: [string, string]) => {
    const target = path.join(projectDir, file);
    await fs.ensureDir(path.dirname(target));
    await fs.writeFile(target, content, "utf-8");
  };
  for (const entry of ordered.filter(([file]) => !isManifest(file))) {
    await write(entry);
  }
  for (const file of plan.removed) {
    if (file === LEGACY_STACK_FILE) continue;
    await fs.remove(path.join(projectDir, file));
    // Folders left empty go too, such as the old migrations folder
    let dir = path.dirname(path.join(projectDir, file));
    while (
      path.relative(projectDir, dir) !== "" &&
      (await fs.readdir(dir).catch(() => ["?"])).length === 0
    ) {
      await fs.remove(dir);
      dir = path.dirname(dir);
    }
  }
  for (const entry of ordered.filter(([file]) => isManifest(file))) {
    await write(entry);
  }
  // The old record file goes once package.json holds the record
  if (plan.removed.includes(LEGACY_STACK_FILE)) {
    await fs.remove(path.join(projectDir, LEGACY_STACK_FILE));
  }
}

// --- Projects better-ts-stack did not create --------------------------------

// The alias each template imports through, and the folder it points to
const TEMPLATE_ALIASES: Partial<Record<Framework, [string, string]>> = {
  nextjs: ["@/", ""],
  tanstack: ["~/", "src/"],
};

// Files the builder writes for the whole project, which a module never adds
// to a project we did not create; package.json and .env are merged
const PROJECT_FILES = [
  "README.md",
  "package.json",
  ".env",
  ".env.example",
  "pnpm-workspace.yaml",
];

const IMPORT_PATTERN =
  /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|require\(\s*["']([^"']+)["']\s*\)/g;

function importsOf(content: string): string[] {
  return [...content.matchAll(IMPORT_PATTERN)].map(
    (match) => match[1] ?? match[2] ?? match[3]
  );
}

const IMPORT_CLAUSE =
  /import\s+(?:type\s+)?(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*["']([^"']+)["']/g;

// The names each import of a file takes: { "./prisma": ["default"] }
function importedNames(content: string): Map<string, string[]> {
  const names = new Map<string, string[]>();
  for (const [, first, list, specifier] of content.matchAll(IMPORT_CLAUSE)) {
    const taken = names.get(specifier) ?? [];
    if (first) taken.push("default");
    for (const part of list?.split(",") ?? []) {
      const name = part
        .replace(/^\s*type\s+/, "")
        .split(/\s+as\s+/)[0]
        .trim();
      if (name) taken.push(name);
    }
    names.set(specifier, taken);
  }
  return names;
}

// The names a file exports, or undefined when it re-exports everything
function exportsOf(content: string): Set<string> | undefined {
  if (/\bexport\s*\*\s*from\b/.test(content)) return undefined;
  const names = new Set<string>();
  if (/\bexport\s+default\b/.test(content)) names.add("default");
  const declared =
    /\bexport\s+(?:declare\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|type|interface|enum)\s+([\w$]+)/g;
  for (const [, name] of content.matchAll(declared)) names.add(name);
  for (const [, list] of content.matchAll(
    /\bexport\s*(?:type\s*)?\{([^}]*)\}/g
  )) {
    for (const part of list.split(",")) {
      const name = part
        .split(/\s+as\s+/)
        .pop()
        ?.trim();
      if (name) names.add(name);
    }
  }
  return names;
}

// The npm package an import names: "@scope/name" or "name"
function packageOf(specifier: string): string | undefined {
  if (specifier.startsWith(".") || specifier.startsWith("node:")) return;
  const parts = specifier.split("/");
  const name = specifier.startsWith("@")
    ? parts.slice(0, 2).join("/")
    : parts[0];
  return builtinModules.includes(name) ? undefined : name;
}

// The file of the template an import points to
function resolveImport(
  from: string,
  specifier: string,
  files: Set<string>,
  alias: [string, string] | undefined
): string | undefined {
  let base: string;
  if (specifier.startsWith(".")) {
    base = path.posix.join(path.posix.dirname(from), specifier);
  } else if (alias && specifier.startsWith(alias[0])) {
    base = alias[1] + specifier.slice(alias[0].length);
  } else {
    return undefined;
  }
  const stem = base.replace(/\.(js|jsx|mjs)$/, "");
  const candidates = [
    base,
    ...[".ts", ".tsx", ".js", ".jsx"].map((ext) => stem + ext),
    ...["/index.ts", "/index.tsx"].map((ext) => stem + ext),
  ];
  return candidates.find((candidate) => files.has(candidate));
}

// A Prisma schema's models, enums, and types by name
function prismaBlocks(schema: string): Map<string, string> {
  const blocks = new Map<string, string>();
  const pattern = /^(model|enum|type|view)\s+(\w+)\s*\{[\s\S]*?^\}/gm;
  for (const match of schema.matchAll(pattern)) blocks.set(match[2], match[0]);
  return blocks;
}

function envKeysOf(text: string | undefined): string[] {
  return [...(text ?? "").matchAll(/^([A-Za-z_][A-Za-z0-9_]*)=/gm)].map(
    (match) => match[1]
  );
}

function diffBlock(file: string, before: string, after: string): string {
  const patch = createTwoFilesPatch(file, file, before, after);
  const body = patch.slice(patch.indexOf("@@"));
  return "```diff\n" + body.trimEnd() + "\n```\n";
}

const GUIDE_HEADER = (files: number) => `# Finish adding the modules

better-ts-stack created the files the modules need. ${files === 1 ? "One change" : `${files} changes`} below wire${files === 1 ? "s" : ""} them into your app. Each shows how our template does it: the lines with + are what the module adds. Make the same change in your file, then delete this guide.
`;

interface ForeignInput {
  projectDir: string;
  beforeDir: string;
  afterDir: string;
  framework: Framework;
  packageManager: StackChoices["packageManager"];
  layout: ProjectLayout;
  overwrite: boolean;
}

async function planForeign(plan: AddPlan, input: ForeignInput): Promise<void> {
  const { projectDir, beforeDir, afterDir, layout, overwrite } = input;
  const alias = TEMPLATE_ALIASES[input.framework];
  const afterFiles = await listFiles(afterDir);
  const afterSet = new Set(afterFiles);
  const beforeSet = new Set(await listFiles(beforeDir));
  const readAfter = async (file: string) =>
    (await fs.readFile(path.join(afterDir, file), "utf-8")).replace(
      /\r\n/g,
      "\n"
    );
  const readBefore = (file: string) => readText(path.join(beforeDir, file));
  const readTheirs = (file: string) =>
    readText(path.join(projectDir, layout.mapPath(file)));
  const ours = async (file: string) =>
    layout.rewriteContent(file, await readAfter(file));

  const changed = new Set<string>();
  for (const file of afterFiles) {
    if (PROJECT_FILES.includes(path.basename(file))) continue;
    if (
      beforeSet.has(file) &&
      (await readBefore(file)) !== (await readAfter(file))
    )
      changed.add(file);
  }
  const added = afterFiles.filter(
    (file) =>
      !beforeSet.has(file) && !PROJECT_FILES.includes(path.basename(file))
  );

  // The template files the new files import, and theirs in turn
  const needed = new Set<string>();
  const packages = new Set<string>();
  const queue = [...added];
  while (queue.length > 0) {
    const file = queue.shift() as string;
    for (const specifier of importsOf(await readAfter(file))) {
      const name = packageOf(specifier);
      const local = resolveImport(file, specifier, afterSet, alias);
      if (local) {
        if (!added.includes(local) && !needed.has(local)) {
          needed.add(local);
          queue.push(local);
        }
      } else if (name) {
        packages.add(name);
      }
    }
  }

  // What the new files take from each file they import
  const wanted = new Map<string, Set<string>>();
  for (const file of [...added, ...needed]) {
    for (const [specifier, names] of importedNames(await readAfter(file))) {
      const local = resolveImport(file, specifier, afterSet, alias);
      if (!local) continue;
      const set = wanted.get(local) ?? new Set<string>();
      names.forEach((name) => set.add(name));
      wanted.set(local, set);
    }
  }

  const guide: string[] = [];
  let createdEnvFile = false;

  // The module's own files
  for (const file of added) {
    const target = layout.mapPath(file);
    const content = await ours(file);
    const theirs = await readTheirs(file);
    if (theirs === undefined) {
      plan.writes.set(target, content);
      plan.created.push(target);
    } else if (theirs !== content) {
      if (overwrite) {
        plan.writes.set(target, content);
        plan.replaced.push(target);
      } else {
        plan.asks.push({ file: target, content });
      }
    }
  }

  // Files the new ones import: ours when the project has none
  for (const file of needed) {
    const target = layout.mapPath(file);
    const content = await ours(file);
    const theirs = await readTheirs(file);
    if (theirs === undefined) {
      plan.writes.set(target, content);
      plan.created.push(target);
      if (/(^|\/)env\.ts$/.test(file)) createdEnvFile = true;
    } else if (theirs !== content && overwrite) {
      plan.writes.set(target, content);
      plan.replaced.push(target);
    } else if (theirs !== content) {
      // Theirs is kept when it exports what the new files take from it
      const exported = exportsOf(theirs);
      const missing = exported
        ? [...(wanted.get(file) ?? [])].filter((name) => !exported.has(name))
        : undefined;
      if (missing?.length === 0) continue;

      // Ours exports its client as the default; theirs may export the same
      // name, which then becomes the default too
      const local = /\bexport\s+default\s+([\w$]+)\s*;/.exec(content)?.[1];
      if (
        missing?.length === 1 &&
        missing[0] === "default" &&
        local &&
        exported?.has(local)
      ) {
        plan.writes.set(
          target,
          `${theirs.trimEnd()}\n\nexport default ${local};\n`
        );
        plan.appended.push(target);
        continue;
      }

      plan.guided.push(target);
      const what = missing
        ? `They use ${missing.map((name) => (name === "default" ? "its default export" : `"${name}"`)).join(", ")}, which yours does not export.`
        : "Check that yours provides what they use.";
      guide.push(
        `## ${target}\n\nThe new files import this file. Yours was kept. ${what} Ours differs from yours like this:\n\n${diffBlock(target, theirs, content)}`
      );
    }
  }

  // TanStack Start: the new routes load data through the router's
  // queryClient, which a router without TanStack Query does not have
  if (input.framework === "tanstack") {
    let usesContext = false;
    for (const file of added) {
      if ((await readAfter(file)).includes("context.queryClient")) {
        usesContext = true;
      }
    }
    const router = await readTheirs("src/router.tsx");
    if (
      usesContext &&
      router !== undefined &&
      !router.includes("queryClient")
    ) {
      packages.add("@tanstack/react-query");
      packages.add("@tanstack/react-router-ssr-query");
      plan.guided.push("src/router.tsx");
      guide.push(
        `## src/router.tsx and src/routes/__root.tsx\n\nThe new routes load data with TanStack Query through the router context, which your router does not have yet. Give it a queryClient, as ours does:\n\n\`\`\`tsx\n${(await ours("src/router.tsx")).trimEnd()}\n\`\`\`\n\nIn src/routes/__root.tsx, create the root route with that context:\n\n\`\`\`tsx\nimport type { QueryClient } from "@tanstack/react-query";\nimport { createRootRouteWithContext } from "@tanstack/react-router";\n\nexport const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({\n  // ...your options as they are\n});\n\`\`\`\n`
      );
    }
  }

  // The project's own files, which the module wires itself into
  for (const file of changed) {
    if (needed.has(file)) continue;
    const target = layout.mapPath(file);
    const before = (await readBefore(file)) as string;
    const after = await readAfter(file);
    const theirs = await readTheirs(file);

    // The TanStack Router plugin writes it on the next dev or build
    if (file.endsWith(ROUTE_TREE_FILE)) continue;

    if (overwrite) {
      plan.writes.set(target, await ours(file));
      (theirs === undefined ? plan.created : plan.replaced).push(target);
      continue;
    }

    if (file.endsWith("schema.prisma") && theirs !== undefined) {
      const beforeBlocks = prismaBlocks(before);
      const theirBlocks = prismaBlocks(theirs);
      const append: string[] = [];
      const clashes: string[] = [];
      for (const [name, block] of prismaBlocks(after)) {
        if (beforeBlocks.get(name) === block) continue;
        (theirBlocks.has(name) ? clashes : append).push(block);
      }
      if (append.length > 0) {
        plan.writes.set(
          target,
          `${theirs.trimEnd()}\n\n${append.join("\n\n")}\n`
        );
        plan.appended.push(target);
      }
      if (clashes.length > 0) {
        plan.guided.push(target);
        guide.push(
          `## ${target}\n\nYour schema already has ${clashes.length === 1 ? "this model" : "these models"}. Add the fields the module needs from ours:\n\n\`\`\`prisma\n${clashes.join("\n\n")}\n\`\`\`\n`
        );
      }
      continue;
    }

    plan.guided.push(target);
    const where =
      theirs === undefined
        ? `Your project has no ${target}. Make the same change where your app does this.`
        : `Your ${target} was kept.`;
    guide.push(
      `## ${target}\n\n${where}\n\n${diffBlock(target, before, after)}`
    );
  }

  // package.json: what the module adds to ours, and every package the new
  // files import that the project lacks
  const notes = [...layout.notes];
  const theirManifest = await readText(path.join(projectDir, "package.json"));
  if (theirManifest !== undefined) {
    const merged = addPackageEntries(
      theirManifest,
      (await readBefore("package.json")) as string,
      await readAfter("package.json"),
      [...packages]
    );
    if (merged.content !== theirManifest) {
      plan.writes.set("package.json", merged.content);
      plan.merged.push("package.json");
    }
    plan.hasNewDependencies = merged.hasNewDependencies;
    plan.conflicts.push(
      ...merged.conflicts.map((key) => `package.json ${key}`)
    );
    if (merged.addedOverrides.length > 0 && input.packageManager === "pnpm") {
      notes.push(
        `pnpm reads overrides from pnpm-workspace.yaml, not package.json: move ${merged.addedOverrides.join(", ")} there`
      );
    }

    // Scripts the new files run, such as the CI workflow's lint
    const scripts = Object.keys(
      (JSON.parse(merged.content) as { scripts?: object }).scripts ?? {}
    );
    for (const file of plan.created) {
      const content = plan.writes.get(file) ?? "";
      const missing = [...content.matchAll(/\b(?:npm|pnpm|bun) run ([\w:-]+)/g)]
        .map((match) => match[1])
        .filter(
          (name, index, all) =>
            !scripts.includes(name) && all.indexOf(name) === index
        );
      if (missing.length > 0) {
        notes.push(
          `${file} runs ${missing.map((name) => `"${name}"`).join(", ")}, which package.json has no script for: add ${missing.length === 1 ? "it" : "them"}, or change ${file}`
        );
      }
    }
  }

  // .env: the module's keys, and all of ours when our env.ts was added
  const beforeKeys = envKeysOf(await readBefore(".env"));
  for (const name of [".env", ".env.example"]) {
    const after = await readText(path.join(afterDir, name));
    if (after === undefined) continue;
    const wanted = after
      .split("\n")
      .filter((line) => {
        const key = envKeysOf(line)[0];
        return key && (createdEnvFile || !beforeKeys.includes(key));
      })
      .join("\n");
    const theirs = await readText(path.join(projectDir, name));
    if (theirs === undefined && name === ".env.example") continue;
    const merged = mergeEnvFile(theirs ?? "", wanted);
    if (merged.added.length === 0) continue;
    plan.writes.set(name, merged.content);
    (theirs === undefined ? plan.created : plan.merged).push(name);
    plan.envKeys[name] = merged.added;
  }

  // Pages built with shadcn/ui need its theme variables
  const css = afterFiles.find((file) => /(globals|app)\.css$/.test(file));
  if (css && added.some((file) => file.endsWith(".tsx"))) {
    const theirCss = await readTheirs(css);
    if (!theirCss?.includes("--primary")) {
      notes.push(
        `The new pages use shadcn/ui and its theme variables (--primary, --muted-foreground, and so on), which ${layout.mapPath(css)} does not have. Run npx shadcn@latest init, or copy the variables from our version of that file:\n\n\`\`\`css\n${(await readAfter(css)).trimEnd()}\n\`\`\`\n`
      );
    }
  }

  if (guide.length > 0 || notes.length > 0) {
    plan.guideFile = await chooseFreeName(projectDir, GUIDE_FILE);
    const parts = [GUIDE_HEADER(guide.length), ...guide];
    if (notes.length > 0) {
      parts.push(`## Also\n\n${notes.map((note) => `- ${note}`).join("\n")}\n`);
    }
    plan.writes.set(plan.guideFile, parts.join("\n"));
  }
}
