"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { useSearchParams } from "next/navigation";

import {
  Ban,
  Bot,
  Code,
  CreditCard,
  Gauge,
  RotateCcw,
  Share2,
  Shuffle,
  X,
} from "lucide-react";
import {
  siBetterauth,
  siBun,
  siDocker,
  siDrizzle,
  siExpress,
  siGithubactions,
  siMongoose,
  type SimpleIcon,
  siNestjs,
  siNextdotjs,
  siNpm,
  siPnpm,
  siPrisma,
  siStripe,
  siTanstack,
  siTurborepo,
  siVercel,
} from "simple-icons";

import { type CommandCopy, CopyButton } from "@/components/home/copy-button";
import { isTyping } from "@/components/home/package-manager";
import { analytics } from "@/lib/analytics";
import {
  AI_OPTIONS,
  API_OPTIONS,
  buildCommand,
  buildTree,
  canUseAuth,
  canUsePayments,
  canUseRateLimit,
  DATABASE_OPTIONS,
  DEFAULT_CHOICES,
  type FileSource,
  FRAMEWORK_OPTIONS,
  fromSearchParams,
  isBackend,
  isValidProjectName,
  listProjectFiles,
  matchesPreset,
  mustApiOwn,
  normalizeChoices,
  OWNER_OPTIONS,
  PACKAGE_MANAGER_OPTIONS,
  PAYMENTS_OPTIONS,
  PROJECT_NAME,
  type ProjectFile,
  type SearchParams,
  STACK_PRESETS,
  type StackChoices,
  toSearchParams,
  type TreeNode,
} from "@/lib/stack";
import { cn } from "@/lib/utils";

const SOURCE_STYLES: Record<
  Exclude<FileSource, "base">,
  { label: string; text: string }
> = {
  database: { label: "database", text: "text-tui-lime" },
  auth: { label: "auth", text: "text-tui-amber" },
  ai: { label: "ai", text: "text-tui-pink" },
  monorepo: { label: "monorepo", text: "text-tui-lavender" },
  docker: { label: "docker", text: "text-tui-lavender" },
  "rate-limit": { label: "rate-limit", text: "text-tui-pink" },
  ci: { label: "ci", text: "text-tui-lime" },
  agents: { label: "agents", text: "text-tui-amber" },
  vscode: { label: "vscode", text: "text-tui-lavender" },
};

type IconComponent = React.ComponentType<{
  className?: string;
  "aria-hidden"?: boolean;
}>;

// A brand's logo from simple-icons, drawn in the current text color
function brandIcon(icon: SimpleIcon): IconComponent {
  function BrandIcon(props: { className?: string; "aria-hidden"?: boolean }) {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
        <path d={icon.path} />
      </svg>
    );
  }
  return BrandIcon;
}

// Options without a logo of their own get a Lucide icon
const ICONS = {
  express: brandIcon(siExpress),
  nestjs: brandIcon(siNestjs),
  nextjs: brandIcon(siNextdotjs),
  tanstack: brandIcon(siTanstack),
  none: Ban,
  prisma: brandIcon(siPrisma),
  drizzle: brandIcon(siDrizzle),
  mongoose: brandIcon(siMongoose),
  npm: brandIcon(siNpm),
  pnpm: brandIcon(siPnpm),
  bun: brandIcon(siBun),
  monorepo: brandIcon(siTurborepo),
  "ai-vercel": brandIcon(siVercel),
  "ai-tanstack": brandIcon(siTanstack),
  polar: CreditCard,
  stripe: brandIcon(siStripe),
  auth: brandIcon(siBetterauth),
  docker: brandIcon(siDocker),
  "rate-limit": Gauge,
  ci: brandIcon(siGithubactions),
  agents: Bot,
  vscode: Code,
} satisfies Record<string, IconComponent>;

type ExtraId = Exclude<FileSource, "base" | "database" | "ai" | "monorepo">;

