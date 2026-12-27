"use client";

import { cn } from "@/lib/utils";

import { type CommandCopy, CopyButton } from "./copy-button";
import { usePackageManager } from "./package-manager";

// Colors a command like a shell would: the package plain, flags amber, and
// the values around them (project name, subcommand, flag values) lavender
export function HighlightedArgs({ args }: { args: string }) {
  // A flag and its value stay on one line when the command wraps
  const groups: string[][] = [];
  for (const token of args.split(" ")) {
    const last = groups.at(-1);
    const isValue =
      last?.length === 1 && last[0].startsWith("--") && !token.startsWith("--");
    if (isValue) last.push(token);
    else groups.push([token]);
  }

  return groups.map((group, i) => (
    <span key={i}>
      {" "}
      <span className="whitespace-nowrap">
        {group.map((token, j) => (
          <span
            key={j}
            className={
              i === 0
                ? "text-foreground"
                : token.startsWith("--")
                  ? "text-tui-amber"
                  : "text-tui-lavender"
            }
          >
            {j > 0 && " "}
            {token}
          </span>
        ))}
      </span>
    </span>
  ));
}

// A copyable command, run with the package manager picked on the page.
// args is everything after the runner, such as "better-ts-stack@latest add"
export function CommandLine({
  args,
  analytics,
  copyId,
  size = "sm",
  isWrapped = false,
  className,
}: {
  args: string;
  analytics: Omit<CommandCopy, "packageManager">;
  copyId?: string;
  size?: "sm" | "lg";
  // Long commands wrap onto more lines instead of scrolling sideways
  isWrapped?: boolean;
  className?: string;
}) {
  const { runner, packageManager } = usePackageManager();
  const command = `${runner} ${args}`;

  return (
    <div
      className={cn(
        "border-border bg-card flex min-w-0 gap-3 border",
        isWrapped ? "items-start" : "items-center",
        size === "lg" ? "shadow-hard py-2.5 pr-2.5 pl-4" : "py-2 pr-2 pl-3",
        className
      )}
    >
      <code
        className={cn(
          "min-w-0 flex-1 leading-relaxed",
          isWrapped
            ? "py-0.5"
            : "[scrollbar-width:none] overflow-x-auto whitespace-nowrap",
          size === "lg" ? "text-[13px] sm:text-sm" : "text-xs"
        )}
      >
        <span className="text-tui-lime select-none" aria-hidden>
          ${" "}
        </span>
        <span className="text-muted-foreground">{runner}</span>
        <HighlightedArgs args={args} />
      </code>
      <CopyButton
        id={copyId}
        text={command}
        analytics={{ ...analytics, packageManager }}
      />
    </div>
  );
}
