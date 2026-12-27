import Link from "next/link";

import { CommandLine } from "@/components/home/command-line";
import { Pane } from "@/components/home/pane";
import { FOOTER_LINKS } from "@/lib/constants";

export function Footer() {
  return (
    <Pane id="exit" label="exit" index="05" className="pt-6 pb-20">
      <div className="border-border bg-card shadow-hard grid gap-8 border px-5 py-8 sm:px-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="min-w-0">
          <p className="text-foreground mb-5 text-2xl font-medium sm:text-3xl">
            ready when you are
            <span className="tui-cursor text-tui-amber" aria-hidden>
              _
            </span>
          </p>
          <CommandLine
            args="better-ts-stack@latest"
            analytics={{ source: "footer", command: "create" }}
            size="lg"
            className="max-w-md"
          />
        </div>

        <div className="space-y-3 md:text-right">
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] md:justify-end">
            {FOOTER_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  {...(link.external && {
                    target: "_blank",
                    rel: "noopener noreferrer",
                  })}
                  className="text-muted-foreground hover:text-tui-lavender transition-colors"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-xs">
            © {new Date().getFullYear()} better-ts-stack · open source under MIT
          </p>
        </div>
      </div>
    </Pane>
  );
}
