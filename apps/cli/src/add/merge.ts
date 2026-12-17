// Brings new entries into package.json and .env files the user may have
// changed, keeping every value they set
import { STACK_KEY } from "../builder/configGenerator";

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Three-way merge of one value: what the stack had (base), what the project
// has (user), and what the new stack has (next). A value the user changed is
// kept; when the new stack changes it too, its path is listed as a conflict
function mergeValue(
  base: unknown,
  user: unknown,
  next: unknown,
  keyPath: string,
  conflicts: string[]
): unknown {
  if (isEqual(base, next) || isEqual(user, next)) return user;
  if (isEqual(user, base)) return next;

  if (isJsonObject(user) && isJsonObject(next)) {
    const baseObject = isJsonObject(base) ? base : {};
    const result: JsonObject = {};
    const keys = [
      ...Object.keys(user),
      ...Object.keys(next).filter((key) => !(key in user)),
    ];
    for (const key of keys) {
      const value = mergeValue(
        baseObject[key],
        user[key],
        next[key],
        keyPath ? `${keyPath}.${key}` : key,
        conflicts
      );
      if (value !== undefined) result[key] = value;
    }
    return result;
  }

  conflicts.push(keyPath);
  return user;
}

const DEPENDENCY_KEYS = ["dependencies", "devDependencies", "overrides"];

function isSorted(keys: string[]): boolean {
  return keys.every((key, index) => index === 0 || keys[index - 1] <= key);
}

export interface PackageJsonMerge {
  content: string;
  conflicts: string[];
  hasNewDependencies: boolean;
}

// The indent of the user's JSON, so a merge does not re-indent all of it
function indentOf(text: string): string {
  return /^([ \t]+)"/m.exec(text)?.[1] ?? "  ";
}

// cliVersion: the version the project was generated with, which its record
// keeps
export function mergePackageJson(
  before: string,
  user: string,
  after: string,
  cliVersion?: string
): PackageJsonMerge {
  const userJson = JSON.parse(user) as JsonObject;
  const conflicts: string[] = [];
  // The stack record belongs to the CLI: it takes the new one, at the end
  const withoutRecord = (json: JsonObject) => {
    const rest = { ...json };
    delete rest[STACK_KEY];
    return rest;
  };
  const afterJson = JSON.parse(after) as JsonObject;
  const merged = mergeValue(
    withoutRecord(JSON.parse(before) as JsonObject),
    withoutRecord(userJson),
    withoutRecord(afterJson),
    "",
    conflicts
  ) as JsonObject;
  if (isJsonObject(afterJson[STACK_KEY])) {
    merged[STACK_KEY] = {
      ...afterJson[STACK_KEY],
      ...(cliVersion && { cliVersion }),
    };
  }

  let hasNewDependencies = false;
  for (const key of DEPENDENCY_KEYS) {
    const userDeps = userJson[key];
    const mergedDeps = merged[key];
    if (isEqual(userDeps, mergedDeps)) continue;
    hasNewDependencies = true;
    // npm keeps dependencies sorted; new ones go in their place
    if (
      isJsonObject(mergedDeps) &&
      isJsonObject(userDeps) &&
      isSorted(Object.keys(userDeps))
    ) {
      merged[key] = Object.fromEntries(
        Object.entries(mergedDeps).sort(([a], [b]) => (a < b ? -1 : 1))
      );
    }
  }

  return {
    content: isEqual(merged, userJson)
      ? user
      : JSON.stringify(merged, null, indentOf(user)) + "\n",
    conflicts,
    hasNewDependencies,
  };
}

const SECTIONS = ["dependencies", "devDependencies", "overrides", "scripts"];

// For a project we did not create: adds what the module adds to our template
// (entries of after that differ from before), and the packages the new files
// import. Nothing of the project's is changed or removed
export function addPackageEntries(
  user: string,
  before: string,
  after: string,
  imported: string[]
): PackageJsonMerge & { addedOverrides: string[] } {
  const userJson = JSON.parse(user) as JsonObject;
  const beforeJson = JSON.parse(before) as JsonObject;
  const afterJson = JSON.parse(after) as JsonObject;
  const result: JsonObject = { ...userJson };
  const conflicts: string[] = [];
  const addedOverrides: string[] = [];
  const section = (json: JsonObject, key: string) =>
    isJsonObject(json[key]) ? json[key] : {};

  const add = (key: string, name: string, value: unknown) => {
    const current = section(result, key);
    if (name in current) {
      if (!isEqual(current[name], value)) conflicts.push(`${key}.${name}`);
      return;
    }
    result[key] = { ...current, [name]: value };
    if (key === "overrides") addedOverrides.push(name);
  };

  for (const key of SECTIONS) {
    const beforeSection = section(beforeJson, key);
    for (const [name, value] of Object.entries(section(afterJson, key))) {
      if (!isEqual(beforeSection[name], value)) add(key, name, value);
    }
  }
  const has = (name: string) =>
    name in section(result, "dependencies") ||
    name in section(result, "devDependencies");
  for (const name of imported) {
    if (has(name)) continue;
    const version = section(afterJson, "dependencies")[name];
    const devVersion = section(afterJson, "devDependencies")[name];
    if (version) add("dependencies", name, version);
    else if (devVersion) add("devDependencies", name, devVersion);
  }

  let hasNewDependencies = false;
  for (const key of DEPENDENCY_KEYS) {
    const userDeps = userJson[key];
    const resultDeps = result[key];
    if (isEqual(userDeps, resultDeps)) continue;
    hasNewDependencies = true;
    if (
      isJsonObject(resultDeps) &&
      (!isJsonObject(userDeps) || isSorted(Object.keys(userDeps)))
    ) {
      result[key] = Object.fromEntries(
        Object.entries(resultDeps).sort(([a], [b]) => (a < b ? -1 : 1))
      );
    }
  }

  return {
    content: isEqual(result, userJson)
      ? user
      : JSON.stringify(result, null, indentOf(user)) + "\n",
    conflicts,
    hasNewDependencies,
    addedOverrides,
  };
}

const ENV_KEY = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/;

// Appends the keys of the new .env that the user's file lacks; values the
// user set stay as they are
export function mergeEnvFile(
  user: string,
  after: string
): { content: string; added: string[] } {
  const userKeys = new Set(
    user
      .split("\n")
      .map((line) => ENV_KEY.exec(line)?.[1])
      .filter((key) => key !== undefined)
  );
  const lines: string[] = [];
  const added: string[] = [];
  for (const line of after.split("\n")) {
    const key = ENV_KEY.exec(line)?.[1];
    if (key && !userKeys.has(key)) {
      lines.push(line);
      added.push(key);
    }
  }
  if (lines.length === 0) return { content: user, added };

  const separator = user === "" || user.endsWith("\n") ? "" : "\n";
  return { content: `${user}${separator}${lines.join("\n")}\n`, added };
}
