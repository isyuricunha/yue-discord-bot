# Populated web visual regression

The visual QA runner (`apps/web/scripts/visual-qa.mjs`) serves the built web application on an intercepted test origin and rejects external requests. No real Discord, payment provider or production writes are performed.

Run after building the web app, with Playwright Chromium available:

```sh
cd apps/web
node scripts/visual-qa.mjs
```

Use `VISUAL_QA_VIEWPORT=desktop|compact-desktop|tablet|mobile` to select one viewport. Unknown viewport names fail rather than passing with zero checks. The runner also supports a Chromium executable override.

Coverage includes populated guilds, roles, channels, members, moderation logs, XP, support records, tickets, suggestions, giveaways, commands, badges, fan art, economy, music and owner administration. All reachable workspace tabs in the fixture are selected. Explicitly mocked setup wizard writes and an announcement preview exercise those flows without publishing anything. Changing announcement inputs invalidates the existing preview and prevents sending it.

Regression checks include control text/card containment, page overflow, owner action overlap, Atlas pointer dismissal and keyboard focus restoration, visible wizard step and absence of raw Discord timestamp markup on the giveaway entry page. Unmatched API requests and page errors fail the run.

Validated 2026-12-05 in Chromium at 1440×900, 1304×768, 768×900 and 375×812: 111 audited states and 1,110 control checks per viewport, with zero reported geometry failures and unmatched API requests. These checks are not a full accessibility audit or a substitute for live integration tests. Evidence is retained in the LAB project audit directory (screenshots and layout reports), outside Git.
