# better-ts-stack

> A CLI that scaffolds TypeScript backend and full-stack projects.

`better-ts-stack` creates an Express, NestJS, Next.js, or TanStack Start project with TypeScript, ESLint, and Prettier set up. Database, authentication, AI chat, payments, Docker, a Turborepo monorepo, and git are optional.

## Quick Start

```bash
# Run instantly with npx
npx better-ts-stack

# Or install globally
npm install -g better-ts-stack
better-ts-stack
```

Run the command and answer the prompts. The CLI creates the project folder.

## Flags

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
| `--vscode` / `--no-vscode`         | Add VS Code settings and extensions                                  |
| `--git` / `--no-git`               | Initialize a git repository                                          |
| `--install` / `--no-install`       | Install dependencies                                                 |
| `-y`, `--yes`                      | Use defaults for missing options, no prompts                         |
| `--dry-run`                        | List what would be created, write nothing                            |
| `-h`, `--help`                     | Show help                                                            |
| `-v`, `--version`                  | Show the version                                                     |

`--database` names the ORM, which also selects the database: `prisma` and `drizzle` use PostgreSQL, `mongoose` uses MongoDB.

With `--yes`, the defaults are Express, no database, no auth, no rate limiting, no Docker, no CI, no VS Code settings, an `AGENTS.md`, git initialized, and dependencies not installed. The package manager defaults to the one that ran the CLI: `pnpm` for `pnpm dlx`, `bun` for `bunx`, and `npm` otherwise.

The project path can be a name (`my-app`), a nested path (`apps/api`), or `.` for the current directory.

## Checking a project

```bash
npx better-ts-stack doctor
npx better-ts-stack doctor --cwd apps/web --json
```

Run `doctor` in an Express, NestJS, Next.js or TanStack Start app. In a generated monorepo, either app leads back to the root and all packages are checked. In other workspaces, point `--cwd` at the app.

- Checks Node against `engines.node`, installed dependencies against `package.json`, and conflicting lockfiles.
- Reads local environment settings and reports missing keys by name. Keys from an external project's `.env.example` are advisory because some may be optional.
- Checks the local app port and connects to the configured database, including remote URLs. PostgreSQL runs `SELECT 1` using `DATABASE_URL`. MongoDB sends a ping using `MONGODB_URI` or a MongoDB `DATABASE_URL`. Run this on projects you trust.
- Compares PostgreSQL migration history with Prisma's `prisma/migrations` or Drizzle's journal in `migrations` or `drizzle`. In generated monorepos the files live under `packages/db`. Custom migration folders or history tables are unsupported. Pending migrations are warnings. No migration is applied.
- When Docker files are present, checks the Docker daemon and Compose services. Stopped or missing services produce warnings. An unhealthy container, a failed exit or a failed database connection makes the check fail.
- Uses the recorded stack to check generated projects for required settings and available upgrades relative to the running CLI. When versions match, it also lists missing template files.

The command leaves files unchanged. Warnings alone exit with code 0. Failed checks or an unreadable project exit with code 1. Use `--json` for a machine-readable report. To create a project named `doctor`, use `better-ts-stack ./doctor`.

## Adding modules later

`better-ts-stack add` adds modules to a project you already generated: `database`, `auth`, `ai`, `payments`, `docker`, `rate-limit`, `ci`, `agents`, and `vscode`. It reads the `betterTsStack` record in `package.json` (in a monorepo, from the root or any app folder), so it uses the same templates and rules as a new project. Projects from 2.2.0 to 2.5.x keep it in `better-ts-stack.json`, which `add` moves into `package.json`.

```bash
npx better-ts-stack add auth
npx better-ts-stack add docker ci --yes
npx better-ts-stack add ai --ai vercel --cwd my-app
npx better-ts-stack add auth payments --payments stripe --dry-run
npx better-ts-stack add auth --database prisma --yes
```

It never overwrites your work:

- New files are created.
- Files you have not changed since they were generated are updated.
- `package.json` and `.env` files only get the missing dependencies, scripts, and keys. Values you set stay.
- Changes to files you edited go to `better-ts-stack-add.patch`. Review it, run `git apply better-ts-stack-add.patch`, then delete it.
- If a new file would replace one of yours, the CLI asks first. `--yes` keeps yours. `--overwrite` replaces it and other edited files.

Leave out the modules to pick them from a list. `--ai`, `--payments`, and `--database` choose the SDK, the provider, and the database library, and add the module on their own. `--install` installs the new dependencies; with `--yes` they are installed when `node_modules` exists. `--dry-run` lists the changes without writing anything.

### Projects better-ts-stack did not create

`add` also works in any Express, NestJS, Next.js, or TanStack Start project. It reads the framework, the database library (Prisma, Drizzle, or Mongoose), the package manager, the import alias, and where the code lives (`src/app` or `app`) from the project, and warns when the project already has its own auth, AI, payments, or rate limiting. Ours goes next to it.

- The module's files are created, and the files they import that the project lacks, such as `env.ts`.
- `package.json` and `.env` get the module's packages, scripts, and keys. A Prisma schema gets the new models at the end.
- Your own files, such as the app's entry, layout, header, or page, are never changed. How the module wires itself into them goes to `better-ts-stack-add.md`, with the change our template makes. Follow it, then delete it.
- `--overwrite` replaces your files with ours as well, including the app's own. Use it only on a project you can reset with Git.

