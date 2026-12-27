import type { Framework } from "@/lib/stack";

export const GITHUB_URL = "https://github.com/Abdullah-dev0/better-ts-stack";
export const NPM_URL = "https://www.npmjs.com/package/better-ts-stack";

// The page's sections, in order; the status bar and the j/k keys use them
export const SECTIONS = [
  { id: "init", label: "init" },
  { id: "recipes", label: "recipes" },
  { id: "modules", label: "modules" },
  { id: "principles", label: "principles" },
  { id: "exit", label: "exit" },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

export interface NavLink {
  href: string;
  label: string;
}

// Links to sections of the home page only show in the mobile menu; wider
// screens reach them from the status bar
export const NAV_LINKS = [
  { href: "/docs", label: "Docs", isSection: false },
  { href: "/builder", label: "Builder", isSection: false },
  { href: "/#commands", label: "Existing apps", isSection: true },
  { href: "/#recipes", label: "Recipes", isSection: true },
  { href: "/#modules", label: "Modules", isSection: true },
  { href: "/docs/upgrade-notes", label: "Changelog", isSection: false },
] as const satisfies readonly (NavLink & { isSection: boolean })[];

// ============================================================================
// INIT PANE
// ============================================================================
export const INIT_PANE = {
  // The second line is drawn in the accent color
  headline: ["TypeScript projects,", "ready to run."],
  description:
    "Create an Express, NestJS, Next.js or TanStack Start app with auth, a database and Docker. You can also diagnose setup problems and add features to an app you already have.",
} as const;

// "better-ts-stack" in the figlet Big font, as the CLI prints it on terminals
// wider than 80 columns (apps/cli/src/ui/messages.ts)
export const WORDMARK = [
  "  _          _   _                   _                  _             _",
  " | |        | | | |                 | |                | |           | |",
  " | |__   ___| |_| |_ ___ _ __ ______| |_ ___ ______ ___| |_ __ _  ___| | __",
  " | '_ \\ / _ \\ __| __/ _ \\ '__|______| __/ __|______/ __| __/ _` |/ __| |/ /",
  " | |_) |  __/ |_| ||  __/ |         | |_\\__ \\      \\__ \\ || (_| | (__|   <",
  " |_.__/ \\___|\\__|\\__\\___|_|          \\__|___/      |___/\\__\\__,_|\\___|_|\\_\\",
].join("\n");

// ============================================================================
// MODULES PANE
// ============================================================================
export const MODULE_CATEGORIES = [
  "Frameworks",
  "Databases",
  "Auth & Payments",
  "AI SDKs",
  "Infra & Tooling",
] as const;

export type ModuleCategory = (typeof MODULE_CATEGORIES)[number];

export interface ModuleEntry {
  category: ModuleCategory;
  flag: string;
  title: string;
  description: string;
  frameworks: readonly Framework[];
}

export const MODULE_ENTRIES: ModuleEntry[] = [
  {
    category: "Frameworks",
    flag: "--framework express",
    title: "Express",
    description:
      "Express 5 with security headers, CORS, a health check route, and tsx watch.",
    frameworks: ["express"],
  },
  {
    category: "Frameworks",
    flag: "--framework nestjs",
    title: "NestJS",
    description:
      "NestJS 12 as ES modules, with security headers and a health controller.",
    frameworks: ["nestjs"],
  },
  {
    category: "Frameworks",
    flag: "--framework nextjs",
    title: "Next.js",
    description:
      "Next.js 16 App Router, React 19, Tailwind CSS v4, and shadcn/ui on Base UI.",
    frameworks: ["nextjs"],
  },
  {
    category: "Frameworks",
    flag: "--framework tanstack",
    title: "TanStack Start",
    description:
      "File-based routing, Vite in development, and a Nitro production server.",
    frameworks: ["tanstack"],
  },
  {
    category: "Databases",
    flag: "--database prisma",
    title: "Prisma",
    description:
      "PostgreSQL with a starter schema, a client, and migration scripts.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "Databases",
    flag: "--database drizzle",
    title: "Drizzle",
    description:
      "PostgreSQL with a typed schema, a client, and drizzle-kit scripts.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "Databases",
    flag: "--database mongoose",
    title: "Mongoose",
    description: "MongoDB with a connection helper and a typed User model.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "Auth & Payments",
    flag: "--auth",
    title: "Authentication",
    description:
      "Better Auth for every framework: email verification, password reset, and GitHub and Google sign-in. Full-stack apps get sign-in, sign-up, and reset pages.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "Auth & Payments",
    flag: "--payments polar",
    title: "Payments (Polar)",
    description:
      "Subscriptions through the Better Auth plugin: checkout, the customer portal, and a signed webhook. Needs auth and a database.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "Auth & Payments",
    flag: "--payments stripe",
    title: "Payments (Stripe)",
    description:
      "Stripe Checkout, the billing portal, a signed webhook, and a subscription table. Needs auth and a database.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "AI SDKs",
    flag: "--ai vercel",
    title: "AI chat (Vercel AI SDK)",
    description:
      "A streaming chat route through the Vercel AI Gateway, and a chat page with a Stop button on Next.js and TanStack Start.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "AI SDKs",
    flag: "--ai tanstack",
    title: "AI chat (TanStack AI)",
    description:
      "The same chat route and page on TanStack AI with its OpenAI adapter.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "Infra & Tooling",
    flag: "--monorepo",
    title: "Monorepo",
    description:
      "A Turborepo with this web app in apps/web and an optional Express or NestJS api in apps/api.",
    frameworks: ["nextjs", "tanstack"],
  },
  {
    category: "Infra & Tooling",
    flag: "--rate-limit",
    title: "Rate limiting",
    description: "Per-IP limits with express-rate-limit or @nestjs/throttler.",
    frameworks: ["express", "nestjs"],
  },
  {
    category: "Infra & Tooling",
    flag: "--docker",
    title: "Docker",
    description:
      "A multi-stage Dockerfile, a Compose file, and scripts to run them.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "Infra & Tooling",
    flag: "--ci",
    title: "GitHub Actions CI",
    description: "A workflow that installs, builds, type-checks, and lints.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "Infra & Tooling",
    flag: "--agents",
    title: "AGENTS.md",
    description: "Instructions for AI coding agents, on by default.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    category: "Infra & Tooling",
    flag: "--vscode",
    title: "VS Code settings",
    description: "Workspace settings and recommended extensions.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
];

// ============================================================================
// LATER COMMANDS: what the CLI does with a project that already exists
// ============================================================================
export const LATER_COMMANDS = [
  {
    title: "doctor",
    hint: "find setup problems in an existing app",
    description:
      "Check dependencies, environment settings, database connections, pending migrations and Docker health. Run in a trusted app, as it connects to configured databases.",
    args: "better-ts-stack@latest doctor",
    href: "/docs/usage#checking-a-project",
  },
  {
    title: "add",
    hint: "add auth, payments or Docker to your app",
    description:
      "Choose modules like Better Auth, AI chat or Stripe. In apps built with other tools, you get a guide for connecting the new files to your code.",
    args: "better-ts-stack@latest add",
    href: "/docs/usage#adding-modules-later",
  },
  {
    title: "upgrade",
    hint: "update a project created with Better TS Stack",
    description:
      "Preview template changes for a Better TS Stack project. Remove --dry-run to merge updates with your edits on a new Git branch.",
    args: "better-ts-stack@latest upgrade --dry-run",
    href: "/docs/usage#upgrading-a-project",
  },
] as const;

// ============================================================================
// PRINCIPLES PANE
// ============================================================================
export const PRINCIPLES = [
  {
    title: "strict typescript",
    description:
      "strict: true in every template, with ESLint and Prettier configured and passing on the first run.",
  },
  {
    title: "zero bloat",
    description:
      "Skip the database or auth and their packages and files are not there. Nothing to delete.",
  },
  {
    title: "zero lock-in",
    description:
      "A plain project you own. No generator runtime, no wrapper package, no account.",
  },
] as const;

// ============================================================================
// FOOTER
// ============================================================================
export const FOOTER_LINKS = [
  { href: "/docs", label: "docs", external: false },
  { href: "/docs/usage", label: "usage", external: false },
  { href: "/docs/structure", label: "structure", external: false },
  { href: "/docs/troubleshooting", label: "troubleshooting", external: false },
  { href: GITHUB_URL, label: "github", external: true },
  { href: NPM_URL, label: "npm", external: true },
] as const satisfies readonly (NavLink & { external: boolean })[];