const EXTRA_OPTIONS: {
  id: ExtraId;
  field:
    | "useAuth"
    | "useDocker"
    | "useRateLimit"
    | "useCi"
    | "useAgents"
    | "useVscode";
  label: string;
  description: string;
}[] = [
  {
    id: "auth",
    field: "useAuth",
    label: "Auth",
    description: "Better Auth with email, GitHub, and Google sign-in",
  },
  {
    id: "docker",
    field: "useDocker",
    label: "Docker",
    description: "A multi-stage Dockerfile and a Compose file",
  },
  {
    id: "rate-limit",
    field: "useRateLimit",
    label: "Rate limit",
    description: "Per-IP request limits",
  },
  {
    id: "ci",
    field: "useCi",
    label: "CI",
    description: "A GitHub Actions workflow",
  },
  {
    id: "agents",
    field: "useAgents",
    label: "Agents",
    description: "AGENTS.md for coding agents",
  },
  {
    id: "vscode",
    field: "useVscode",
    label: "VS Code",
    description: "Workspace settings and extensions",
  },
];

const GROUPS = [
  { id: "framework", label: "framework" },
  { id: "monorepo", label: "monorepo" },
  { id: "database", label: "database" },
  { id: "ai", label: "ai chat" },
  { id: "payments", label: "payments" },
  { id: "extras", label: "extras" },
  { id: "package-manager", label: "package manager" },
] as const;

const COPY_ID = "builder-copy";

const LABEL_CLASS = "text-[11px] tracking-[0.14em] uppercase";
const FOCUS_CLASS =
  "focus-visible:ring-tui-amber focus-visible:ring-1 focus-visible:outline-none";

function pickRandom<T>(values: readonly T[]): T {
  return values[Math.floor(Math.random() * values.length)];
}

function randomChoices(): StackChoices {
  return {
    framework: pickRandom(FRAMEWORK_OPTIONS).value,
    database: pickRandom(DATABASE_OPTIONS).value,
    packageManager: pickRandom(PACKAGE_MANAGER_OPTIONS).value,
    ai: pickRandom(AI_OPTIONS).value,
    payments: pickRandom(PAYMENTS_OPTIONS).value,
    monorepo: Math.random() < 0.3,
    apiFramework: pickRandom(API_OPTIONS).value,
    owner: pickRandom(OWNER_OPTIONS).value,
    useAuth: Math.random() < 0.5,
    useDocker: Math.random() < 0.5,
    useRateLimit: Math.random() < 0.5,
    useCi: Math.random() < 0.5,
    useAgents: Math.random() < 0.5,
    useVscode: Math.random() < 0.5,
  };
}

// File paths plus the folders that hold them, matching TreeNode.path
function listTreePaths(files: ProjectFile[]): Set<string> {
  const paths = new Set<string>();
  for (const { path } of files) {
    const segments = path.split("/");
    segments.forEach((_, i) => paths.add(segments.slice(0, i + 1).join("/")));
  }
  return paths;
}

// Keeps the address bar in step with the choices, so the page can be shared
function writeUrl(choices: StackChoices, projectName: string) {
  window.history.replaceState(
    null,
    "",
    `?${toSearchParams(choices, projectName)}`
  );
}

function findLabel<T extends string>(
  options: readonly { value: T; label: string }[],
  value: T
): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

// The builder opened from a shared link: reads its choices in the browser, so
// the page itself can be prerendered. Wrap it in <Suspense>
export function SharedStackBuilder({ version }: { version?: React.ReactNode }) {
  const searchParams = useSearchParams();
  const params: SearchParams = {};
  for (const key of new Set(searchParams.keys())) {
    const values = searchParams.getAll(key);
    params[key] = values.length === 1 ? values[0] : values;
  }
  const { choices, projectName } = fromSearchParams(params);
  return (
    <StackBuilder
      initialChoices={choices}
      initialProjectName={projectName}
      version={version}
    />
  );
}

