import Link from "next/link";

import { LATER_COMMANDS } from "@/lib/constants";

import { CopyButton } from "./copy-button";

export function LaterCommands() {
  return (
    <ul className="bg-border border-border grid gap-px border-t md:grid-cols-2">
      {LATER_COMMANDS.map((entry) => (
        <li
          key={entry.command}
          className="bg-background flex min-w-0 flex-col px-5 py-7 sm:px-8"
        >
          <h3 className="text-foreground mb-2 text-base font-medium">
            {entry.title}
          </h3>
          <p className="text-muted-foreground mb-4 text-[13px] leading-relaxed">
            {entry.description}
          </p>
          <div className="border-border bg-card mt-auto flex items-center gap-3 border py-2 pr-2 pl-3">
            <code className="min-w-0 flex-1 truncate text-xs">
              <span className="text-tui-lime select-none" aria-hidden>
                ${" "}
              </span>
              {entry.command}
            </code>
            <CopyButton text={entry.command} />
          </div>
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
