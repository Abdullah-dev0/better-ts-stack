import fs from "fs-extra";
import path from "node:path";
import { z } from "zod";

// Validates project name: lowercase letters, numbers, and hyphens
export const projectNameSchema = z
  .string()
  .min(1, "Project name is required")
  .refine(
    (name) => /^[a-z0-9-]+$/.test(name),
    "Project name must be lowercase and can contain only letters, numbers, and hyphens"
  )
  .refine(
    (name) => !name.startsWith("-") && !name.endsWith("-"),
    "Project name cannot start or end with a hyphen"
  )
  .refine(
    (name) => name.length <= 214,
    "Project name must be 214 characters or less (npm package name limit)"
  )
  .refine(
    (name) => !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(name),
    "Project name cannot be a name Windows reserves for devices (con, prn, aux, nul, com1, lpt1, ...)"
  );

// Checks if a project name follows npm naming conventions
export function validateProjectName(name: string): string | undefined {
  const result = projectNameSchema.safeParse(name);

  if (result.success) {
    return undefined;
  }

  // Return the first error message
  const firstError = result.error.issues[0];
  return firstError.message;
}

// Checks a project path such as "my-app", "apps/api", or "."; the last folder
// name becomes the package name
export function validateProjectPath(
  projectPath: string | undefined
): string | undefined {
  // An empty path would resolve to the current directory.
  if (!projectPath) return "Project name is required";
  return validateProjectName(path.basename(path.resolve(projectPath)));
}

// Entries a project folder may already have: a repository cloned from an
// empty remote, and files the operating system creates
export const PRESERVED_ENTRIES = [".git", ".DS_Store", "Thumbs.db"];

// Ensures a directory is empty or does not exist before starting build
export async function validateDirectoryEmpty(dirPath: string) {
  const exists = await fs.pathExists(dirPath);

  if (!exists) return null;

  const stats = await fs.stat(dirPath);

  if (!stats.isDirectory()) {
    return `Path "${dirPath}" exists but is not a directory`;
  }

  const files = await fs.readdir(dirPath);

  if (files.every((file) => PRESERVED_ENTRIES.includes(file))) return null;

  return `Directory "${path.basename(dirPath)}" already exists and is not empty`;
}
