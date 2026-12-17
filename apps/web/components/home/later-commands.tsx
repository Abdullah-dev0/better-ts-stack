import Link from "next/link";

import { LATER_COMMANDS } from "@/lib/constants";

import { CommandLine } from "./command-line";

// What the CLI does with a project that already exists
export function LaterCommands() {
  return (
    <ul className="grid gap-6 md:grid-cols-2">
      {LATER_COMMANDS.map((entry) => (
        <li
          key={entry.args}
          className="border-border bg-card shadow-hard flex min-w-0 flex-col border px-5 py-5"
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
          <CommandLine args={entry.args} className="mt-auto" />
          <p className="mt-3 text-right text-xs">
            <Link
              href={entry.href}
              className="text-tui-lavender focus-visible:ring-tui-amber underline-offset-4 hover:underline focus-visible:ring-1 focus-visible:outline-none"
            >
              read the docs -&gt;
            </Link>
          </p>
        </li>
      ))}
    </ul>
  );
}
