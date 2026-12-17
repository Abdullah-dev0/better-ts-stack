"use client";

import { useEffect, useState } from "react";

import { type SectionId, SECTIONS } from "@/lib/constants";
import { cn } from "@/lib/utils";

import { scrollToSection, usePackageManager } from "./package-manager";

function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="border-border text-foreground border px-1 leading-4">
      {children}
    </kbd>
  );
}

// A tmux-style bar: the page's sections and the one in view, live figures,
// the package manager, how far down the page is, and the keys
export function StatusBar({ telemetry }: { telemetry: React.ReactNode }) {
  const { packageManager } = usePackageManager();
  const [activeId, setActiveId] = useState<SectionId>("init");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = SECTIONS.find((section) => visible.has(section.id));
        if (first) setActiveId(first.id);
      },
      { rootMargin: "-40% 0px -55% 0px" }
    );
    for (const section of SECTIONS) {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const scrollable =
        document.documentElement.scrollHeight - window.innerHeight;
      setProgress(
        scrollable > 0 ? Math.round((window.scrollY / scrollable) * 100) : 0
      );
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <nav
      aria-label="Page sections"
      className="border-border bg-background fixed inset-x-0 bottom-0 z-40 hidden h-8 items-stretch border-t text-[11px] tracking-[0.12em] uppercase md:flex"
    >
      <span className="bg-tui-amber flex items-center px-3 font-medium text-black">
        bts
      </span>
      <ul className="flex items-stretch">
        {SECTIONS.map((section, i) => {
          const isActive = section.id === activeId;
          return (
            <li key={section.id} className="flex">
              <button
                type="button"
                onClick={() => scrollToSection(section.id)}
                aria-current={isActive ? "location" : undefined}
                className={cn(
                  "focus-visible:ring-tui-amber px-3 transition-colors focus-visible:ring-1 focus-visible:outline-none focus-visible:ring-inset",
                  isActive
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {String(i + 1).padStart(2, "0")}:{section.label}
                <span aria-hidden className="inline-block w-2">
                  {isActive ? "*" : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="text-muted-foreground ml-auto flex items-center gap-4 px-3">
        <span className="hidden items-center gap-4 xl:flex">{telemetry}</span>
        <span>
          pm:<span className="text-tui-lavender">{packageManager}</span>
        </span>
        <span className="text-foreground w-9 text-right tabular-nums">
          {progress}%
        </span>
        <span className="hidden items-center gap-3 lg:flex">
          <span>
            <Key>1-3</Key> pm
          </span>
          <span>
            <Key>c</Key> copy
          </span>
          <span>
            <Key>j</Key>
            <Key>k</Key> jump
          </span>
        </span>
      </div>
    </nav>
  );
}