In a monorepo, run it in the app's folder with `--cwd`. Auth and payments store users through Prisma, Drizzle, or Mongoose, so a project on TypeORM, Sequelize, Kysely, MikroORM, or Knex can add every other module.

Auth in Next.js or TanStack Start and payments store users in a database. When the project has none, `add` asks for one (PostgreSQL with Prisma or Drizzle, or MongoDB with Mongoose) and adds it in the same run; with `--yes`, name it with `--database`. In a monorepo it goes in `packages/db` (`@repo/db`), wired to the app that owns users and data. Payments bring auth with them.

## Upgrading a project

`better-ts-stack upgrade` brings a project made with an older version up to the current templates, without losing what you wrote. Run it in the project (in a monorepo, at the root or in an app folder):

```bash
npx better-ts-stack@latest upgrade
npx better-ts-stack@latest upgrade --dry-run
```

It makes the project twice, as the old version made it (`npx better-ts-stack@<that version>`) and as the new one makes it, and merges the difference into your files:

- Files you have not changed are updated, and files the new version no longer has are deleted.
- Files you edited are merged with `git merge-file`: your edits stay. Where you and the new version changed the same lines, the file gets git conflict markers, and `better-ts-stack-upgrade.md` says how to finish. Ask your coding agent to "finish the better-ts-stack upgrade": the generated `AGENTS.md` points it at that file. The CLI itself calls no AI.
- `package.json` gets the new versions of the dependencies you did not change, and lists the new major versions. `.env` files only get new keys.
- Files you deleted stay deleted, and files of your own are never looked at.
- When a release renames something your own files import, a code fix shipped with it renames it in your files too.

The project needs a git repository with no uncommitted changes. The result is committed on a new branch, `better-ts-stack/upgrade-<version>`, so going back is switching branches; `--no-branch` stays on the current branch and does not commit. Then it installs and runs `type:check` and `build`; `--no-verify` skips that. `--overwrite` replaces the files you edited instead of merging them. Projects made before 2.2.0 have no record of their version and cannot be upgraded.

## What It Can Scaffold

| Project type   | Stack                                                                    | Optional setup                                                                                     |
| -------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Backend API    | Express 5 or NestJS 12 + TypeScript                                      | PostgreSQL, MongoDB, Prisma, Drizzle, Mongoose, Better Auth, AI chat, Polar or Stripe, Docker, git |
| Full-stack app | Next.js 16 or TanStack Start + React 19                                  | PostgreSQL, MongoDB, Prisma, Drizzle, Mongoose, Better Auth, AI chat, Polar or Stripe, Docker, git |
| Monorepo       | Next.js or TanStack Start in `apps/web`, Express or NestJS in `apps/api` | The same; Docker builds each app from the root and runs both with one Compose file                 |

Notes:

- Better Auth is offered for every framework; full-stack projects need a database for it.
- Payments need auth and a database.

## Interactive Prompt Flow

Without flags, the CLI asks, in order:

1. **Project name.** A name or a path. The folder name becomes the `package.json` name.
2. **Monorepo.** One project, or a Turborepo with `apps/web` and `apps/api`?
3. **Framework.**
   - In a monorepo: the web app (`Next.js` or `TanStack Start`) and the api (`Express`, `NestJS`, or none)
   - Otherwise: `Backend API` (`Express` or `NestJS`) or `Full-stack` (`Next.js` or `TanStack Start`)
4. **Database.** `none`, `PostgreSQL`, or `MongoDB`.
5. **ORM or ODM**, when a database is selected: `Prisma` or `Drizzle` for PostgreSQL, `Mongoose` for MongoDB.
6. **Package manager.** `npm`, `pnpm`, or `bun`.
7. **Docker.** In a monorepo, each app gets a `Dockerfile` and the root a `docker-compose.yml` that runs both apps and the database.
8. **Authentication.** Better Auth for every framework. Next.js and TanStack Start need a database, unless a monorepo api runs auth.
9. **AI chat.** `None`, `Vercel AI SDK`, or `TanStack AI`.
10. **Payments.** `None`, `Polar`, or `Stripe`. Asked only with auth and a database.
11. **Owner.** In a monorepo with an api: the app that runs auth, the database, AI chat, and payments.
12. **Rate limiting.** Express, NestJS, or a monorepo api.
13. **CI.** A GitHub Actions workflow.
14. **VS Code.** Workspace settings and recommended extensions.
15. **Git.** Initialize a repository.
16. **Install dependencies.** Run the install command now.

`AGENTS.md` and `CLAUDE.md` are added without a question; pass `--no-agents` to leave them out.

The CLI does not ask for a port. Backend projects default to `PORT=3000`.

## What You Get

Every generated project includes:

- TypeScript with strict mode enabled
- ESLint and Prettier pre-configured
- `.env.example` and `.env` setup
- Ready-to-run project scripts
- Health check endpoint at `/health` for backend projects
- shadcn/ui components built on Base UI for Next.js and TanStack Start projects
- Database wiring and schema setup when selected
- Authentication scaffolding when selected
- A streaming AI chat route, and a chat page on Next.js and TanStack Start, when selected
- Polar or Stripe checkout, customer portal, and webhook when selected
- Docker files when selected
- Optional git repository initialization

## Requirements

- Node.js 24 or later

## Links

- [Documentation](https://better-ts-stack.abdullahtech.me/docs)
- [GitHub Repository](https://github.com/Abdullah-dev0/better-ts-stack)
- [Issue Tracker](https://github.com/Abdullah-dev0/better-ts-stack/issues)

## License

MIT
