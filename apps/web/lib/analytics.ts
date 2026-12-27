import posthog from "posthog-js";

const token = process.env.NEXT_PUBLIC_POSTHOG_TOKEN;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

function initAnalytics() {
  if (!token || !host || typeof window === "undefined") return;
  if (window.location.hostname !== "better-ts-stack.abdullahtech.me") return;
  if (navigator.doNotTrack === "1") return;

  return posthog.init(token, {
    api_host: host,
    cookieless_mode: "always",
    person_profiles: "never",
    autocapture: false,
    capture_dead_clicks: false,
    capture_performance: false,
    disable_surveys: true,
    capture_pageview: "history_change",
    capture_pageleave: false,
    disable_session_recording: true,
    advanced_disable_flags: true,
    before_send(event) {
      if (!event) return null;
      // Project names are part of shared builder URLs.
      for (const key of ["$current_url", "$referrer"]) {
        const value = event.properties[key];
        if (typeof value === "string")
          event.properties[key] = value.split(/[?#]/)[0];
      }
      return event;
    },
  });
}

export const analytics = initAnalytics();
