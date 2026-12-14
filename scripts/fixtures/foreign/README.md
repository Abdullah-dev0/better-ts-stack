# Projects better-ts-stack did not create

Small copies of what other tools generate, for `scripts/test-add.cjs`: the
`add` command must work in them too.

- `nextjs`: create-next-app with `src/`, Tailwind, and Prisma set up as in
  Prisma's Next.js guide
- `express`: an Express server in `src/server.ts` with its own Prisma client
- `nestjs`: `nest new` (CommonJS), no database
- `tanstack`: TanStack Start with Drizzle set up as in Drizzle's guide

`env` and `gitignore` become `.env` and `.gitignore` when a test copies a
fixture, so this repository's own ignore rules leave them alone.
