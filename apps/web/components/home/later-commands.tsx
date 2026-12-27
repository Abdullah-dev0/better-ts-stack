import Link from "next/link";

import { LATER_COMMANDS } from "@/lib/constants";

import { CommandLine } from "./command-line";

// What the CLI does with a project that already exists
export function LaterCommands() {
  return (
    <section
      id="commands"
      aria-labelledby="commands-title"
      className="mt-16 scroll-mt-24"
    >
      <h2
        id="commands-title"
        className="text-tui-amber text-base font-medium tracking-normal"
      >
        <span aria-hidden>› </span>Already have a project?
      </h2>
      <p className="text-muted-foreground mt-2 mb-6 text-sm leading-relaxed">
        <code className="text-tui-lavender">doctor</code> and{" "}
        <code className="text-tui-lavender">add</code> work with apps you built
        by hand or with another CLI.
      </p>
      <ul className="grid gap-6 lg:grid-cols-3">
        {LATER_COMMANDS.map((entry) => (
          <li
            key={entry.args}
            className="border-border bg-card shadow-hard @container flex min-w-0 flex-col border p-5"
          >
            <h3 className="text-foreground mb-2 text-base font-medium tracking-normal">
              <span className="text-tui-lime" aria-hidden>
                ${" "}
              </span>
              {entry.title}
            </h3>
            <p className="text-muted-foreground mb-4 text-[13px] leading-relaxed">
              {entry.description}
            </p>
            <CommandLine
              args={entry.args}
              analytics={{ source: "commands", command: entry.title }}
              className="mt-auto @max-2xs:flex-col"
              isWrapped
            />
            <p className="mt-3 text-right text-xs">
              <Link
                href={entry.href}
                className="text-tui-lavender focus-visible:ring-tui-amber underline-offset-4 hover:underline focus-visible:ring-1 focus-visible:outline-none"
              >
                {entry.title} docs -&gt;
              </Link>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
