# Better TS Stack

[![npm version](https://img.shields.io/npm/v/better-ts-stack)](https://www.npmjs.com/package/better-ts-stack)
[![npm downloads](https://img.shields.io/npm/dm/better-ts-stack)](https://www.npmjs.com/package/better-ts-stack)
[![CI](https://github.com/Abdullah-dev0/better-ts-stack/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Abdullah-dev0/better-ts-stack/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Create and maintain TypeScript apps with **Express, NestJS, Next.js or TanStack Start**. Use `doctor` to diagnose setup problems, `add` to extend an app and `upgrade` to bring a generated project up to date.

[Build a stack](https://better-ts-stack.abdullahtech.me/builder) · [Documentation](https://better-ts-stack.abdullahtech.me/docs) · [Release notes](https://github.com/Abdullah-dev0/better-ts-stack/releases)

## Already have an app?

**`doctor` and `add` work even if you created the app by hand or with another tool.** With Node.js 24 or later, run this in a project you trust.

```bash
npx better-ts-stack@latest doctor
```

```text
  shop-api · Existing project
  Stack  express · drizzle · Docker · npm

✓ Declared dependencies installed
✓ PostgreSQL connection verified
! Pending Drizzle migrations: 0000_init
✓ Docker Engine 29.10.2 is running
✓ Compose service db: running (healthy)

  4 passed · 1 warning · 0 failed
```

### Diagnose setup problems with `doctor`

Check Node.js and dependency versions, missing environment variables, port conflicts, database connectivity and Docker Compose health. For PostgreSQL, `doctor` also checks pending Prisma and Drizzle migrations in standard locations.

It connects to configured databases, including remote hosts. It leaves files unchanged and never applies migrations. Warnings alone exit with code `0`. Failed checks exit with code `1`.

```bash
# Check one app in an existing workspace and get a JSON report
npx better-ts-stack@latest doctor --cwd apps/web --json
```

In a Better TS Stack monorepo, running from either app checks the whole workspace. [See all checks](apps/cli/README.md#checking-a-project).

### Extend an app with `add`

Preview what a module will change, then run the command without `--dry-run` to apply it.

```bash
npx better-ts-stack@latest add docker ci --dry-run
npx better-ts-stack@latest add docker ci
```

You can also add a database, Better Auth, AI chat, payments, rate limiting, coding agent instructions or VS Code settings.

- **Existing apps** get the new module files and a `better-ts-stack-add.md` guide when you need to wire them into your own code.
- **Generated apps** get updates to unchanged files. Changes for files you've edited go into a patch for review.
- **Name conflicts** prompt you before replacement. `--yes` keeps your files. Use `--overwrite` only if you intend to replace edited files too.

[See module options and examples](apps/cli/README.md#adding-modules-later).

### Update generated projects with `upgrade`

For projects created with **Better TS Stack 2.2.0 or later**, start with a clean Git working tree and preview the template changes.

```bash
npx better-ts-stack@latest upgrade --dry-run
npx better-ts-stack@latest upgrade
```

The CLI compares your original templates with the latest ones and merges the difference into your project on a new Git branch. If edits overlap, `better-ts-stack-upgrade.md` walks you through the conflicts. [How upgrades work](apps/cli/README.md#upgrading-a-project).

## Start a new project

```bash
# Choose your stack interactively
npx better-ts-stack@latest

# Or generate a Next.js app with PostgreSQL, authentication and Docker
npx better-ts-stack@latest my-app --framework nextjs --database drizzle --auth --docker --yes
```

Follow the printed steps to install dependencies, configure the database and start the app. You can also [pick a stack in the browser](https://better-ts-stack.abdullahtech.me/builder) and copy the command.

| Choose | Options |
| --- | --- |
| Application | Express or NestJS API, Next.js or TanStack Start full-stack app |
| Monorepo | Turborepo with a web app, optional API and shared database package |
| Database | PostgreSQL with Prisma or Drizzle, MongoDB with Mongoose |
| Authentication | Better Auth with email verification, password reset, GitHub and Google sign-in |
| Payments | Stripe or Polar subscriptions, checkout, customer portal and webhooks |
| AI chat | Vercel AI SDK or TanStack AI with a streaming chat route |
| Tooling | npm, pnpm or Bun, Docker Compose, GitHub Actions, VS Code and coding agent instructions |

Every project includes strict TypeScript, ESLint and Prettier.

## CLI reference

<details>
<summary>Creation flags, defaults and interactive prompts</summary>

### Flags

Every prompt has a flag. Options you leave out are asked interactively, unless you pass `--yes`.

```bash
# No prompts at all
npx better-ts-stack my-api --framework nestjs --database prisma --auth --yes

# Create the project in the current (empty) directory
npx better-ts-stack . --framework nextjs --database drizzle --pm pnpm
```

| Flag                               | Values                                                               |
| ---------------------------------- | -------------------------------------------------------------------- |
| `--framework <name>`               | `express`, `nestjs`, `nextjs`, `tanstack`                            |
| `--database <name>`                | `none`, `prisma`, `drizzle`, `mongoose`                              |
| `--pm <name>`                      | `npm`, `pnpm`, `bun`                                                 |
| `--auth` / `--no-auth`             | Add authentication                                                   |
| `--ai <name>`                      | `none`, `vercel`, `tanstack`: a streaming AI chat                    |
| `--payments <name>`                | `none`, `polar`, `stripe`: subscriptions (needs auth and a database) |
| `--monorepo`                       | Turborepo with `apps/web` and `apps/api`                             |
| `--api <name>`                     | `express`, `nestjs`, `none`: the monorepo api                        |
| `--owner <app>`                    | `web`, `api`: the monorepo app with auth and data                    |
| `--docker` / `--no-docker`         | Add Docker files                                                     |
| `--rate-limit` / `--no-rate-limit` | Add rate limiting (Express and NestJS)                               |
| `--ci` / `--no-ci`                 | Add a GitHub Actions workflow                                        |
| `--no-agents`                      | Leave out AGENTS.md (added by default)                               |
| `--vscode` / `--no-vscode`         | Add VS Code settings and recommended extensions                      |
| `--git` / `--no-git`               | Initialize a git repository                                          |
| `--install` / `--no-install`       | Install dependencies                                                 |
| `-y`, `--yes`                      | Use defaults for missing options, no prompts                         |
| `--dry-run`                        | List what would be created, write nothing                            |
| `-h`, `--help`                     | Show help                                                            |
| `-v`, `--version`                  | Show the version                                                     |

`--database` names the ORM, which also selects the database: `prisma` and `drizzle` use PostgreSQL, `mongoose` uses MongoDB.

With `--yes`, the defaults are Express, no database, no auth, no rate limiting, no Docker, no CI, no VS Code settings, an `AGENTS.md`, git initialized, and dependencies not installed. The package manager defaults to the one that ran the CLI: `pnpm` for `pnpm dlx`, `bun` for `bunx`, and `npm` otherwise.

The project path can be a name (`my-app`), a nested path (`apps/api`), or `.` for the current directory. The last folder name becomes the `package.json` name.

### Prompt Flow

The CLI guides you through these questions in order:

1. **Project name.** A name or a path. The folder name becomes the `package.json` name.
2. **Monorepo.** One project, or a Turborepo with `apps/web` and `apps/api`?
3. **Framework.**
   - In a monorepo: the web app (`Next.js` or `TanStack Start`) and the api (`Express`, `NestJS`, or none)
   - Otherwise: `Backend API` (`Express` or `NestJS`) or `Full-stack` (`Next.js` or `TanStack Start`)
4. **Database.** `none`, `PostgreSQL`, or `MongoDB`.
5. **ORM or ODM**, when a database is selected: `Prisma` or `Drizzle` for PostgreSQL, `Mongoose` for MongoDB.
6. **Package manager.** `npm`, `pnpm`, or `bun`.
7. **Docker.** A Dockerfile for each app and a Compose file at the project root.
8. **Authentication.** Better Auth for every framework. Next.js and TanStack Start need a database, unless a monorepo api runs auth.
9. **AI chat.** `None`, `Vercel AI SDK`, or `TanStack AI`.
10. **Payments.** `None`, `Polar`, or `Stripe`. Asked only with auth and a database.
11. **Owner.** In a monorepo with an api: the app that runs auth, the database, AI chat, and payments.
12. **Rate limiting.** Express, NestJS, or a monorepo api.
13. **CI.** A GitHub Actions workflow.
14. **VS Code.** Workspace settings and recommended extensions.
15. **Git.** Initialize a repository.
16. **Install dependencies.** Run the install command now.

> **Note**: The CLI does not ask for a port. The server port defaults to `3000` via the `PORT` environment variable.

</details>

<details>
<summary>Generated files, modules and technology versions</summary>

## What You Get

A generated project includes:

- TypeScript in strict mode across all generated files
- ESLint and Prettier configuration
- Environment variable setup (`.env.example` / `.env`)
- A health check endpoint (`GET /health`) for backend projects
- Database connection and ORM setup (if selected)
- Authentication scaffolding (if selected)
- A streaming AI chat route, and a chat page for Next.js and TanStack Start (if selected)
- Polar or Stripe checkout, customer portal, and webhook (if selected)
- Docker files (if selected)
- A GitHub Actions workflow (if selected)
- An `AGENTS.md` with the stack, commands, and rules for AI coding agents, plus a `CLAUDE.md` that points Claude Code to it (always, unless you pass `--no-agents`)
- VS Code settings that fix lint problems on save, and recommended extensions for the stack (if selected)
- Optional git repository initialization

## Available Modules

### Backend — Express

- Express.js server with TypeScript
- Middleware: `cors`, `helmet`, `morgan`
- Health check route at `/health`
- `dev`, `build`, `start`, `lint`, `format`, `type:check` scripts

### Backend — NestJS

- NestJS 12 server with TypeScript and ES modules
- `helmet` and CORS enabled, shutdown hooks for clean database disconnects
- Health check route at `/health`
- `dev` (`nest start --watch`), `build`, `start`, `lint`, `format`, `type:check` scripts

### Frontend — Next.js

- Next.js 16 with React 19 and App Router
- Tailwind CSS v4 with shadcn/ui components built on Base UI (`base-vega` style), ready for `npx shadcn add`
- `dev`, `build`, `start`, `lint` scripts
- With Better Auth, `proxy.ts` redirects signed-out visitors away from `/dashboard`

### Frontend — TanStack Start

- TanStack Start (React) with TanStack Router, React Query, and SSR
- Tailwind CSS v4 with shadcn/ui components built on Base UI (`base-vega` style), ready for `npx shadcn add`
- Production server built by Nitro (`node .output/server/index.mjs`), also used in Docker
- `~/*` path alias, also used by `components.json`
- `dev`, `build`, `start`, `preview`, `type:check`, `lint` scripts
- Auth routes use server functions (`createServerFn`) with cookie-based sessions

### Database modules

| Combination                                         | Template files generated                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| PostgreSQL + Prisma (Express)                       | `prisma/schema.prisma`, `src/lib/prisma.ts`                                           |
| PostgreSQL + Prisma (NestJS)                        | `prisma/schema.prisma`, `src/prisma/prisma.service.ts`, `src/prisma/prisma.module.ts` |
| PostgreSQL + Drizzle (NestJS)                       | `src/database/schema.ts`, `src/database/database.module.ts`, `drizzle.config.ts`      |
| MongoDB + Mongoose (NestJS)                         | `src/users/user.schema.ts` (connection set up in `src/app.module.ts`)                 |
| PostgreSQL + Prisma (Next.js / TanStack)            | `prisma/schema.prisma`, `lib/prisma.ts` / `src/lib/prisma.ts`, `prisma.config.ts`     |
| PostgreSQL + Drizzle (Express / Next.js / TanStack) | `src/lib/schema.ts` / `lib/schema.ts`, database helper, `drizzle.config.ts`           |
| MongoDB + Mongoose (Express / Next.js / TanStack)   | `src/lib/db.ts` / `lib/db.ts`, `src/models/User.ts` / `models/User.ts`                |

### Auth modules

| Context            | Implementation                  | Generated files                                                                                      |
| ------------------ | ------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Express backend    | Better Auth                     | `src/lib/auth.ts`, `src/lib/email.ts`, `src/middleware/requireAuth.ts`, `src/routes/me.ts`           |
| NestJS backend     | Better Auth                     | `src/auth/` (auth server, module, emails), `src/me/me.controller.ts`                                 |
| Next.js fullstack  | Better Auth (requires database) | `lib/auth.ts`, `lib/auth-client.ts`, `app/api/auth/[...all]/route.ts`                                |
| TanStack fullstack | Better Auth (requires database) | `src/lib/auth.ts`, `src/lib/auth-client.ts`, `src/lib/auth-functions.ts`, `src/routes/api/auth/$.ts` |

### Docker module

| Files generated                             |
| ------------------------------------------- |
| `Dockerfile` (multi-stage, framework-aware) |
| `docker-compose.yml`                        |
| `.dockerignore`                             |

Scripts added: `docker:build`, `docker:up`, `docker:down`, `docker:logs`

## Technology Stack

| Layer              | Technology                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| Runtime            | Node.js 24+ with TypeScript 6.0                                                                      |
| Backend framework  | Express.js 5 / NestJS 12                                                                             |
| Frontend framework | Next.js 16 / TanStack Start / React 19                                                               |
| Database ORMs      | Prisma, Drizzle, Mongoose                                                                            |
| Auth               | Better Auth                                                                                          |
| AI chat            | Vercel AI SDK or TanStack AI                                                                         |
| Payments           | Polar or Stripe, through the Better Auth plugins                                                     |
| Monorepo           | Turborepo                                                                                            |
| Hot reload         | `tsx watch` (Express) / `nest start --watch` (NestJS) / `next dev` (Next.js) / `vite dev` (TanStack) |
| Linting            | ESLint 10 with TypeScript plugin                                                                     |
| Formatting         | Prettier                                                                                             |

</details>

## Testing and contributing

The [CI workflow](https://github.com/Abdullah-dev0/better-ts-stack/actions/workflows/ci.yml) checks all 694 supported template combinations for v2.7.0. It runs a sample through installation, builds and server checks on Linux and Windows, with Docker tests on Linux.

[Report a bug or suggest a feature](https://github.com/Abdullah-dev0/better-ts-stack/issues). For setup problems, include your framework, package manager and the relevant `doctor` output. Remove private details before posting.

## License

[MIT](LICENSE)
