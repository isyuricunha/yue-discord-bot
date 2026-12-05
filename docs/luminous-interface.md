# Luminous interface

Luminous is the independent Yue web design system. It uses midnight surfaces, pearl typography and citrus accents, CSS-only ambient lighting, semantic colors and an editorial layout.

- The responsive module Atlas replaces the permanent sidebar. The existing routes, owner checks, command palette and assistant are retained.
- The public login, dashboard, guild workspace, page headers, statistics, cards, controls and loading indicators have new visual treatments.
- Motion is progressively reduced for users who prefer reduced motion; native links and visible focus are used for navigation.
- No backend API, database, authentication contract or package dependency was changed.

## Verification

Run `pnpm --filter @yuebot/web type-check`, `lint`, `test`, `build` and `test:theme`. For browser verification, install the Playwright Chromium headless shell and run `pnpm --filter @yuebot/web test:visual`. The visual suite loads the built assets in Chromium at 1440, 768 and 375px and uses intercepted synthetic API responses; it does not authenticate with Discord or connect to production. Set `VISUAL_QA_OUT` to select an output directory.

## Workspace redesign

The second milestone applies task-specific surfaces across the panel: rules, message studios, ledgers, community features, insights and public reading. Large modules use explicit in-page destinations. Jump navigation moves focus without remounting forms; the Atlas filters locally with accent-insensitive search and retains owner-only access visibility. Members use a compact directory layout. Support and AutoMod summaries are derived from loaded configuration, not fabricated telemetry. Welcome previews sit beside the editor on desktop and can be jumped to on narrow screens. The command directory uses native disclosure for JSON details. Public documentation and Extras use horizontal topic navigation.

## Verification and remaining scope

The Chromium fixture suite covers login, privacy, docs, Extras, dashboard, guild selection, Atlas, AutoMod, Members, Support, Settings and Welcome at 1440, 768 and 375px. It exercises reduced motion, filtering, navigation focus, draft preservation, goal progress and preview opening. Unit tests cover section focus, owner filtering and existing functionality. Fixtures are synthetic and isolated from production; remaining module-specific workflows, live Discord/OAuth and real payment integration require additional verification. Not every individual route has been reconstructed from scratch. Production rollout requires a separately authorized release and deployment after review.

Accessibility references: https://www.w3.org/WAI/tutorials/forms/grouping/ and https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion.


## Approved Lunar direction

The rejected flat layout was replaced with the approved moonlit design: a permanent desktop navigation rail, searchable module overlay on mobile and desktop, a global header, serif titles, deep charcoal panels, lime highlights, and local WebP artwork cropped from the approved concept. The two background assets contain only decorative scenery (no embedded UI), total 24,172 bytes, and are served locally. The server dashboard uses the existing guild stats and public bot stats endpoints; chart values, moderation distribution and recent actions come from those responses. Unavailable metrics are not fabricated. The old owner-only route filtering and all module destinations remain in place.

The authenticated QA fixture uses synthetic data and does not contact Discord or production; it checks all three viewport sizes and verifies artwork responses, the server metric, chart, sidebar navigation, and existing module behavior. Live authentication and real-data checks remain pending.
