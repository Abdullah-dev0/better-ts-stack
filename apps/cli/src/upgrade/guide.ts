// better-ts-stack-upgrade.md: what upgrade could not finish by itself, written
// for the user's coding agent (or the user). The CLI calls no AI: it only
// writes this note, and AGENTS.md tells agents to follow it
import fs from "fs-extra";
import path from "node:path";

import { AddPlan } from "../add/planner";
import { compareVersions } from "./baseline";

export const UPGRADE_GUIDE_FILE = "better-ts-stack-upgrade.md";

// A code fix that could not change the user's files
export interface FailedFix {
  version: string;
  name: string;
  description: string;
  error: string;
}

// The upgrade notes bundled into the package at build, by version
async function readNotes(): Promise<Record<string, string>> {
  const file = path.join(__dirname, "../upgrade-notes.json");
  if (!(await fs.pathExists(file))) return {};
  return (await fs.readJson(file)) as Record<string, string>;
}

// The notes of every version above from, up to to
export async function notesBetween(
  from: string,
  to: string
): Promise<[string, string][]> {
  return Object.entries(await readNotes())
    .filter(
      ([version]) =>
        compareVersions(version, from) > 0 && compareVersions(version, to) <= 0
    )
    .sort(([a], [b]) => compareVersions(a, b));
}

// Writes the guide when something is left to do, and returns its name
export async function writeUpgradeGuide(
  projectDir: string,
  plan: AddPlan,
  from: string,
  to: string,
  failedFixes: FailedFix[] = []
): Promise<string | undefined> {
  const keptRemoved = plan.skipped.filter(({ reason }) =>
    reason.startsWith("the new version no longer has it")
  );
  if (
    plan.conflicted.length === 0 &&
    keptRemoved.length === 0 &&
    failedFixes.length === 0
  ) {
    return undefined;
  }

  const parts = [
    `# Finish the better-ts-stack upgrade

better-ts-stack upgraded this project from ${from} to ${to}. It merged most of the changes by itself; what is below is left for you or your coding agent. Keep the project's own logic: bring in what the new version changes, never drop what the user wrote. Delete this file when you are done.
`,
  ];

  if (plan.conflicted.length > 0) {
    parts.push(`## Files with conflicts

The user and the new version changed the same lines of these files. Each conflict is marked in the file:

\`\`\`
<<<<<<< yours
the user's lines
||||||| better-ts-stack ${from}
the lines as ${from} made them
=======
the lines as ${to} makes them
>>>>>>> better-ts-stack ${to}
\`\`\`

The difference between the lines of ${from} and the lines of ${to} is what the new version changes. Make that change in the user's lines, keep the rest of theirs, and remove the markers.

${plan.conflicted.map((file) => `- \`${file}\``).join("\n")}
`);
  }

  if (keptRemoved.length > 0) {
    parts.push(`## Files the new version no longer has

The user edited these, so they were kept. See what replaces them in the notes below; move the user's changes there, then delete the old file if nothing uses it.

${keptRemoved.map(({ file }) => `- \`${file}\``).join("\n")}
`);
  }

  if (failedFixes.length > 0) {
    parts.push(`## Code fixes to make by hand

These fixes could not change the user's files automatically, so nothing was changed. Make each change by hand:

${failedFixes.map((fix) => `- ${fix.version}, ${fix.name}: ${fix.description} (${fix.error})`).join("\n")}
`);
  }

  const notes = await notesBetween(from, to);
  if (notes.length > 0) {
    parts.push(
      `## What changed\n\n${notes
        .map(
          ([version, body]) =>
            `### ${version}\n\n${body.replace(/^### /gm, "#### ")}\n`
        )
        .join("\n")}`
    );
  }

  parts.push(`## Last steps

1. Search the project for \`<<<<<<<\`, \`|||||||\`, \`=======\`, and \`>>>>>>>\`: no conflict marker may be left.
2. Run the \`type:check\` and \`build\` scripts of package.json until both pass.
3. Delete this file and commit.
`);

  const content = parts.join("\n");
  await fs.writeFile(path.join(projectDir, UPGRADE_GUIDE_FILE), content);
  return UPGRADE_GUIDE_FILE;
}
