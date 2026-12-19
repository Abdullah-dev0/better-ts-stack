# AGENTS.md - Coding Guidelines for better-ts-stack

## Project Overview

TypeScript CLI monorepo that generates fully configured TypeScript projects with backend, frontend, database, Docker support via interactive setup.

**Structure:** Turborepo monorepo with `apps/cli` (Node.js CLI generator), `apps/web` (Next.js 16 + React 19 website and docs), and `packages/eslint-config` and `packages/prettier-config` (shared configs).

> Run commands from the repo root using Turbo, or from individual package directories.

## Build, Lint & Development Commands

### From repo root (recommended)

```bash
npm run dev            # Run dev in all packages
npm run build          # Build all packages
npm run lint           # Lint all packages
npm run type:check     # Type-check all packages
```

### CLI (apps/cli/)

```bash
cd apps/cli
npm run dev            # CLI with hot reload (tsx)
npm run build          # Compile TypeScript
npm run start          # Run compiled CLI
npm run lint           # ESLint
npm run lint:fix       # Auto-fix lint issues
npm run format         # Prettier format
npm run format:check   # Check formatting
npm run type:check     # TypeScript check (no emit)
```

### Web (apps/web/)

```bash
cd apps/web
npm run dev            # Next.js dev server
npm run build          # Production build
npm run start          # Run production server
npm run lint           # ESLint
npm run lint:fix       # Auto-fix lint issues
npm run type:check     # TypeScript check (no emit)
```

### Running Tests

Template checks: `npm run test:templates` (optionally `-- <output-dir>`), then `node scripts/check-matrix.cjs <matrix.json> express`, `nestjs`, `nextjs`, or `tanstack` (install, build, type-check, lint). After that, `node scripts/smoke-matrix.cjs <matrix.json> <framework>` starts the built projects without a database in production mode and checks HTTP responses, and `node scripts/docker-matrix.cjs <matrix.json> <framework>` builds each Docker image (npm, pnpm, and bun) and runs the same checks against real PostgreSQL and MongoDB containers (needs Docker). `node scripts/check-monorepo.cjs <matrix.json>` installs, builds, type-checks, and lints the `--monorepo` cases at their root, then starts both apps and checks them through the web app's proxy.

`npm run test:all` runs everything below on the sample, start to finish (needs Docker running, or `SKIP_DOCKER=1`; `-- --full` runs every combination). On Windows it takes hours, so do not run it by default: CI runs the same sample on every pull request and every push to `main`, split into parallel jobs on Linux and Windows. Locally, run `test:templates` and only the cases of what you changed (`BTS_CASES`, below). `test:templates` generates and asserts every combination (under a minute). The slow scripts above (check, smoke, Docker, monorepo) run only the cases marked `sample` in `matrix.json`: every pair of options for local projects, every single option for Docker and monorepos, plus one project with everything on (`scripts/samples.cjs`; pull requests run this). When you add a feature or option, you must also (1) add it to the loops in `scripts/generate-matrix.cjs` and the dimension lists in `scripts/samples.cjs`, so the sample covers it, and (2) add a probe for what it does to `scripts/http-checks.cjs`. The user does not do this by hand and should not need to set `BTS_CASES`. After changing one feature, run only its cases with `BTS_CASES=<regex on the case name>` (for example `-auth-`); `FULL_MATRIX=1` runs everything (the weekly `full-matrix.yml` workflow; it does not block a release, which needs only green CI on its pull request or its push to `main` and a short manual check of what it adds); a case name as the last argument runs that case alone. `check-matrix.cjs` runs 4 cases at once (`BTS_CONCURRENCY`).

