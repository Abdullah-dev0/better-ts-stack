import type { Framework } from "@/lib/stack";

export const GITHUB_URL = "https://github.com/Abdullah-dev0/better-ts-stack";
export const NPM_URL = "https://www.npmjs.com/package/better-ts-stack";

// The page's sections, in order; the status bar and the number keys use them
export const SECTIONS = [
  { id: "init", label: "init" },
  { id: "recipes", label: "recipes" },
  { id: "modules", label: "modules" },
] as const;

export interface NavLink {
  href: string;
  label: string;
}

// Links to sections of the home page only show in the mobile menu; wider
// screens reach them from the status bar
export const NAV_LINKS = [
  { href: "/docs", label: "Docs", isSection: false },
  { href: "/builder", label: "Builder", isSection: false },
  { href: "/#modules", label: "Modules", isSection: true },
  { href: "/docs/upgrade-notes", label: "Changelog", isSection: false },
] as const satisfies readonly (NavLink & { isSection: boolean })[];

// ============================================================================
// INIT PANE
// ============================================================================
export const INIT_PANE = {
  tagline: "TypeScript projects, ready to run.",
  description:
    "A CLI that scaffolds Express, NestJS, Next.js, and TanStack Start projects with a database, authentication, and Docker already set up.",
  hint: "Run it with no flags and it asks for each option.",
  builder: {
    link: "open builder",
  },
} as const;

// ============================================================================
// MODULES PANE
// ============================================================================
export interface ModuleEntry {
  flag: string;
  title: string;
  description: string;
  frameworks: readonly Framework[];
}

export const MODULE_ENTRIES: ModuleEntry[] = [
  {
    flag: "--framework express",
    title: "Express",
    description:
      "Express 5 with security headers, CORS, a health check route, and tsx watch.",
    frameworks: ["express"],
  },
  {
    flag: "--framework nestjs",
    title: "NestJS",
    description:
      "NestJS 12 as ES modules, with security headers and a health controller.",
    frameworks: ["nestjs"],
  },
  {
    flag: "--framework nextjs",
    title: "Next.js",
    description:
      "Next.js 16 App Router, React 19, Tailwind CSS v4, and shadcn/ui on Base UI.",
    frameworks: ["nextjs"],
  },
  {
    flag: "--framework tanstack",
    title: "TanStack Start",
    description:
      "File-based routing, Vite in development, and a Nitro production server.",
    frameworks: ["tanstack"],
  },
  {
    flag: "--database prisma",
    title: "Prisma",
    description:
      "PostgreSQL with a starter schema, a client, and migration scripts.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--database drizzle",
    title: "Drizzle",
    description:
      "PostgreSQL with a typed schema, a client, and drizzle-kit scripts.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--database mongoose",
    title: "Mongoose",
    description: "MongoDB with a connection helper and a typed User model.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--auth",
    title: "Authentication",
    description:
      "Better Auth for every framework: email verification, password reset, and GitHub and Google sign-in. Full-stack apps get sign-in, sign-up, and reset pages.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--ai vercel",
    title: "AI chat (Vercel AI SDK)",
    description:
      "A streaming chat route through the Vercel AI Gateway, and a chat page with a Stop button on Next.js and TanStack Start.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--ai tanstack",
    title: "AI chat (TanStack AI)",
    description:
      "The same chat route and page on TanStack AI with its OpenAI adapter.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--payments polar",
    title: "Payments (Polar)",
    description:
      "Subscriptions through the Better Auth plugin: checkout, the customer portal, and a signed webhook. Needs auth and a database.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--payments stripe",
    title: "Payments (Stripe)",
    description:
      "Stripe Checkout, the billing portal, a signed webhook, and a subscription table. Needs auth and a database.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--monorepo",
    title: "Monorepo",
    description:
      "A Turborepo with this web app in apps/web and an optional Express or NestJS api in apps/api.",
    frameworks: ["nextjs", "tanstack"],
  },
  {
    flag: "--rate-limit",
    title: "Rate limiting",
    description: "Per-IP limits with express-rate-limit or @nestjs/throttler.",
    frameworks: ["express", "nestjs"],
  },
  {
    flag: "--docker",
    title: "Docker",
    description:
      "A multi-stage Dockerfile, a Compose file, and scripts to run them.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--ci",
    title: "GitHub Actions CI",
    description: "A workflow that installs, builds, type-checks, and lints.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
    flag: "--agents",
    title: "AGENTS.md",
    description: "Instructions for AI coding agents, on by default.",
    frameworks: ["express", "nestjs", "nextjs", "tanstack"],
  },
  {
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
    title: "add a module later",
    description:
      "Puts auth, AI chat, payments, Docker, and more into a project you already have.",
    command: "npx better-ts-stack@latest add",
    href: "/docs/usage#adding-modules-later",
  },
  {
    title: "upgrade an older project",
    description:
      "Merges the current templates into your project and keeps your edits.",
    command: "npx better-ts-stack@latest upgrade",
    href: "/docs/usage#upgrading-a-project",
  },
] as const;

// ============================================================================
// PRINCIPLES PANE
// ============================================================================
export const PRINCIPLES = [
  {
    title: "strict by default",
    description:
      "Strict TypeScript in every template, with ESLint and Prettier configured.",
  },
  {
    title: "only what you pick",
    description:
      "Skip the database or auth and their packages and files are not there.",
  },
  {
    title: "nothing left behind",
    description: "A plain project you own. No generator runtime, no lock-in.",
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
