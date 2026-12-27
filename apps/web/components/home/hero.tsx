import { Suspense } from "react";

import Link from "next/link";

import { INIT_PANE, LATER_COMMANDS } from "@/lib/constants";
import { countMatrixCases } from "@/lib/stack";
import { cn } from "@/lib/utils";

import { HeroCommand } from "./hero-command";
import { LaterCommands } from "./later-commands";
import { ReleaseVersion, WeeklyDownloads } from "./live-stats";
import { Pane } from "./pane";
import { StackLogos } from "./stack-logos";
import { TerminalDemo } from "./terminal-demo";

const BUTTON_CLASS =
  "focus-visible:ring-tui-amber focus-visible:ring-offset-background inline-flex h-11 items-center gap-2 border px-5 text-[13px] transition-[transform,box-shadow] focus-visible:ring-1 focus-visible:ring-offset-2 focus-visible:outline-none active:translate-x-0.5 active:translate-y-0.5 active:shadow-none";

// The hero's menu: what the CLI does, each with the page that explains it
const HERO_MENU = [
  {
    label: "new project",
    hint: "asks for each option, or takes flags",
    href: "/docs/usage",
  },
  ...LATER_COMMANDS.map((command) => ({
    label: command.title,
    hint: command.hint,
    href: command.href,
  })),
];

function Metric({
  label,
  caption,
  children,
}: {
  label: string;
  caption: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background min-w-0 px-6 py-6 sm:px-8">
      <dt className="text-muted-foreground mb-3 text-[11px] tracking-[0.14em] uppercase">
        <span className="text-tui-amber" aria-hidden>
          ▸{" "}
        </span>
        {label}
      </dt>
      <dd className="text-foreground truncate text-3xl font-medium tabular-nums sm:text-4xl">
        {children}
      </dd>
      <dd className="text-muted-foreground mt-2 text-xs">{caption}</dd>
    </div>
  );
}

export function Hero() {
  const [headline, accent] = INIT_PANE.headline;

  return (
    <Pane id="init" label="init" index="01" className="pt-10 pb-24">
      {/* The hero as one full-screen TUI app: a titled box, the pitch and
          command on the left, a menu on the right, a status line below */}
      <div className="border-border shadow-hard relative mt-6 border-2 sm:mt-10">
        <p className="bg-background text-tui-amber absolute -top-2.5 left-5 px-2 text-xs leading-4 font-medium sm:left-6">
          <span aria-hidden>╴</span>better-ts-stack{" "}
          <Link
            href="/docs/upgrade-notes"
            className="text-tui-lavender focus-visible:ring-tui-amber underline-offset-4 hover:underline focus-visible:ring-1 focus-visible:outline-none"
          >
            <Suspense fallback="latest">
              <ReleaseVersion />
            </Suspense>
          </Link>
          <span aria-hidden>╶</span>
        </p>
        <p
          aria-hidden
          className="bg-background text-muted-foreground absolute -top-2.5 right-6 hidden px-2 text-xs leading-4 sm:block"
        >
          ╴~/code╶
        </p>

        <div className="grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="border-border px-5 py-12 sm:px-10 sm:py-14 lg:border-r-2">
            <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
              <span className="text-foreground block">{headline}</span>
              <span className="text-tui-amber block">
                {accent}
                <span className="tui-cursor" aria-hidden>
                  _
                </span>
              </span>
            </h1>
            <p className="text-muted-foreground mt-8 max-w-xl text-sm leading-relaxed sm:text-base">
              {INIT_PANE.description}
            </p>
            <HeroCommand className="mt-10 w-full max-w-xl" />
            <p className="text-muted-foreground mt-4 text-xs">
              <Link
                href="#commands"
                className="text-tui-lavender focus-visible:ring-tui-amber underline-offset-4 hover:underline focus-visible:ring-1 focus-visible:outline-none"
              >
                See commands for existing apps -&gt;
              </Link>
            </p>
          </div>

          <div className="border-border flex flex-col border-t-2 px-5 py-12 sm:px-8 sm:py-14 lg:border-t-0">
            <p
              id="hero-menu-label"
              className="text-muted-foreground mb-5 text-[11px] tracking-[0.14em] uppercase"
            >
              <span className="text-tui-lime" aria-hidden>
                ${" "}
              </span>
              what do you want to do?
            </p>
            {/* The first row is selected until the pointer picks another */}
            <ul
              aria-labelledby="hero-menu-label"
              className="group/menu space-y-1"
            >
              {HERO_MENU.map((item, i) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      "group/item focus-visible:ring-tui-amber hover:bg-muted focus-visible:bg-muted flex items-baseline gap-3 px-3 py-3 text-sm transition-colors focus-visible:ring-1 focus-visible:outline-none",
                      i === 0
                        ? "bg-muted text-foreground group-hover/menu:text-muted-foreground hover:text-foreground! group-hover/menu:bg-transparent"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "text-tui-lime opacity-0 group-hover/item:opacity-100 group-focus-visible/item:opacity-100",
                        i === 0 && "opacity-100 group-hover/menu:opacity-0"
                      )}
                    >
                      ›
                    </span>
                    <span className="flex-1">
                      {item.label}
                      <span className="text-muted-foreground mt-1 block text-xs">
                        {item.hint}
                      </span>
                    </span>
                    <span aria-hidden className="text-muted-foreground text-xs">
                      -&gt;
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-wrap gap-4 pt-10">
              <Link
                href="/builder"
                className={`${BUTTON_CLASS} bg-tui-amber border-tui-amber shadow-hard font-medium text-black`}
              >
                open stack builder -&gt;
              </Link>
              <Link
                href="#recipes"
                className={`${BUTTON_CLASS} border-border bg-card text-foreground hover:border-muted-foreground shadow-hard`}
              >
                browse recipes
              </Link>
            </div>
          </div>
        </div>

        {/* The keys the page really answers to */}
        <p className="border-border text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 border-t-2 px-5 py-2 text-[11px] sm:px-6">
          <span>
            <span className="text-foreground">1-3</span> package manager
          </span>
          <span>
            <span className="text-foreground">c</span> copy command
          </span>
          <span>
            <span className="text-foreground">j/k</span> next / previous section
          </span>
          <span className="ml-auto">
            <span className="text-tui-lime" aria-hidden>
              ●{" "}
            </span>
            ready
          </span>
        </p>
      </div>

      <LaterCommands />

      <StackLogos className="mx-auto mt-16 text-center" />

      <TerminalDemo
        className="mx-auto mt-20 max-w-4xl"
        version={
          <Suspense fallback="latest">
            <ReleaseVersion />
          </Suspense>
        }
      />

      <dl className="bg-border border-border shadow-hard mx-auto mt-16 grid max-w-4xl gap-px border sm:grid-cols-3">
        <Metric label="npm" caption="downloads last week">
          <Suspense fallback="…">
            <WeeklyDownloads />
          </Suspense>
        </Metric>
        <Metric label="ci" caption="stacks tested on every pull request">
          {countMatrixCases()}
        </Metric>
        <Metric label="release" caption="latest version on npm">
          <Suspense fallback="…">
            <ReleaseVersion />
          </Suspense>
        </Metric>
      </dl>
    </Pane>
  );
}
