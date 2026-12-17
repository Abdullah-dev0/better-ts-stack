"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { WORDMARK } from "@/lib/constants";
import { PACKAGE_MANAGER_OPTIONS } from "@/lib/stack";
import { cn } from "@/lib/utils";

import { usePackageManager } from "./package-manager";

// A recorded session of the CLI, drawn the way its prompts draw themselves
// (apps/cli/src/ui/prompts.ts): "$ question", options with a "›" marker,
// then "✓ question  answer" once answered

interface Question {
  message: string;
  // A text answer, or the options of a select or a Yes/No confirm
  options: readonly string[] | "confirm" | "text";
  answer: string;
}

const PM_LABELS = PACKAGE_MANAGER_OPTIONS.map((o) => o.label);

function questions(packageManager: string): Question[] {
  return [
    { message: "Project name", options: "text", answer: "my-app" },
    {
      message: "Application type",
      options: ["Backend API", "Full-stack app"],
      answer: "Backend API",
    },
    {
      message: "Backend framework",
      options: ["Express", "NestJS"],
      answer: "NestJS",
    },
    {
      message: "Database",
      options: ["None", "MongoDB", "PostgreSQL"],
      answer: "PostgreSQL",
    },
    { message: "ORM", options: ["Prisma", "Drizzle"], answer: "Drizzle" },
    { message: "Package manager", options: PM_LABELS, answer: packageManager },
    { message: "Add Docker?", options: "confirm", answer: "Yes" },
    {
      message: "Add authentication (Better Auth)?",
      options: "confirm",
      answer: "Yes",
    },
    { message: "Add rate limiting?", options: "confirm", answer: "Yes" },
  ];
}

const QUESTION_COUNT = questions("npm").length;

// The session as frames, each shown for its duration in ms
type Frame =
  | { phase: "type"; progress: number; ms: number }
  | { phase: "ask"; question: number; cursor: number; ms: number }
  | { phase: "build"; ms: number }
  | { phase: "done"; ms: number };

const TYPE_STEPS = 22;

function buildFrames(): Frame[] {
  const frames: Frame[] = [];
  for (let i = 1; i <= TYPE_STEPS; i++) {
    frames.push({
      phase: "type",
      progress: i / TYPE_STEPS,
      ms: i === TYPE_STEPS ? 500 : 45,
    });
  }
  // With the last package manager, so the cursor has room to walk to any
  questions(PM_LABELS[PM_LABELS.length - 1]).forEach((question, index) => {
    // The cursor walks to the answer one option at a time
    const target =
      question.options === "text" || question.options === "confirm"
        ? 0
        : question.options.indexOf(question.answer);
    for (let cursor = 0; cursor <= Math.max(target, 0); cursor++) {
      frames.push({ phase: "ask", question: index, cursor, ms: 420 });
    }
  });
  frames.push({ phase: "build", ms: 900 });
  frames.push({ phase: "done", ms: 6000 });
  return frames;
}

const FRAMES = buildFrames();
const LAST_FRAME = FRAMES.length - 1;

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function Cursor() {
  return (
    <span
      aria-hidden
      className="tui-cursor bg-tui-amber ml-px inline-block h-[1.1em] w-[0.6em] translate-y-[0.2em]"
    />
  );
}

function ActiveQuestion({
  question,
  cursor,
}: {
  question: Question;
  cursor: number;
}) {
  const marker = (label: string, isActive: boolean) =>
    isActive ? (
      <span className="text-tui-lime">› {label}</span>
    ) : (
      <span className="text-muted-foreground">
        {"  "}
        {label}
      </span>
    );

  return (
    <>
      <p>
        <span className="text-tui-lime">$</span>{" "}
        <span className="text-foreground font-semibold">
          {question.message}
        </span>
      </p>
      {question.options === "text" ? (
        <p>
          {"  "}
          <span className="text-foreground">{question.answer}</span>
          <Cursor />
        </p>
      ) : question.options === "confirm" ? (
        <p>
          {"  "}
          {marker("Yes", true)}
          {"   "}
          {marker("No", false)}
        </p>
      ) : (
        question.options.map((option, i) => (
          <p key={option}>
            {"  "}
            {marker(
              option,
              i === Math.min(cursor, question.options.indexOf(question.answer))
            )}
          </p>
        ))
      )}
    </>
  );
}

