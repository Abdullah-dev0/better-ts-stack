"use client";

import { PACKAGE_MANAGER_OPTIONS } from "@/lib/stack";
import { cn } from "@/lib/utils";

import { HighlightedArgs } from "./command-line";
import { CopyButton } from "./copy-button";
import { HERO_COPY_ID, usePackageManager } from "./package-manager";

const ARGS = "better-ts-stack@latest";

// The hero's install box: package manager tabs over the command, as a radio
// group so arrow keys move between them; keys 1-3 and c work anywhere
export function HeroCommand({ className }: { className?: string }) {
  const { packageManager, runner, setPackageManager } = usePackageManager();
  const command = `${runner} ${ARGS}`;

  return (
    <div
      className={cn(
        "border-border bg-card shadow-hard border text-left",
        className
      )}
    >
      <div className="border-border flex items-stretch border-b">
        <fieldset className="flex">
          <legend className="sr-only">Package manager</legend>
          {PACKAGE_MANAGER_OPTIONS.map((option, i) => {
            const isSelected = option.value === packageManager;
            return (
              <label
                key={option.value}
                className={cn(
                  "has-focus-visible:ring-tui-amber border-border relative flex h-10 cursor-pointer items-center gap-2 border-r px-4 text-[13px] transition-colors has-focus-visible:ring-1 has-focus-visible:ring-inset",
                  isSelected
                    ? "bg-background text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <input
                  type="radio"
                  name="package-manager"
                  checked={isSelected}
                  onChange={() => setPackageManager(option.value)}
                  className="sr-only"
                />
                {isSelected && (
                  <span
                    aria-hidden
                    className="bg-tui-amber absolute inset-x-0 top-0 h-0.5"
                  />
                )}
                {option.label}
                <kbd
                  aria-hidden
                  className="border-border text-muted-foreground hidden border px-1 text-[10px] leading-4 sm:inline"
                >
                  {i + 1}
                </kbd>
              </label>
            );
          })}
        </fieldset>
        <div className="ml-auto flex items-center px-2">
          <CopyButton
            id={HERO_COPY_ID}
            text={command}
            analytics={{ source: "hero", command: "create", packageManager }}
          />
        </div>
      </div>
      <code className="block [scrollbar-width:none] overflow-x-auto px-5 py-5 text-sm whitespace-nowrap sm:text-base">
        <span className="text-tui-lime select-none" aria-hidden>
          ${" "}
        </span>
        <span className="text-muted-foreground">{runner}</span>
        <HighlightedArgs args={ARGS} />
      </code>
    </div>
  );
}
