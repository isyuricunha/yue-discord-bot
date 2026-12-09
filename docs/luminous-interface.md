# Luminous interface

Luminous is the independent Yue web design system. It uses midnight surfaces, pearl typography and citrus accents, CSS-only ambient lighting, semantic colors and an editorial layout.

- The responsive module Atlas replaces the permanent sidebar. The existing routes, owner checks, command palette and assistant are retained.
- The public login, dashboard, guild workspace, page headers, statistics, cards, controls and loading indicators have new visual treatments.
- Motion is progressively reduced for users who prefer reduced motion; native links and visible focus are used for navigation.
- No backend API, database, authentication contract or package dependency was changed.

## Verification

Run `pnpm --filter @yuebot/web type-check`, `lint`, `test`, `build` and `test:theme`. For browser verification, install the Playwright Chromium headless shell and run `pnpm --filter @yuebot/web test:visual`. The visual suite loads the built assets in Chromium at 1440, 1304, 768 and 375px and uses intercepted synthetic API responses; it does not authenticate with Discord or connect to production. Set `VISUAL_QA_OUT` to select an output directory.

## Workspace redesign

The second milestone applies task-specific surfaces across the panel: rules, message studios, ledgers, community features, insights and public reading. Large modules use explicit in-page destinations. Jump navigation moves focus without remounting forms; the Atlas filters locally with accent-insensitive search and retains owner-only access visibility. Members use a compact directory layout. Support and AutoMod summaries are derived from loaded configuration, not fabricated telemetry. Welcome previews sit beside the editor on desktop and can be jumped to on narrow screens. The command directory uses native disclosure for JSON details. Public documentation and Extras use horizontal topic navigation.

## Verification and remaining scope

The Chromium fixture suite covers login, privacy, docs, Extras, dashboard, guild selection, Atlas, AutoMod, Members, Support, Settings and Welcome at 1440, 1304, 768 and 375px. It exercises reduced motion, filtering, navigation focus, draft preservation, goal progress and preview opening. Unit tests cover section focus, owner filtering and existing functionality. Fixtures are synthetic and isolated from production; remaining module-specific workflows, live Discord/OAuth and real payment integration require additional verification. Not every individual route has been reconstructed from scratch. Production rollout requires a separately authorized release and deployment after review.

Accessibility references: https://www.w3.org/WAI/tutorials/forms/grouping/ and https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion.


## Approved Lunar direction

The rejected flat layout was replaced with the approved moonlit design: a permanent desktop navigation rail, searchable module overlay on mobile and desktop, a global header, serif titles, deep charcoal panels, lime highlights, and local WebP artwork cropped from the approved concept. The two background assets contain only decorative scenery (no embedded UI), total 24,172 bytes, and are served locally. The server dashboard uses the existing guild stats and public bot stats endpoints; chart values, moderation distribution and recent actions come from those responses. Unavailable metrics are not fabricated. The old owner-only route filtering and all module destinations remain in place.

The authenticated QA fixture uses synthetic data and does not contact Discord or production; it checks all three viewport sizes and verifies artwork responses, the server metric, chart, sidebar navigation, and existing module behavior. Live authentication and real-data checks remain pending.


## Lunar task-workspace redesign (December 2026)

The approved lunar artwork, palette and navigation remain the visual foundation. This pass changes the task architecture rather than replacing the backend: focused workspaces for configuration, moderation, community operations, financial records, and owner administration; split editors and previews; step indicators reflecting actual wizard steps; compact mobile layouts; native interactive controls; and distinct reading surfaces for docs and Extras.

Workspace tabs keep panels mounted to preserve local drafts, while hidden panels are excluded from interaction. Keyboard navigation uses roving focus and manual activation (arrow keys, Home/End, Enter/Space). See the [WAI-ARIA tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/). This is not a claim of full WCAG conformance.

### Verification

- Frontend type-check, ESLint, theme guard, Vitest (201 tests) and Knip.
- Production Vite bundle tested in Chromium at 1440, 768 and 375 px with hermetic read-only API fixtures. Baseline covers login, privacy, documentation navigation, Extras, dashboard, guild dashboard, Atlas, AutoMod, Members, Support, Settings and Welcome.
- Extended smoke checks cover AntiRaid, HoneyPot, ModLogs, CustomCommands, KeywordTriggers, AuditLogs, Commands, Giveaways, CreateGiveaway, XP, Autorole, Tickets, Suggestions, ReactionRoles, Starboard, FreeGames, SetupWizard, Moderation, Assistant, Overview, Badges, FanArts, Economy, Coinflip, Owner and OwnerPanelAi, including visible task panels and horizontal overflow.
- Real issues discovered: mobile owner announcement actions and model configuration overflow. Fixed wrapping and workspace min-content sizing, then reran all three viewports.
- Run `node scripts/visual-qa.mjs` from apps/web after building, with Chromium installed for Playwright. Optional `VISUAL_QA_VIEWPORT=mobile|tablet|desktop` and `VISUAL_QA_ROUTE=/owner/panel-ai` select a viewport and an extended route. Baseline remains active.
- Fixtures do not prove live Discord OAuth, mutation success, provider connectivity, financial reconciliation, populated records for every module, or full visual/accessibility coverage. Additional fixtures cover the active music player, individual member and giveaway details, public entry editor, Terms, and individual documentation/Extras subpages. All three viewport runs completed successfully. Token login is development-only. No production changes were made by this pass.


### Populated owner directory regression

A production screenshot exposed overlapping controls in the owner server directory, despite the earlier empty-state and page-overflow checks. The prior viewport-based four-column action grid ignored the actual width available inside the sidebar and workspace. The directory now uses available-width columns, separates navigation and management, and gives action labels room to wrap. The fixture contains five guilds, long names, snowflake-shaped IDs and a blocked guild; it checks eight controls per card for containment and overlap and exercises filtering. Added a 1304 × 768 compact desktop viewport alongside desktop, tablet and mobile. The regression first failed against v3.25.0 before the fix. No development authentication changes or production mutations are required.

Web pull requests run a mobile browser check for navigation, keyboard focus, recovery and an empty guild history. The complete four-viewport fixture runs weekly and can be started with the **Panel regression** workflow. Run the PR slice locally with `VISUAL_QA_MODE=pr pnpm --filter @yuebot/web test:visual`; omit the variable for the full matrix.