export function StackBuilder({
  initialChoices = DEFAULT_CHOICES,
  initialProjectName = PROJECT_NAME,
  version,
}: {
  initialChoices?: StackChoices;
  initialProjectName?: string;
  version?: React.ReactNode;
}) {
  const [choices, setChoices] = useState<StackChoices>(initialChoices);
  const [nameInput, setNameInput] = useState(initialProjectName);
  // Paths that the last change added, so only they animate in
  const [addedPaths, setAddedPaths] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const [view, setView] = useState<"configure" | "files">("configure");

  const isNameValid = isValidProjectName(nameInput);
  const projectName = isNameValid ? nameInput : PROJECT_NAME;
  const command = buildCommand(choices, projectName);
  const commandText = command.join(" ");
  const copyAnalytics: CommandCopy = {
    source: "builder",
    command: "create",
    ...choices,
  };
  const files = listProjectFiles(choices);
  const tree = buildTree(files);
  const usedSources = new Set(files.map((file) => file.source));

  const apply = (next: StackChoices, action: string, preset?: string) => {
    const normalized = normalizeChoices(next);
    const before = listTreePaths(files);
    setAddedPaths(
      new Set(
        [...listTreePaths(listProjectFiles(normalized))].filter(
          (path) => !before.has(path)
        )
      )
    );
    setChoices(normalized);
    writeUrl(normalized, projectName);
    analytics?.capture("builder_change", {
      action,
      ...normalized,
      preset,
    });
  };
  const update = (patch: Partial<StackChoices>) =>
    apply({ ...choices, ...patch }, Object.keys(patch)[0]);
  // A monorepo's framework is its web app, so a backend framework becomes the
  // api and Next.js the web app
  const pickMonorepo = (apiFramework: StackChoices["apiFramework"]) =>
    update({
      monorepo: true,
      apiFramework,
      framework: isBackend(choices.framework) ? "nextjs" : choices.framework,
    });

  const rename = (value: string) => {
    const name = value.toLowerCase().replace(/\s+/g, "-");
    setNameInput(name);
    writeUrl(choices, isValidProjectName(name) ? name : PROJECT_NAME);
  };

  const reset = () => {
    setChoices(DEFAULT_CHOICES);
    setNameInput(PROJECT_NAME);
    setAddedPaths(new Set());
    window.history.replaceState(null, "", window.location.pathname);
    analytics?.capture("builder_reset");
  };

  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?${toSearchParams(choices, projectName)}`;
    try {
      await navigator.clipboard.writeText(url);
      setIsLinkCopied(true);
      setTimeout(() => setIsLinkCopied(false), 2000);
      analytics?.capture("builder_share", { ...choices });
    } catch {
      // Clipboard access can be blocked; the address bar has the same link
    }
  };

  // What the sidebar lists; a pick with onRemove can be dropped from there
  const picks: {
    key: keyof typeof ICONS;
    label: string;
    onRemove?: () => void;
  }[] = [
    {
      key: choices.framework,
      label: findLabel(FRAMEWORK_OPTIONS, choices.framework),
    },
  ];
  if (choices.monorepo)
    picks.push({
      key: "monorepo",
      label:
        choices.apiFramework === "none"
          ? "Monorepo"
          : `Monorepo, ${findLabel(API_OPTIONS, choices.apiFramework)}`,
      onRemove: () => update({ monorepo: false }),
    });
  if (choices.database !== "none")
    picks.push({
      key: choices.database,
      label: findLabel(DATABASE_OPTIONS, choices.database),
      onRemove: () => update({ database: "none" }),
    });
  if (choices.ai !== "none")
    picks.push({
      key: `ai-${choices.ai}`,
      label: findLabel(AI_OPTIONS, choices.ai),
      onRemove: () => update({ ai: "none" }),
    });
  if (choices.payments !== "none")
    picks.push({
      key: choices.payments,
      label: findLabel(PAYMENTS_OPTIONS, choices.payments),
      onRemove: () => update({ payments: "none" }),
    });
  for (const extra of EXTRA_OPTIONS) {
    if (choices[extra.field])
      picks.push({
        key: extra.id,
        label: extra.label,
        onRemove: () => update({ [extra.field]: false }),
      });
  }
  picks.push({ key: choices.packageManager, label: choices.packageManager });

  const disabledReasons: Partial<Record<ExtraId, string>> = {};
  if (!canUseAuth(choices)) disabledReasons.auth = "Requires a database";
  if (!canUseRateLimit(choices))
    disabledReasons["rate-limit"] = "Requires Express or NestJS";

  const switchView = (next: typeof view) => {
    if (next === "files" && view !== next) analytics?.capture("builder_files");
    setView(next);
  };

  // The keys the status line lists: c copies, f flips the view, r rolls
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isTyping(event.target)) return;
    if (event.key === "c") document.getElementById(COPY_ID)?.click();
    else if (event.key === "f")
      switchView(view === "files" ? "configure" : "files");
    else if (event.key === "r") apply(randomChoices(), "random");
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  return (
    <>
      {/* The builder as one TUI app: a titled box, your stack on the left,
          the options on the right, a status line below */}
      <div className="border-border shadow-hard relative flex flex-col border-2 xl:h-full">
        <p className="bg-background text-tui-amber absolute -top-2.5 left-5 z-40 px-2 text-xs leading-4 font-medium">
          <span aria-hidden>╴</span>better-ts-stack builder{" "}
          {version && <span className="text-tui-lavender">{version}</span>}
          <span aria-hidden>╶</span>
        </p>
        <p
          aria-hidden
          className="bg-background text-muted-foreground absolute -top-2.5 right-6 z-40 hidden max-w-[40%] truncate px-2 text-xs leading-4 sm:block"
        >
          ╴~/code/{projectName}╶
        </p>

        <div className="grid min-h-0 flex-1 xl:grid-cols-[22rem_minmax(0,1fr)] xl:*:min-h-0">
          <aside
            aria-label="Your stack"
            className="border-border flex min-w-0 flex-col border-b-2 xl:overflow-y-auto xl:border-r-2 xl:border-b-0"
          >
            <h1 className="sr-only">Stack builder</h1>

            <div className="border-border border-b px-5 py-5">
              <label>
                <span
                  className={cn(
                    "text-muted-foreground mb-2 block",
                    LABEL_CLASS
                  )}
                >
                  project name
                </span>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(event) => rename(event.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  autoCapitalize="none"
                  aria-invalid={!isNameValid}
                  aria-describedby={isNameValid ? undefined : "name-error"}
                  placeholder={PROJECT_NAME}
                  className="border-border bg-card text-foreground placeholder:text-muted-foreground/50 focus:border-tui-amber aria-invalid:border-destructive h-9 w-full border px-3 text-[13px] outline-none"
                />
              </label>
              {!isNameValid && (
                <p
                  id="name-error"
                  className="text-destructive mt-1.5 text-[11px]"
                >
                  Use 1–214 lowercase letters, numbers, or hyphens. Avoid
                  leading or trailing hyphens and Windows device names. Using{" "}
                  {PROJECT_NAME}.
                </p>
              )}
            </div>

            <div className="border-border border-b px-5 py-5">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className={cn("text-muted-foreground", LABEL_CLASS)}>
                  cli command
                </span>
                <CopyButton
                  id={COPY_ID}
                  text={commandText}
                  analytics={copyAnalytics}
                />
              </div>
              <p className="border-border bg-card border px-3 py-2.5 text-xs leading-5.5 wrap-break-word">
                <span className="text-tui-lime mr-2 select-none" aria-hidden>
                  $
                </span>
                {command.map((part, i) => (
                  <span key={part}>
                    <CommandPart part={part} isFirst={i === 0} />
                    {i < command.length - 1 && " "}
                  </span>
                ))}
              </p>
            </div>

            <div className="border-border border-b px-5 py-5 xl:border-b-0">
              <div
                className={cn(
                  "text-muted-foreground mb-3 flex items-center justify-between gap-3",
                  LABEL_CLASS
                )}
              >
                <span>selected stack</span>
                <span className="tabular-nums" aria-live="polite">
                  {picks.length} picks
                </span>
              </div>
              <ul className="flex flex-wrap gap-1.5">
                {picks.map((pick) => {
                  const Icon = ICONS[pick.key];
                  return (
                    <li
                      key={pick.key}
                      className="border-border bg-card text-foreground flex items-center gap-1.5 border px-2 py-1 text-xs"
                    >
                      <Icon className="text-tui-amber size-3.5" aria-hidden />
                      {pick.label}
                      {pick.onRemove && (
                        <button
                          type="button"
                          onClick={pick.onRemove}
                          aria-label={`Remove ${pick.label}`}
                          className={cn(
                            "text-muted-foreground hover:text-foreground -mr-1 p-0.5 transition-colors",
                            FOCUS_CLASS
                          )}
                        >
                          <X className="size-3" aria-hidden />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="xl:border-border px-5 py-5 xl:mt-auto xl:border-t">
              <span
                className={cn("text-muted-foreground mb-3 block", LABEL_CLASS)}
              >
                presets
              </span>
              <div className="mb-5 grid grid-cols-2 gap-1.5">
                {STACK_PRESETS.map((preset) => {
                  const isActive = matchesPreset(choices, preset);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.description}
                      aria-pressed={isActive}
                      onClick={() =>
                        apply(
                          {
                            ...preset.choices,
                            packageManager: choices.packageManager,
                          },
                          "preset",
                          preset.id
                        )
                      }
                      className={cn(
                        "truncate border px-2 py-1.5 text-left text-xs transition-colors",
                        FOCUS_CLASS,
                        isActive
                          ? "border-tui-amber text-tui-amber"
                          : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <span
                className={cn("text-muted-foreground mb-3 block", LABEL_CLASS)}
              >
                actions
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <ActionButton
                  icon={Shuffle}
                  onClick={() => apply(randomChoices(), "random")}
                >
                  random
                </ActionButton>
                <ActionButton icon={RotateCcw} onClick={reset}>
                  reset
                </ActionButton>
                <ActionButton icon={Share2} onClick={copyLink}>
                  {isLinkCopied ? "copied" : "share"}
                </ActionButton>
              </div>
              <span className="sr-only" aria-live="polite">
                {isLinkCopied ? "Link copied" : ""}
              </span>
            </div>
          </aside>

          <section
            aria-label="Options"
            className="flex min-w-0 flex-col xl:overflow-hidden"
          >
            <div className="border-border bg-background sticky top-12 z-30 shrink-0 border-b px-5 py-3 sm:px-6 xl:static">
              <div
                role="tablist"
                aria-label="Builder view"
                className={cn("flex gap-5", LABEL_CLASS)}
              >
                {(["configure", "files"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    id={`tab-${tab}`}
                    aria-selected={view === tab}
                    aria-controls="builder-panel"
                    onClick={() => switchView(tab)}
                    className={cn(
                      "tracking-[0.14em] uppercase transition-colors",
                      FOCUS_CLASS,
                      view === tab
                        ? "text-tui-amber"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "text-tui-lime",
                        view === tab ? "opacity-100" : "opacity-0"
                      )}
                    >
                      ›{" "}
                    </span>
                    {tab}
                    {tab === "files" && (
                      <span className="tabular-nums"> ({files.length})</span>
                    )}
                  </button>
                ))}
              </div>
              {view === "configure" && (
                <nav
                  aria-label="Option groups"
                  className="mt-3 flex gap-1.5 overflow-x-auto"
                >
                  {GROUPS.map((group) => (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() =>
                        document
                          .getElementById(group.id)
                          ?.scrollIntoView({ block: "start" })
                      }
                      className={cn(
                        "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground shrink-0 border px-2 py-1 text-[10px] tracking-[0.12em] uppercase transition-colors",
                        FOCUS_CLASS
                      )}
                    >
                      <span className="text-tui-amber" aria-hidden>
                        ▪{" "}
                      </span>
                      {group.label}
                    </button>
                  ))}
                </nav>
              )}
            </div>

            <div
              id="builder-panel"
              role="tabpanel"
              aria-labelledby={`tab-${view}`}
              className="min-h-0 flex-1 scrollbar-thin px-5 pb-8 sm:px-6 xl:overflow-y-auto"
            >
              {view === "configure" ? (
                <>
                  <OptionGroup id="framework" label="framework">
                    {FRAMEWORK_OPTIONS.map((option) => (
                      <OptionCard
                        key={option.value}
                        type="radio"
                        name="framework"
                        icon={ICONS[option.value]}
                        label={option.label}
                        description={option.description}
                        badge={option.kind}
                        isChecked={choices.framework === option.value}
                        onChange={() => update({ framework: option.value })}
                      />
                    ))}
                  </OptionGroup>

                  <OptionGroup id="monorepo" label="create a monorepo?">
                    <OptionCard
                      type="radio"
                      name="monorepo"
                      icon={ICONS.none}
                      label="One project"
                      description="A single app"
                      isChecked={!choices.monorepo}
                      onChange={() => update({ monorepo: false })}
                    />
                    {API_OPTIONS.map((option) => (
                      <OptionCard
                        key={option.value}
                        type="radio"
                        name="monorepo"
                        icon={
                          option.value === "none"
                            ? ICONS.monorepo
                            : ICONS[option.value]
                        }
                        label={
                          option.value === "none"
                            ? "Monorepo, no api"
                            : `Monorepo, ${option.label}`
                        }
                        description={
                          option.value === "none"
                            ? "A Turborepo with only apps/web"
                            : `A Turborepo with apps/web and ${option.description}`
                        }
                        isChecked={
                          choices.monorepo &&
                          choices.apiFramework === option.value
                        }
                        onChange={() => pickMonorepo(option.value)}
                      />
                    ))}
                  </OptionGroup>

                  {choices.monorepo && choices.apiFramework !== "none" && (
                    <OptionGroup
                      id="owner"
                      label="which app owns users and data?"
                    >
                      {OWNER_OPTIONS.map((option) => (
                        <OptionCard
                          key={option.value}
                          type="radio"
                          name="owner"
                          icon={
                            option.value === "web"
                              ? ICONS[choices.framework]
                              : ICONS[
                                  choices.apiFramework as "express" | "nestjs"
                                ]
                          }
                          label={option.label}
                          description={option.description}
                          disabledReason={
                            option.value === "web" && mustApiOwn(choices)
                              ? "Auth in the web app needs a database"
                              : undefined
                          }
                          isChecked={choices.owner === option.value}
                          onChange={() => update({ owner: option.value })}
                        />
                      ))}
                    </OptionGroup>
                  )}

                  <OptionGroup id="database" label="database">
                    {DATABASE_OPTIONS.map((option) => (
                      <OptionCard
                        key={option.value}
                        type="radio"
                        name="database"
                        icon={ICONS[option.value]}
                        label={option.label}
                        description={option.description}
                        isChecked={choices.database === option.value}
                        onChange={() => update({ database: option.value })}
                      />
                    ))}
                  </OptionGroup>

                  <OptionGroup id="ai" label="ai chat">
                    {AI_OPTIONS.map((option) => (
                      <OptionCard
                        key={option.value}
                        type="radio"
                        name="ai"
                        icon={
                          option.value === "none"
                            ? ICONS.none
                            : ICONS[`ai-${option.value}`]
                        }
                        label={option.label}
                        description={option.description}
                        isChecked={choices.ai === option.value}
                        onChange={() => update({ ai: option.value })}
                      />
                    ))}
                  </OptionGroup>

                  <OptionGroup id="payments" label="payments (subscriptions)">
                    {PAYMENTS_OPTIONS.map((option) => (
                      <OptionCard
                        key={option.value}
                        type="radio"
                        name="payments"
                        icon={ICONS[option.value]}
                        label={option.label}
                        description={option.description}
                        disabledReason={
                          option.value !== "none" && !canUsePayments(choices)
                            ? "Requires auth and a database"
                            : undefined
                        }
                        isChecked={choices.payments === option.value}
                        onChange={() => update({ payments: option.value })}
                      />
                    ))}
                  </OptionGroup>

                  <OptionGroup id="extras" label="extras (pick any)">
                    {EXTRA_OPTIONS.map((extra) => (
                      <OptionCard
                        key={extra.id}
                        type="checkbox"
                        name={extra.id}
                        icon={ICONS[extra.id]}
                        label={extra.label}
                        description={extra.description}
                        badge={extra.id === "agents" ? "default" : undefined}
                        disabledReason={disabledReasons[extra.id]}
                        isChecked={choices[extra.field]}
                        onChange={(isChecked) =>
                          update({ [extra.field]: isChecked })
                        }
                      />
                    ))}
                  </OptionGroup>

                  <OptionGroup id="package-manager" label="package manager">
                    {PACKAGE_MANAGER_OPTIONS.map((option) => (
                      <OptionCard
                        key={option.value}
                        type="radio"
                        name="packageManager"
                        icon={ICONS[option.value]}
                        label={option.label}
                        description={option.description}
                        isChecked={choices.packageManager === option.value}
                        onChange={() =>
                          update({ packageManager: option.value })
                        }
                      />
                    ))}
                  </OptionGroup>
                </>
              ) : (
                <div className="pt-6">
                  <div
                    className={cn(
                      "mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5",
                      LABEL_CLASS
                    )}
                  >
                    <span className="text-muted-foreground">
                      {projectName}/
                    </span>
                    <ul className="flex flex-wrap gap-x-3 gap-y-1">
                      {Object.entries(SOURCE_STYLES)
                        .filter(([key]) => usedSources.has(key as FileSource))
                        .map(([key, style]) => (
                          <li key={key} className={style.text}>
                            + {style.label}
                          </li>
                        ))}
                    </ul>
                  </div>
                  <ul
                    aria-label={`Files in ${projectName}`}
                    className="border-border bg-card border px-3 py-3 text-[13px] leading-6"
                  >
                    {tree.map((node) => (
                      <TreeItem
                        key={node.path}
                        node={node}
                        depth={0}
                        addedPaths={addedPaths}
                      />
                    ))}
                  </ul>
                  <p className="text-muted-foreground mt-4 text-[11px]">
                    same list as{" "}
                    <span className="text-foreground">--dry-run</span>, read
                    from the CLI templates
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* The keys this page really answers to */}
        <p className="border-border text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 border-t-2 px-5 py-2 text-[11px]">
          <span>
            <span className="text-foreground">c</span> copy command
          </span>
          <span>
            <span className="text-foreground">f</span> files / configure
          </span>
          <span>
            <span className="text-foreground">r</span> random stack
          </span>
          <span className="ml-auto tabular-nums">
            {picks.length} picks · {files.length} files ·{" "}
            <span className="text-tui-lime" aria-hidden>
              ●{" "}
            </span>
            ready
          </span>
        </p>
      </div>

      {/* Below xl the command scrolls away with the sidebar, so it stays in reach */}
      <div className="border-border bg-background fixed inset-x-0 bottom-0 z-40 flex h-12 items-center gap-3 border-t pr-2 pl-4 xl:hidden">
        <code className="min-w-0 flex-1 truncate text-xs">
          <span className="text-tui-lime select-none" aria-hidden>
            ${" "}
          </span>
          {commandText}
        </code>
        <CopyButton
          text={commandText}
          analytics={copyAnalytics}
          className="border-tui-amber text-tui-amber hover:bg-tui-amber/10 hover:text-tui-amber"
        />
      </div>
    </>
  );
}

function ActionButton({
  icon: Icon,
  onClick,
  children,
}: {
  icon: IconComponent;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground flex h-8 items-center justify-center gap-1.5 border text-[10px] tracking-[0.12em] uppercase transition-colors",
        FOCUS_CLASS
      )}
    >
      <Icon className="size-3" aria-hidden />
      {children}
    </button>
  );
}

function OptionGroup({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      id={id}
      role="group"
      aria-labelledby={`${id}-label`}
      className="scroll-mt-32 pt-6 xl:scroll-mt-0"
    >
      <div
        className={cn(
          "text-muted-foreground mb-3 flex items-center gap-3",
          LABEL_CLASS
        )}
      >
        <span id={`${id}-label`}>
          <span className="text-tui-lime" aria-hidden>
            ${" "}
          </span>
          {label}
        </span>
        <span className="bg-border h-px flex-1" aria-hidden />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function OptionCard({
  type,
  name,
  icon: Icon,
  label,
  description,
  badge,
  disabledReason,
  isChecked,
  onChange,
}: {
  type: "radio" | "checkbox";
  name: string;
  icon: IconComponent;
  label: string;
  description: string;
  badge?: string;
  disabledReason?: string;
  isChecked: boolean;
  onChange: (isChecked: boolean) => void;
}) {
  const isDisabled = disabledReason !== undefined;

  return (
    <label
      className={cn(
        "bg-card relative flex min-h-22 min-w-0 cursor-pointer flex-col gap-1.5 border px-4 py-3.5 transition-colors",
        "has-focus-visible:ring-tui-amber has-focus-visible:ring-1",
        isChecked
          ? "border-tui-amber"
          : "border-border hover:border-foreground/30",
        isDisabled && "cursor-not-allowed opacity-60 hover:border-(--border)"
      )}
    >
      <input
        type={type}
        name={type === "radio" ? `builder-${name}` : undefined}
        checked={isChecked}
        disabled={isDisabled}
        onChange={(event) => onChange(event.target.checked)}
        className="sr-only"
      />
      <span className="flex items-center gap-2">
        <Icon
          className={cn(
            "size-4 shrink-0",
            isChecked ? "text-tui-amber" : "text-muted-foreground"
          )}
          aria-hidden
        />
        <span
          className={cn(
            "min-w-0 text-sm font-medium",
            isChecked ? "text-tui-amber" : "text-foreground"
          )}
        >
          {label}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {badge && (
            <span className="text-muted-foreground/70 text-[10px] tracking-[0.12em] uppercase">
              {badge}
            </span>
          )}
          {/* The CLI's marks: › on the picked option, ■ on a ticked box */}
          {type === "checkbox" ? (
            <span
              aria-hidden
              className={isChecked ? "text-tui-lime" : "text-muted-foreground"}
            >
              {isChecked ? "■" : "□"}
            </span>
          ) : (
            isChecked && (
              <span aria-hidden className="text-tui-lime">
                ›
              </span>
            )
          )}
        </span>
      </span>
      <span className="text-muted-foreground text-xs leading-snug">
        {description}
      </span>
      {disabledReason && (
        <span className="text-tui-pink mt-auto text-[11px]">
          {disabledReason}
        </span>
      )}
    </label>
  );
}

function CommandPart({ part, isFirst }: { part: string; isFirst: boolean }) {
  if (isFirst) return <span className="text-foreground">{part}</span>;
  const [flag, value] = part.split(" ");
  return (
    <span className="whitespace-nowrap">
      <span className="text-tui-amber">{flag}</span>
      {value && <span className="text-foreground"> {value}</span>}
    </span>
  );
}

function TreeItem({
  node,
  depth,
  addedPaths,
}: {
  node: TreeNode;
  depth: number;
  addedPaths: ReadonlySet<string>;
}) {
  const isFolder = node.children.length > 0;
  const style = node.source === "base" ? null : SOURCE_STYLES[node.source];

  return (
    <li>
      <div
        className={cn(
          "flex items-center gap-2 px-1",
          addedPaths.has(node.path) && "animate-file-in"
        )}
        style={{ paddingLeft: `${depth * 16 + 4}px` }}
      >
        <span
          className={cn(
            "truncate",
            isFolder
              ? "text-muted-foreground"
              : (style?.text ?? "text-foreground/85")
          )}
        >
          {isFolder ? `${node.name}/` : node.name}
        </span>
        {!isFolder && style && (
          <span className={cn("ml-auto shrink-0 text-[11px]", style.text)}>
            +{style.label}
          </span>
        )}
      </div>
      {isFolder && (
        <ul>
          {node.children.map((child) => (
            <TreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              addedPaths={addedPaths}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
