"use client";

import { useState } from "react";

import {
  MODULE_CATEGORIES,
  MODULE_ENTRIES,
  type ModuleEntry,
} from "@/lib/constants";
import { type Framework, FRAMEWORK_OPTIONS } from "@/lib/stack";
import { cn } from "@/lib/utils";

type Filter = "all" | Framework;

// Short column heads; the full names are read out to screen readers
const SHORT_LABELS: Record<Framework, string> = {
  express: "Express",
  nestjs: "NestJS",
  nextjs: "Next.js",
  tanstack: "TanStack",
};

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  ...FRAMEWORK_OPTIONS.map((o) => ({
    value: o.value,
    label: SHORT_LABELS[o.value],
  })),
];

function Support({
  entry,
  framework,
  isHighlighted,
}: {
  entry: ModuleEntry;
  framework: Framework;
  isHighlighted: boolean;
}) {
  const isAvailable = entry.frameworks.includes(framework);
  return (
    <td
      className={cn(
        "w-24 px-2 py-4 text-center align-top",
        isHighlighted && "bg-muted",
        isAvailable ? "text-tui-lime" : "text-muted-foreground/40"
      )}
    >
      <span aria-hidden>{isAvailable ? "✓" : "·"}</span>
      <span className="sr-only">{isAvailable ? "Yes" : "No"}</span>
    </td>
  );
}

// Every flag, grouped by what it adds, with the frameworks it works with
export function ModuleMatrix() {
  const [filter, setFilter] = useState<Filter>("all");
  const entries = MODULE_ENTRIES.filter(
    (entry) => filter === "all" || entry.frameworks.includes(filter)
  );
  const groups = MODULE_CATEGORIES.map((category) => ({
    category,
    entries: entries.filter((entry) => entry.category === category),
  })).filter((group) => group.entries.length > 0);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div
          role="group"
          aria-label="Show modules for a framework"
          className="flex flex-wrap gap-2"
        >
          {FILTERS.map((option) => {
            const isActive = option.value === filter;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => setFilter(option.value)}
                className={cn(
                  "focus-visible:ring-tui-amber h-8 border px-3 text-xs transition-colors focus-visible:ring-1 focus-visible:outline-none",
                  isActive
                    ? "border-tui-amber bg-tui-amber shadow-hard-sm font-medium text-black"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <p
          className="text-muted-foreground text-xs tabular-nums"
          aria-live="polite"
        >
          <span className="text-tui-lavender">{entries.length}</span> of{" "}
          {MODULE_ENTRIES.length} flags
        </p>
      </div>

      {/* Phones get a list; the table needs about 46rem */}
      <div className="border-border bg-card shadow-hard border md:hidden">
        {groups.map((group) => (
          <section
            key={group.category}
            className="border-border border-b last:border-b-0"
          >
            <h3 className="border-border bg-muted text-muted-foreground border-b px-4 py-2 text-[11px] font-normal tracking-[0.14em] uppercase">
              {group.category}{" "}
              <span className="text-tui-lavender">
                ({group.entries.length})
              </span>
            </h3>
            <ul>
              {group.entries.map((entry) => (
                <li
                  key={entry.flag}
                  className="border-border border-b px-4 py-4 last:border-b-0"
                >
                  <p className="text-tui-amber mb-1 text-xs">{entry.flag}</p>
                  <p className="text-foreground mb-1 text-[13px] font-medium">
                    {entry.title}
                  </p>
                  <p className="text-muted-foreground mb-2.5 text-xs leading-relaxed">
                    {entry.description}
                  </p>
                  <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                    {FRAMEWORK_OPTIONS.map((framework) => {
                      const isAvailable = entry.frameworks.includes(
                        framework.value
                      );
                      return (
                        <li
                          key={framework.value}
                          className={
                            isAvailable
                              ? "text-tui-lime"
                              : "text-muted-foreground/50"
                          }
                        >
                          <span aria-hidden>{isAvailable ? "✓" : "·"}</span>{" "}
                          {SHORT_LABELS[framework.value]}
                          {!isAvailable && (
                            <span className="sr-only"> (no)</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="border-border bg-card shadow-hard hidden overflow-x-auto border md:block">
        <table className="w-full min-w-184 border-collapse text-left text-[13px]">
          <caption className="sr-only">
            Flags grouped by category, what each adds, and the frameworks it
            works with
          </caption>
          <thead>
            <tr className="border-border text-muted-foreground border-b text-[11px] tracking-[0.14em] uppercase">
              <th scope="col" className="w-56 px-5 py-3 font-normal">
                flag
              </th>
              <th scope="col" className="px-3 py-3 font-normal">
                module
              </th>
              {FRAMEWORK_OPTIONS.map((framework) => (
                <th
                  key={framework.value}
                  scope="col"
                  className={cn(
                    "w-24 px-2 py-3 text-center font-normal",
                    filter === framework.value && "bg-muted text-tui-amber"
                  )}
                >
                  <span aria-hidden>{SHORT_LABELS[framework.value]}</span>
                  <span className="sr-only">{framework.label}</span>
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group.category}>
              <tr className="border-border bg-muted border-b">
                <th
                  scope="colgroup"
                  colSpan={2 + FRAMEWORK_OPTIONS.length}
                  className="text-muted-foreground px-5 py-2 text-[11px] font-normal tracking-[0.14em] uppercase"
                >
                  <span className="text-tui-amber" aria-hidden>
                    ▸{" "}
                  </span>
                  {group.category}{" "}
                  <span className="text-tui-lavender">
                    ({group.entries.length})
                  </span>
                </th>
              </tr>
              {group.entries.map((entry) => (
                <tr
                  key={entry.flag}
                  className="border-border hover:bg-muted/50 border-b transition-colors"
                >
                  <th
                    scope="row"
                    className="text-tui-amber px-5 py-4 align-top font-normal whitespace-nowrap"
                  >
                    {entry.flag}
                  </th>
                  <td className="px-3 py-4 align-top">
                    <span className="text-foreground font-medium">
                      {entry.title}
                    </span>
                    <span className="text-muted-foreground mt-0.5 block max-w-md text-xs leading-relaxed">
                      {entry.description}
                    </span>
                  </td>
                  {FRAMEWORK_OPTIONS.map((framework) => (
                    <Support
                      key={framework.value}
                      entry={entry}
                      framework={framework.value}
                      isHighlighted={filter === framework.value}
                    />
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}
