import {
  siDocker,
  siDrizzle,
  siExpress,
  siGithubactions,
  siMongoose,
  type SimpleIcon,
  siNestjs,
  siNextdotjs,
  siPrisma,
  siTanstack,
} from "simple-icons";

import { cn } from "@/lib/utils";

// What a generated project can be built from
const STACK_LOGOS: { label: string; icon: SimpleIcon }[] = [
  { label: "Express", icon: siExpress },
  { label: "NestJS", icon: siNestjs },
  { label: "Next.js", icon: siNextdotjs },
  { label: "TanStack Start", icon: siTanstack },
  { label: "Prisma", icon: siPrisma },
  { label: "Drizzle", icon: siDrizzle },
  { label: "Mongoose", icon: siMongoose },
  { label: "Docker", icon: siDocker },
  { label: "GitHub Actions", icon: siGithubactions },
];

export function StackLogos({ className }: { className?: string }) {
  return (
    <div className={cn("w-full max-w-3xl", className)}>
      <p className="text-muted-foreground mb-5 text-[11px] tracking-[0.14em] uppercase">
        <span className="text-tui-amber" aria-hidden>
          ──{" "}
        </span>
        scaffolds with
        <span className="text-tui-amber" aria-hidden>
          {" "}
          ──
        </span>
      </p>
      <ul className="text-muted-foreground flex flex-wrap justify-center gap-x-7 gap-y-4">
        {STACK_LOGOS.map(({ label, icon }) => (
          <li
            key={label}
            title={label}
            className="hover:text-foreground transition-colors"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              role="img"
              aria-label={label}
              className="h-6 w-6"
            >
              <path d={icon.path} />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
}
