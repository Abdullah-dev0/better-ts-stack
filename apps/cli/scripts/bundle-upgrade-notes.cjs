// Copies the upgrade notes of the docs into the package as JSON, so upgrade
// can tell the user's coding agent what changed in each version, offline.
// Usage: node scripts/bundle-upgrade-notes.cjs (run by npm run build)
const fs = require("node:fs");
const path = require("node:path");

const source = path.join(
  __dirname,
  "../../web/content/docs/upgrade-notes.mdx",
);
const target = path.join(__dirname, "../dist/upgrade-notes.json");

const text = fs.readFileSync(source, "utf-8").replace(/\r\n/g, "\n");
const notes = {};
// Each release is a "## x.y.z" section; "### For contributors" is left out
for (const section of text.split(/^## /m).slice(1)) {
  const [heading, ...lines] = section.split("\n");
  const version = heading.trim();
  if (!/^\d+\.\d+\.\d+$/.test(version)) continue;
  const body = lines.join("\n").split(/^### For contributors$/m)[0];
  notes[version] = body.trim();
}
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(notes, null, 2) + "\n");
console.log(`Bundled the upgrade notes of ${Object.keys(notes).length} versions`);