`node scripts/test-add.cjs <matrix.json> [framework]` checks the `add` command on the matrix that `test:templates` wrote (the sample, or every case with `FULL_MATRIX=1`; CI runs it in each templates job). For each stack it takes out each module, and all of them, generates that, adds them back, and the project must hold the same files as the stack generated directly; with every file edited first, the edits must stay and the patch must give the same files. It also reads each stack without the `betterTsStack` record in its `package.json`, runs the user scenarios (fresh clone, changed values, deleted and taken files, CRLF, conflicting edits, several runs, a monorepo app folder, an old stack file), runs the real CLI, and adds every module to the projects other tools make in `scripts/fixtures/foreign`. Because the result equals direct generation, `add` needs no install, smoke, or Docker cases of its own. When you add a module, add it to `addModuleOptions` and its rules in `apps/cli/src/add/choices.ts`, and a case to `scripts/test-add.cjs`.

`node scripts/test-upgrade.cjs <matrix.json> [framework]` checks the `upgrade` command on the same matrix (CI runs it in each templates job): each stack is generated with the previous release through `npx`, committed, and upgraded with the local CLI, and must then hold the same files as the stack generated directly. The previous release is built from its git tag and packed (`scripts/old-release.cjs`), and `upgrade` makes its baseline from the same tarball through `BTS_UPGRADE_PACKAGE`, so the tests never download the CLI from npm, where they would count as users. Its scenarios use a made-up old version through `BTS_UPGRADE_BASELINE` (merged edits, conflicts and the guide for coding agents, removed and deleted files, dependency bumps, CRLF, refusals, a monorepo app folder) and made-up code fixes through `BTS_MIGRATIONS_DIR` (`scripts/fixtures/migrations`). Code fixes for a release go in `apps/cli/src/migrations/<version>/` (see the README there); a release that renames or removes something users import from our files needs one, with a case in `scripts/test-upgrade.cjs`.

### Updating template dependencies

The versions written into generated projects are hardcoded in the templates' `config.json` files (and `TURBO_VERSION` in `apps/cli/src/builder/monorepoApps.ts`), like create-t3-app and create-next-app do, never `latest`. Before a release, run `npm run deps:update` (`-- --check` only lists): it moves each version to the newest release on npm in the same major and lists newer majors, which are upgraded by hand and tested. Then run `npm run test:templates` and let CI run the sample. The weekly `update-deps.yml` workflow does the same on Mondays and opens (or updates) a `deps/update` pull request with CI started on it, so usually you only merge it once CI is green.

No test framework configured. When added: CLI: `npx vitest run <file>`, Client: `npx jest <file>`

## Code Style Guidelines

### TypeScript Configuration

**CLI:** ES2020, NodeNext resolution (CommonJS output), strict, noUnusedLocals, noUnusedParameters, noImplicitReturns

**Client:** ES2017, ESNext modules, strict, react-jsx, `@/*` path alias

### Formatting (Prettier - shared via `@better-ts-stack/prettier-config`)

Semi-colons required, double quotes, ES5 trailing commas, print width 80, tab width 2 spaces, arrow functions always parentheses, LF line endings.

**Import Order:** `^react` → `^next` → `<THIRD_PARTY_MODULES>` → `^@repo/(.*)$` → `^@/` → `^[./]`

### ESLint Rules

- CLI: uses `@better-ts-stack/eslint-config/node`, no-unused-vars (error), no-floating-promises (error), no-explicit-any (warn), no-console (off)
- Web: eslint-config-next with core-web-vitals

### Naming Conventions

| Type                | Convention        | Example         |
| ------------------- | ----------------- | --------------- |
| Functions/variables | camelCase         | `buildProject`  |
| Types/Interfaces    | PascalCase        | `ProjectConfig` |
| Constants           | UPPER_SNAKE_CASE  | `DEFAULT_PORT`  |
| React components    | PascalCase        | `Button`        |
| Files               | match main export | `button.tsx`    |
| Booleans            | is/has prefix     | `isEnabled`     |

### Import Patterns

**CLI:** Use `node:` prefix for built-ins, named exports for utilities

```typescript
import fs from "fs-extra";
import path from "node:path";
import { cwd } from "node:process";

import { buildError } from "./types";
```

**Web:** Use `@/` path alias, prefer server components

```typescript
import * as React from "react";

import { cn } from "@/lib/utils";
```

### Error Handling

**CLI:** Use `buildError()` from `src/types/index.ts`, wrap async with try-catch, print through `src/ui` (`success`, `info`, `warn`, `error`)

