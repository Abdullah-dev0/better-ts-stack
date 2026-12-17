import { Suspense } from "react";

import type { Metadata } from "next";

import { StackBuilder } from "@/components/builder/stack-builder";
import { ReleaseVersion } from "@/components/home/live-stats";
import { Navbar } from "@/components/navbar";
import { fromSearchParams, type SearchParams } from "@/lib/stack";

export const metadata: Metadata = {
  title: "Stack builder",
  description:
    "Pick a framework, a database, and extras, then copy the better-ts-stack command that generates the project.",
  alternates: { canonical: "/builder" },
};

// On wide screens the builder's window fills the screen and each pane scrolls
const MAIN_CLASS =
  "mx-auto max-w-7xl px-4 pt-8 pb-6 sm:px-6 xl:h-[calc(100svh-3rem-1px)]";

export default function BuilderPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <div className="home-page bg-background text-foreground selection:bg-tui-amber/30 min-h-screen pb-12 xl:pb-0">
      <Navbar />
      <main className={MAIN_CLASS}>
        <Suspense
          fallback={
            <div className="border-border shadow-hard min-h-[calc(100svh-6.5rem)] border-2" />
          }
        >
          <SharedStack searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

// Reads the choices a shared link carries
async function SharedStack({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { choices, projectName } = fromSearchParams(await searchParams);
  return (
    <StackBuilder
      initialChoices={choices}
      initialProjectName={projectName}
      version={
        <Suspense fallback="latest">
          <ReleaseVersion />
        </Suspense>
      }
    />
  );
}
