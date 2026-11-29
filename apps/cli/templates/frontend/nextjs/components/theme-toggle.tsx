"use client";

import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";

// The theme starts as the system's; a click saves the user's choice
function toggleTheme() {
  const isDark = document.documentElement.classList.toggle("dark");
  try {
    localStorage.setItem("theme", isDark ? "dark" : "light");
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded
  }
}

export function ThemeToggle() {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle dark mode"
      onClick={toggleTheme}
    >
      <Sun className="dark:hidden" />
      <Moon className="hidden dark:block" />
    </Button>
  );
}