**Client:** Next.js error boundaries, try-catch async, proper HTTP status codes

### React/Next.js Patterns

- Default: Server Components (no directive needed)
- Use `"use client"` only when needed (useState, useEffect, event handlers)
- Server first, in `apps/web` and in the Next.js template: do not `await` data at the top of a page or layout. Await inside the component that needs the data and wrap it in `<Suspense>`, so the rest of the page streams at once. The `vercel-react-best-practices` skill in `.agents/skills/` has the details (`async-suspense-boundaries`, `server-cache-react`)
- Write Tailwind classes in their canonical form, in `apps/web` and in the Next.js and TanStack templates: the theme utility when one exists (`rounded-4xl`, not `rounded-[2rem]`; `min-h-112`, not `min-h-[28rem]`), and `_` in an arbitrary value only where CSS needs a space, never after a comma (`bg-[linear-gradient(180deg,#f8fafc_0%,#eef2ff_100%)]`). The Tailwind CSS VS Code extension flags the long forms (`tailwindCSS.lint.suggestCanonicalClasses`)

```typescript
"use client";
import * as React from "react";
export function Component({ children, ...props }: React.ComponentProps<typeof SomeProvider>) {
  return <SomeProvider {...props}>{children}</SomeProvider>;
}
```

## Architecture

### CLI (`apps/cli/src/`)

```
src/
├── index.ts           # Entry point
├── args.ts            # Command-line flags (node:util parseArgs)
├── ui/                # Theme, prompts (@clack/core), and printed messages
├── types/             # Types & buildError()
├── prompts/           # Questions asked for options not given as flags
├── builder/           # Project generation pipeline
├── validators/        # Input validation (Zod)
├── output/            # Output formatting
└── modules/           # Module registry
```

Patterns: Barrel exports via `index.ts`, feature folders, pure functions, async/await, Zod validation, output through `src/ui`

### Web (`apps/web/`)

```
app/
├── layout.tsx         # Root layout
├── page.tsx           # Home page
├── docs/              # Documentation (fumadocs)
└── api/               # API routes
components/
├── ui/                # UI primitives (Radix, shadcn-style)
└── *.tsx              # Feature components
```

Patterns: Next.js App Router, Server Components default, Tailwind CSS v4, Radix UI, fumadocs

### Templates (`apps/cli/templates/`)

- `backend/express/` - Express.js template
- `backend/nestjs/` - NestJS template (ES modules)
- `frontend/nextjs/` - Next.js template
- `modules/` - Modular feature additions (Handlebars `.hbs` files)

## Module System

Modules in `apps/cli/templates/modules/` have `ModuleConfig` with: id, name, type ("base" | "database" | "feature"), dependencies, devDependencies, overrides, scripts, envVars. In a monorepo, each app is built like a single project, then `src/builder/dbPackage.ts` moves the owner's database files into `packages/db` (`@repo/db`, leaving re-exports at the old paths) and `src/builder/monorepo.ts` writes the root files, including the Dockerfiles and Compose file from `templates/monorepo/docker/`. `apps/web/lib/stack.ts` mirrors both for the website's file tree, and `upgrade` uses the moved-files list from `dbPackage.ts`. Every file ending in `.hbs` is rendered with Handlebars and written without the extension; other files are copied as they are. A file several modules share word for word lives once in `templates/partials/`, and each module's `.hbs` file includes it with `{{> name}}`.

## Dependencies

**CLI:** @clack/core, fs-extra, handlebars, zod

**Web:** next, react 19, tailwindcss v4, fumadocs-ui, lucide-react

**Shared packages:** `@better-ts-stack/eslint-config`, `@better-ts-stack/prettier-config`

## Important Notes

- Node.js 24+ required
- Run `npm run lint && npm run type:check` from root before committing
- CLI console output is expected (not an error)
- Use `buildError()` for all CLI error handling
- Husky + lint-staged configured at repo root: runs ESLint fix and Prettier on staged files
- No Cursor or Copilot rules configured
