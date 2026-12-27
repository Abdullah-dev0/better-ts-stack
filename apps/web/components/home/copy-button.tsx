"use client";

import { useState } from "react";

import { Check, Copy } from "lucide-react";

import { analytics } from "@/lib/analytics";
import type { PackageManager } from "@/lib/stack";
import { cn } from "@/lib/utils";

export type CommandCopy = {
  source: "hero" | "commands" | "recipe" | "builder" | "footer";
  command: "create" | "doctor" | "add" | "upgrade";
  packageManager: PackageManager;
  preset?: string;
};

export function CopyButton({
  text,
  analytics: copyData,
  id,
  className,
}: {
  text: string;
  analytics: CommandCopy;
  id?: string;
  className?: string;
}) {
  const [isCopied, setIsCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
      analytics?.capture("command_copy", copyData);
    } catch {
      // Clipboard access can be blocked; the command stays selectable
    }
  };

  return (
    <button
      id={id}
      type="button"
      onClick={handleCopy}
      aria-label={`Copy command: ${text}`}
      className={cn(
        "border-border text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-tui-amber inline-flex h-7 shrink-0 items-center gap-1.5 border px-2 text-[11px] tracking-[0.14em] uppercase transition-colors focus-visible:ring-1 focus-visible:outline-none",
        className
      )}
    >
      {isCopied ? (
        <Check className="text-tui-lime h-3.5 w-3.5" aria-hidden />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden />
      )}
      {isCopied ? "copied" : "copy"}
      <span className="sr-only" aria-live="polite">
        {isCopied ? "Command copied" : ""}
      </span>
    </button>
  );
}
