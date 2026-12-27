import Link from "next/link";

import {
  buildArgs,
  DEFAULT_CHOICES,
  FRAMEWORK_OPTIONS,
  listProjectFiles,
  STACK_PRESETS,
  type StackChoices,
  toSearchParams,
} from "@/lib/stack";

import { CommandLine } from "./command-line";

function listParts(choices: StackChoices): string[] {
  const parts: string[] = [
    FRAMEWORK_OPTIONS.find((o) => o.value === choices.framework)?.label ??
      choices.framework,
  ];
  if (choices.database !== "none") parts.push(choices.database);
  if (choices.useAuth) parts.push("auth");
  if (choices.useRateLimit) parts.push("rate-limit");
  if (choices.useDocker) parts.push("docker");
  if (choices.useCi) parts.push("ci");
  if (choices.useVscode) parts.push("vscode");
  return parts;
}

// Ready-made stacks: a command to copy, or a starting point for the builder
export function Recipes() {
  return (
    <ul className="grid gap-6 md:grid-cols-2">
      {STACK_PRESETS.map((preset, i) => {
        // The builder keeps its own package manager; the file list does not
        // depend on it
        const choices: StackChoices = {
          ...preset.choices,
          packageManager: DEFAULT_CHOICES.packageManager,
        };
        const fileCount = listProjectFiles(choices).length;

        return (
          <li
            key={preset.id}
            className="border-border bg-card shadow-hard hover:border-muted-foreground flex min-w-0 flex-col border transition-colors"
          >
            <p className="border-border text-muted-foreground flex items-center justify-between gap-3 border-b px-5 py-2 text-[11px] tracking-[0.14em] uppercase">
              <span>
                <span className="text-tui-amber">[{i + 1}]</span> recipe
              </span>
              <span className="tabular-nums">
                <span className="text-tui-lavender">{fileCount}</span> files
              </span>
            </p>
            <div className="flex flex-1 flex-col px-5 pt-5 pb-5">
              <h3 className="text-foreground mb-2 text-lg font-medium tracking-normal">
                {preset.label}
              </h3>
              <p className="text-muted-foreground mb-4 text-[13px] leading-relaxed">
                {preset.description}
              </p>
              <ul
                aria-label="Included modules"
                className="mb-5 flex flex-wrap gap-1.5 text-[11px]"
              >
                {listParts(choices).map((part, partIndex) => (
                  <li
                    key={part}
                    className={
                      partIndex === 0
                        ? "border-tui-amber/60 text-tui-amber border px-1.5 py-0.5"
                        : "border-border text-muted-foreground border px-1.5 py-0.5"
                    }
                  >
                    {part}
                  </li>
                ))}
              </ul>
              <CommandLine
                args={buildArgs(preset.choices).join(" ")}
                analytics={{
                  source: "recipe",
                  command: "create",
                  preset: preset.id,
                }}
                isWrapped
                className="mt-auto"
              />
              <p className="mt-4 text-right text-xs">
                <Link
                  href={`/builder?${toSearchParams(choices)}`}
                  className="text-tui-lavender focus-visible:ring-tui-amber underline-offset-4 hover:underline focus-visible:ring-1 focus-visible:outline-none"
                >
                  customize -&gt;
                </Link>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
