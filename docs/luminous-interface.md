# Luminous interface

Luminous is the independent Yue web design system. It uses midnight surfaces, pearl typography and citrus accents, CSS-only ambient lighting, semantic colors and an editorial layout.

- The responsive module Atlas replaces the permanent sidebar. The existing routes, owner checks, command palette and assistant are retained.
- The public login, dashboard, guild workspace, page headers, statistics, cards, controls and loading indicators have new visual treatments.
- Motion is progressively reduced for users who prefer reduced motion; native links and visible focus are used for navigation.
- No backend API, database, authentication contract or package dependency was changed.

## Verification

Run `pnpm --filter @yuebot/web type-check`, `lint`, `test`, `build` and `test:theme`. For browser verification, install the Playwright Chromium headless shell and run `pnpm --filter @yuebot/web test:visual`. The visual suite loads the built assets in Chromium at 1440, 768 and 375px and uses intercepted synthetic API responses; it does not authenticate with Discord or connect to production. Set `VISUAL_QA_OUT` to select an output directory.

## Scope

This milestone establishes the design foundation and shared components, not individual workflow redesigns for every module. Production rollout requires a separately authorized release and deployment after review.
