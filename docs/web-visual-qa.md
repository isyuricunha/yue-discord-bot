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

## Unsaved changes

The AutoMod, Anti-Raid, HoneyPot and Moderation settings editors protect dirty
drafts while you stay in the panel. Following a link, switching servers or using
browser Back/Forward to leave the editor asks whether to discard the draft.
Continuing to edit (or pressing Escape) keeps the draft and the current route;
discarding continues the original navigation without saving. A same-page tab,
query string, or fragment does not discard the mounted editor or require a prompt.
After a successful save or when nothing changed, navigate normally. If a save
is still pending, the editor waits for the outcome before proceeding instead
of offering to discard a request already sent. Refreshing
or closing a dirty document uses the browser's native unsaved-changes prompt
when available; browsers control its wording and may require prior interaction.
The offline browser suite exercises link and history cancellation, a canceled
reload, persistence after saving, and leaving without saving.

A reconnect or a retry refreshes settings from the server without replacing
locally edited fields. Untouched fields follow the latest server response;
saving sends only edited fields and uses the saved response as the new baseline.
If the server already matches a local edit, that field is no longer pending.
The browser fixtures cover reconnection with pending edits, rejection followed
by a successful save, and entering a different guild without the prior draft.
