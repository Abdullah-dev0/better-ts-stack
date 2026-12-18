import { Suspense } from "react";

import type { Metadata } from "next";

import {
  SharedStackBuilder,
  StackBuilder,
} from "@/components/builder/stack-builder";
import { ReleaseVersion } from "@/components/home/live-stats";
import { Navbar } from "@/components/navbar";

export const metadata: Metadata = {
  title: "Stack builder",
  description:
    "Pick a framework, a database, and extras, then copy the better-ts-stack command that generates the project.",
  alternates: { canonical: "/builder" },
};

// On wide screens the builder's window fills the screen and each pane scrolls
const MAIN_CLASS =
  "mx-auto max-w-7xl px-4 pt-8 pb-6 sm:px-6 xl:h-[calc(100svh-3rem-1px)]";

// The page is prerendered with the default stack, so it is served from the
// cache and the version is read at build time. A shared link's choices are
// read in the browser: the builder that reads them replaces the default one
// when the page loads, so it needs the <Suspense> below
export default function BuilderPage() {
  const version = <ReleaseVersion />;

  return (
    <div className="home-page bg-background text-foreground selection:bg-tui-amber/30 min-h-screen pb-12 xl:pb-0">
      <Navbar />
      <main className={MAIN_CLASS}>
        <Suspense fallback={<StackBuilder version={version} />}>
          <SharedStackBuilder version={version} />
        </Suspense>
      </main>
    </div>
  );
}
