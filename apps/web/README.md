# better-ts-stack docs

The documentation site for `better-ts-stack`, built with Next.js and Fumadocs. It is published at [better-ts-stack.abdullahtech.me](https://better-ts-stack.abdullahtech.me/docs).

## Development

From this directory:

```bash
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

Documentation pages live in `content/docs/` as MDX files.

## Website analytics

The website enables PostHog only on
`better-ts-stack.abdullahtech.me`. It uses the public, write-only project
token and ingestion host from `NEXT_PUBLIC_POSTHOG_TOKEN` and
`NEXT_PUBLIC_POSTHOG_HOST` at build time. Get both from the project's
PostHog settings and enable cookieless tracking under Web analytics.
Local and preview deployments skip tracking.
The tracker honors Do Not Track and runs in cookieless mode with session
recording and automatic click capture disabled.

Use **Web analytics** for referring domains and UTM campaigns. For
example, share this link in a Reddit post about doctor.

```text
https://better-ts-stack.abdullahtech.me/?utm_source=reddit&utm_medium=social&utm_campaign=doctor
```

Use campaign labels without personal data. Query strings and fragments are
removed from page and referrer URLs before sending events.
Builder URL edits and hash changes do not count as new pageviews.

| Event | What it measures |
| --- | --- |
| `command_copy` | Successful copies by command, package manager and source (hero, commands, recipe, footer or builder). Recipe copies include the preset and builder copies include stack choices. |
| `builder_change` | Changed option, preset or random selection and resulting stack choices |
| `builder_files` | Opening the files tab |
| `builder_share` | Successful copy of a share link, with stack choices |
| `builder_reset` | Resetting the builder |

Compare visitors to `/builder` with visitors who triggered `command_copy` on
that page. A copy indicates intent, not a completed CLI run. Events omit
project names, command text and copied links.

## Other commands

```bash
npm run build       # Production build
npm run start       # Serve the production build
npm run lint        # ESLint
npm run type:check  # TypeScript check
```