export function TerminalDemo({
  version,
  className,
}: {
  version: React.ReactNode;
  className?: string;
}) {
  const { packageManager, runner } = usePackageManager();
  const [frameIndex, setFrameIndex] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(reducedMotionQuery).matches,
    () => false
  );

  // Plays the frames, then starts over
  useEffect(() => {
    if (prefersReducedMotion) return;
    const timeout = setTimeout(
      () => setFrameIndex((index) => (index >= LAST_FRAME ? 0 : index + 1)),
      FRAMES[frameIndex].ms
    );
    return () => clearTimeout(timeout);
  }, [frameIndex, prefersReducedMotion]);

  // Keeps the newest line in view, as a terminal does
  useEffect(() => {
    const body = bodyRef.current;
    if (body) body.scrollTop = body.scrollHeight;
  });

  const frame = prefersReducedMotion ? FRAMES[LAST_FRAME] : FRAMES[frameIndex];
  const list = questions(packageManager);
  const command = `${runner} better-ts-stack@latest`;
  const typed =
    frame.phase === "type"
      ? command.slice(0, Math.round(command.length * frame.progress))
      : command;
  const answeredCount =
    frame.phase === "type"
      ? 0
      : frame.phase === "ask"
        ? frame.question
        : QUESTION_COUNT;
  const devCommand =
    packageManager === "npm" ? "npm run dev" : `${packageManager} dev`;

  return (
    <figure
      className={cn(
        "border-border bg-card shadow-hard flex min-w-0 flex-col border",
        className
      )}
    >
      <figcaption className="sr-only">
        A sample session: the CLI asks for the project name, framework,
        database, package manager, Docker, authentication, and rate limiting,
        then creates the project.
      </figcaption>
      <div
        aria-hidden
        className="border-border text-muted-foreground flex h-9 shrink-0 items-center gap-3 border-b px-3 text-[11px]"
      >
        <span className="flex gap-1.5">
          <span className="bg-border h-2.5 w-2.5" />
          <span className="bg-border h-2.5 w-2.5" />
          <span className="bg-tui-amber h-2.5 w-2.5" />
        </span>
        <span className="flex-1 truncate text-center tracking-[0.14em] uppercase">
          ~/code: {packageManager}
        </span>
        <span className="tabular-nums">80x24</span>
      </div>

      <div
        ref={bodyRef}
        aria-hidden
        className="h-96 overflow-hidden px-5 py-4 text-xs leading-5 whitespace-pre-wrap sm:h-120 sm:text-[13px]"
      >
        <p>
          <span className="text-tui-lavender">~/code</span>{" "}
          <span className="text-tui-lime">$</span>{" "}
          <span className="text-foreground">{typed}</span>
          {frame.phase === "type" && <Cursor />}
        </p>

        {frame.phase !== "type" && (
          <>
            {/* Too wide for phones, where the CLI prints the name instead */}
            <pre className="text-tui-lime mt-3 mb-3 hidden leading-tight font-semibold md:block">
              {WORDMARK}
            </pre>
            <p className="mt-3 md:hidden">
              <span className="text-tui-lime font-semibold">
                better-ts-stack
              </span>
            </p>
            <p className="text-tui-lavender font-semibold">
              TypeScript projects, ready to run.
            </p>
            <p className="text-tui-lime">
              Answer a few questions to get started.
            </p>
            <p className="text-muted-foreground mb-3">
              {version} · ↑↓ to move · enter to confirm
            </p>
          </>
        )}

        {list.slice(0, answeredCount).map((question) => (
          <p key={question.message}>
            <span className="text-tui-lime">✓</span>{" "}
            <span className="text-muted-foreground">{question.message}</span>
            {"  "}
            <span className="text-foreground">{question.answer}</span>
          </p>
        ))}

        {frame.phase === "ask" && (
          <div className="mt-2">
            <ActiveQuestion
              question={list[frame.question]}
              cursor={frame.cursor}
            />
          </div>
        )}

        {(frame.phase === "build" || frame.phase === "done") && (
          <div className="mt-3">
            <p className="text-tui-amber font-semibold">{"  "}my-app</p>
            <p>
              {"  "}
              <span className="text-tui-pink">Stack</span>
              {"  "}nestjs · drizzle · auth · rate limit · docker · agents
            </p>
          </div>
        )}

        {frame.phase === "build" && (
          <p className="text-muted-foreground mt-3">
            Writing files
            <Cursor />
          </p>
        )}

        {frame.phase === "done" && (
          <>
            <p className="mt-3">
              <span className="text-tui-lime">✓</span> Project created
            </p>
            <p className="mt-3">
              {"  "}
              <span className="text-tui-amber font-semibold">Next steps</span>
            </p>
            <p>
              {"  "}
              <span className="text-muted-foreground">1.</span>{" "}
              <span className="text-tui-lime">cd my-app</span>
            </p>
            <p>
              {"  "}
              <span className="text-muted-foreground">2.</span>{" "}
              <span className="text-tui-lime">{devCommand}</span>
            </p>
            <p className="mt-3">
              <span className="text-tui-lavender">~/code/my-app</span>{" "}
              <span className="text-tui-lime">$</span> <Cursor />
            </p>
          </>
        )}
      </div>
    </figure>
  );
}
