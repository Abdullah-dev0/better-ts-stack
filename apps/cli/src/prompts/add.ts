import {
  addCommand,
  hasModule,
  needsDatabase,
  whyNotAddable,
} from "../add/choices";
import {
  AddModule,
  addModuleOptions,
  AddRequest,
  aiOptions,
  AiSdk,
  buildError,
  Database,
  Payments,
  paymentsOptions,
  StackChoices,
} from "../types";
import { confirm, info, multiselect, select } from "../ui";
import { ask, askDatabase } from "./stack";

// Fills in what the add command was not told: the modules, the AI SDK, the
// payments provider, and the database
export async function collectAddRequest(
  current: StackChoices,
  preset: AddRequest,
  isNonInteractive: boolean,
  otherDatabase?: string
): Promise<AddRequest> {
  let { modules } = preset;

  if (modules.length === 0) {
    const options = addModuleOptions.filter(
      (option) =>
        !hasModule(current, option.value) &&
        !whyNotAddable(current, option.value, otherDatabase)
    );
    if (options.length === 0) {
      throw buildError(
        "The project already has every module that can be added to it",
        "NOTHING_TO_ADD"
      );
    }
    if (isNonInteractive) {
      throw buildError(
        `Name the modules to add with --yes, for example: better-ts-stack add ${options[0].value} --yes`,
        "INVALID_ARGUMENT"
      );
    }
    modules = await ask(undefined, () =>
      multiselect<AddModule>({
        message: "Modules to add (space to select)",
        options,
      })
    );
  }

  const needsAi = modules.includes("ai") && current.ai === "none";
  // Payments that cannot be added fail later with the reason, not this
  // question
  const needsPayments =
    modules.includes("payments") &&
    current.payments === "none" &&
    !whyNotAddable(current, "payments", otherDatabase);
  if (isNonInteractive && needsAi && !preset.ai) {
    throw buildError(
      "Choose the AI SDK with --ai vercel or --ai tanstack",
      "INVALID_ARGUMENT"
    );
  }
  if (isNonInteractive && needsPayments && !preset.payments) {
    throw buildError(
      "Choose the provider with --payments polar or --payments stripe",
      "INVALID_ARGUMENT"
    );
  }

  // The database: asked for, or needed by auth or payments
  const isDatabaseWanted =
    current.database === "none" &&
    !otherDatabase &&
    !preset.database &&
    (modules.includes("database") ||
      modules
        .filter((module) => !hasModule(current, module))
        .some((module) => needsDatabase(current, module)));
  let database = preset.database;
  if (isDatabaseWanted) {
    const reason = modules.includes("database")
      ? undefined
      : modules.map((module) => needsDatabase(current, module)).find(Boolean);
    if (isNonInteractive) {
      throw buildError(
        `${reason ?? "No database chosen"}. Choose one with --database: ${addCommand({ ...preset, modules }, "prisma")} (or drizzle, mongoose)`,
        "INVALID_ARGUMENT"
      );
    }
    if (reason) info(`${reason}: pick one to add with it`);
    database = (await ask(undefined, () => askDatabase(false))) as Exclude<
      Database,
      "none"
    >;
  }

  const ai = needsAi
    ? ((await ask(preset.ai, () =>
        select<AiSdk>({
          message: "AI chat",
          options: aiOptions.filter((option) => option.value !== "none"),
          initialValue: "vercel",
        })
      )) as Exclude<AiSdk, "none">)
    : preset.ai;
  const payments = needsPayments
    ? ((await ask(preset.payments, () =>
        select<Payments>({
          message: "Payments (subscriptions)",
          options: paymentsOptions.filter((option) => option.value !== "none"),
          initialValue: "polar",
        })
      )) as Exclude<Payments, "none">)
    : preset.payments;

  return { modules, ai, payments, database };
}

// Asks whether to install the new dependencies; yes by default when the
// project was installed before
export async function askInstall(
  preset: boolean | undefined,
  isNonInteractive: boolean,
  wasInstalled: boolean
): Promise<boolean> {
  if (isNonInteractive || !process.stdin.isTTY) return preset ?? wasInstalled;
  return ask(preset, () =>
    confirm({
      message: "Install the new dependencies now?",
      initialValue: wasInstalled,
    })
  );
}

// Asks, file by file, which existing files to replace with ours
export async function askReplace(files: string[]): Promise<string[]> {
  const replace: string[] = [];
  for (const [index, file] of files.entries()) {
    const answer = await ask(undefined, () =>
      select<"replace" | "keep" | "replace-all" | "keep-all">({
        message: `${file} is already there`,
        options: [
          { value: "replace", label: "Replace it with ours" },
          { value: "keep", label: "Keep yours" },
          ...(files.length - index > 1
            ? [
                {
                  value: "replace-all" as const,
                  label: "Replace this and the rest",
                },
                { value: "keep-all" as const, label: "Keep this and the rest" },
              ]
            : []),
        ],
        initialValue: "keep",
      })
    );
    if (answer === "replace") replace.push(file);
    if (answer === "replace-all") return [...replace, ...files.slice(index)];
    if (answer === "keep-all") return replace;
  }
  return replace;
}

// Asks whether to add a module next to one the project already has
export async function confirmNextToExisting(): Promise<boolean> {
  return ask(undefined, () =>
    confirm({ message: "Add ours next to it?", initialValue: false })
  );
}

// Asks before writing; declining ends the session
export async function confirmAdd(): Promise<boolean> {
  return ask(undefined, () =>
    confirm({ message: "Make these changes?", initialValue: true })
  );
}
