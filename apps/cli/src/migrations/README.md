# Code fixes

A code fix edits the user's own files when a release renames or removes
something they import from our files, as `ng update` and `nx migrate` do.
`better-ts-stack upgrade` runs every fix of a version above the project's
`cliVersion` and up to the running one, in order, after the template changes
and before the build check.

Each fix is a file `<version>/<name>.ts` here (files run in name order, so
start names with a number) that exports, as its default:

```ts
import type { CodeFix } from "../../upgrade/fixes";

const fix: CodeFix = {
  description: "getUser in src/lib/auth.ts is now getSession",
  run(project) {
    // project is a ts-morph Project with the user's TypeScript files: not
    // node_modules, build output, or the files the templates updated
  },
};
export default fix;
```

A fix that throws changes nothing; upgrade names it in
`better-ts-stack-upgrade.md` for the user's coding agent. ts-morph is
installed only when an upgrade has a fix to run, so the CLI stays small.
