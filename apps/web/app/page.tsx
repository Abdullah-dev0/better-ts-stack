import Link from "next/link";

import { Footer } from "@/components/footer";
import { Hero } from "@/components/home/hero";
import { LaterCommands } from "@/components/home/later-commands";
import { ModuleMatrix } from "@/components/home/module-matrix";
import { PackageManagerProvider } from "@/components/home/package-manager";
import { Pane } from "@/components/home/pane";
import { Recipes } from "@/components/home/recipes";
import { StatusBar } from "@/components/home/status-bar";
import { StatusTelemetry } from "@/components/home/status-telemetry";
import { Navbar } from "@/components/navbar";
import { MODULE_ENTRIES, PRINCIPLES } from "@/lib/constants";
import { STACK_PRESETS } from "@/lib/stack";

const ASIDE_LINK_CLASS =
  "text-tui-lavender focus-visible:ring-tui-amber underline-offset-4 hover:underline focus-visible:ring-1 focus-visible:outline-none";

// Live npm figures are read inside the components that show them, each in
// its own <Suspense>, so the page itself streams at once
export default function Home() {
  return (
    <PackageManagerProvider>
      <div className="home-page bg-background text-foreground selection:bg-tui-amber/30 min-h-screen md:pb-8">
        <Navbar />
        <main>
          <Hero />

          <Pane
            id="recipes"
            label="recipes"
            index="02"
            className="py-16"
            aside={
              <>
                <span className="hidden sm:inline">
                  {STACK_PRESETS.length} stacks
                </span>
                <Link href="/builder" className={ASIDE_LINK_CLASS}>
                  build your own -&gt;
                </Link>
              </>
            }
          >
            <Recipes />
          </Pane>

          <Pane
            id="modules"
            label="modules"
            index="03"
            className="py-16"
            aside={<span>{MODULE_ENTRIES.length} flags</span>}
          >
            <ModuleMatrix />
          </Pane>

          <Pane
            id="principles"
            label="principles"
            index="04"
            className="py-16"
            aside={
              <Link href="/docs/usage" className={ASIDE_LINK_CLASS}>
                usage -&gt;
              </Link>
            }
          >
            <LaterCommands />
            <ul className="border-border mt-10 grid border-y md:grid-cols-3">
              {PRINCIPLES.map((principle, i) => (
                <li
                  key={principle.title}
                  className="border-border border-b py-6 last:border-b-0 md:border-b-0 md:px-6 md:not-first:border-l md:first:pl-0"
                >
                  <h3 className="text-tui-amber mb-2 text-[13px] font-medium tracking-normal">
                    <span className="text-muted-foreground tabular-nums">
                      0{i + 1}.
                    </span>{" "}
                    {principle.title}
                  </h3>
                  <p className="text-muted-foreground text-[13px] leading-relaxed">
                    {principle.description}
                  </p>
                </li>
              ))}
            </ul>
          </Pane>

          <Footer />
        </main>
        <StatusBar telemetry={<StatusTelemetry />} />
      </div>
    </PackageManagerProvider>
  );
}
