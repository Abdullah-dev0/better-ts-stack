import { Suspense } from "react";

import { countMatrixCases } from "@/lib/stack";

import { ReleaseVersion, WeeklyDownloads } from "./live-stats";

// The status bar's live figures, rendered on the server
export function StatusTelemetry() {
  return (
    <>
      <span>
        <span className="text-tui-lime" aria-hidden>
          ●{" "}
        </span>
        <span className="text-foreground tabular-nums">
          <Suspense fallback="…">
            <WeeklyDownloads />
          </Suspense>
        </span>{" "}
        dl/wk
      </span>
      <span>
        <span className="text-foreground tabular-nums">
          {countMatrixCases()}
        </span>{" "}
        stacks in ci
      </span>
      <span className="text-tui-lavender">
        <Suspense fallback="latest">
          <ReleaseVersion />
        </Suspense>
      </span>
    </>
  );
}
