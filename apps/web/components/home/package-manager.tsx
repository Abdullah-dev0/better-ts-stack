"use client";

import { createContext, use, useEffect, useState } from "react";

import { SECTIONS } from "@/lib/constants";
import { PACKAGE_MANAGER_OPTIONS, type PackageManager } from "@/lib/stack";

// The element the c key clicks: the copy button of the hero command
export const HERO_COPY_ID = "hero-copy";

interface PackageManagerContextValue {
  packageManager: PackageManager;
  runner: string;
  setPackageManager: (packageManager: PackageManager) => void;
}

const PackageManagerContext = createContext<PackageManagerContextValue | null>(
  null
);

export function getRunner(packageManager: PackageManager): string {
  return (
    PACKAGE_MANAGER_OPTIONS.find((o) => o.value === packageManager)?.runner ??
    "npx"
  );
}

export function usePackageManager(): PackageManagerContextValue {
  const value = use(PackageManagerContext);
  if (!value) {
    throw new Error("usePackageManager needs a PackageManagerProvider");
  }
  return value;
}

export function scrollToSection(id: string) {
  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
}

// The last section whose top is in the upper third of the screen; a jump
// scrolls its section past that line early, so a quick second key moves on
function currentSectionIndex(): number {
  let index = 0;
  SECTIONS.forEach((section, i) => {
    const element = document.getElementById(section.id);
    if (
      element &&
      element.getBoundingClientRect().top <= window.innerHeight / 3
    )
      index = i;
  });
  return index;
}

export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    (target instanceof HTMLInputElement &&
      target.type !== "radio" &&
      target.type !== "checkbox")
  );
}

// The package manager every command on the home page runs with, and the
// page's keys: 1-3 pick it, c copies the hero command, j/k move between
// sections
export function PackageManagerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [packageManager, setPackageManager] = useState<PackageManager>("npm");

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;

      const option = PACKAGE_MANAGER_OPTIONS[Number(event.key) - 1];
      if (option) {
        event.preventDefault();
        setPackageManager(option.value);
        return;
      }

      if (event.key === "c") {
        event.preventDefault();
        document.getElementById(HERO_COPY_ID)?.click();
        return;
      }

      if (event.key === "j" || event.key === "k") {
        event.preventDefault();
        const step = event.key === "j" ? 1 : -1;
        const next = Math.min(
          Math.max(currentSectionIndex() + step, 0),
          SECTIONS.length - 1
        );
        scrollToSection(SECTIONS[next].id);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <PackageManagerContext
      value={{
        packageManager,
        runner: getRunner(packageManager),
        setPackageManager,
      }}
    >
      {children}
    </PackageManagerContext>
  );
}
