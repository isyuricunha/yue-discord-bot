# Deploying Yue

How to run the published image, which Compose variant to pick, every environment variable the containers read, and the gotchas that have actually bitten deployments.

## The image

Yue publishes one multi-architecture image (`linux/amd64` and `linux/arm64`) to two registries:

```bash
docker pull isyuricunha/yue-discord-bot:latest      # Docker Hub
docker pull ghcr.io/isyuricunha/yue-discord-bot:latest
```

Tags: `latest` tracks the newest main release; every semantic-release cut also publishes its matching `vX.Y.Z` tag, which is the safest pin for production and the rollback target.

## What runs inside the container

The image is built on `node:24-slim` and runs three processes under supervisord:

| Process | Program | Default port | Notes |
| --- | --- | --- | --- |
| Web panel | `nginx -g "daemon off;"` | 8080 | Serves the built React SPA, proxies `/api` |
| API | `node apps/api/dist/runtime.js` | 3000 (`API_PORT`) | Fastify; the container `HEALTHCHECK` hits `/ready` here |
| Bot | `node apps/bot/dist/runtime.js` | internal 3100 | Skips itself (sleeps) when `ENABLE_BOT=false` |

The `docker-entrypoint.sh` script requires `DATABASE_URL` (hard exit without it), waits for PostgreSQL to accept TCP connections, applies migrations with `prisma migrate deploy` (10 retries), runs `inject-env.sh` to expose `VITE_API_URL` and `VITE_DISCORD_CLIENT_ID` to the SPA through `/env.js`, and then hands over to supervisord. Migrations are replay-safe: CI replays the full set on an empty PostgreSQL database and fails on any schema drift, so a plain `migrate deploy` at container start is the supported update path.

`nginx.conf` (inside the image) serves the SPA on 8080, proxies `/api` to `localhost:3000`, and has a dedicated `^~ /api/partner/vai-brasil/` location proxying to `127.0.0.1:59341`. With a single API process you can only satisfy one of those two ports at a time: leave `API_PORT` at 3000 for the dashboard flow, or set `API_PORT=59341` when you need the partner routes and align your proxying accordingly.

## Compose variants

| File | Image | Database | Intended use |
| --- | --- | --- | --- |
| `docker-compose.dockerhub.internal-db.yml` | Docker Hub | Internal `postgres:16-alpine` + `redis:7-alpine` | Self-contained production start |
| `docker-compose.ghcr.internal-db.yml` | GHCR | Internal `postgres:16-alpine` + `redis:7-alpine` | Same, pulling from GHCR |
| `docker-compose.dockerhub.external-db.yml` | Docker Hub | Bring your own PostgreSQL | You already run PostgreSQL |
| `docker-compose.ghcr.external-db.yml` | GHCR | Bring your own PostgreSQL | Same, pulling from GHCR |
| `docker-compose.example.yml` | `yuebot:local` | Internal | Local development flavor; forwards the whole `.env.docker` via `env_file` |

The internal-db variants create PostgreSQL and Redis with health checks and persistent volumes. Both internal-db and external-db variants map the panel to `${HOST_WEB_PORT:-80}:8080`.

### Required variables per variant

- All variants: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, `JWT_SECRET`, `INTERNAL_API_SECRET`, `CORS_ORIGINS`, `WEB_URL` are required-if-unset at deploy time.
- External-db variants additionally require `DATABASE_URL` pointing at your PostgreSQL instance. Redis is optional there.
- Internal-db variants additionally require `POSTGRES_PASSWORD` and `REDIS_PASSWORD`.

## Environment reference

Names only below; values belong in your private `.env` and are never versioned.

### Core runtime (bot, `apps/bot/src/config.ts`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `DISCORD_TOKEN` or `DISCORD_BOT_TOKEN` | required | Bot token (either name) |
| `DISCORD_CLIENT_ID` | required | Application ID |
| `DATABASE_URL` | required | PostgreSQL connection string |
| `INTERNAL_API_SECRET` | required (32+ chars) | Shared secret for the API-to-bot internal API |
| `BOT_INTERNAL_PORT` | `3100` | Internal API listen port |
| `BOT_INTERNAL_BIND_HOST` / `BOT_INTERNAL_HOST` | `127.0.0.1` | Internal API bind host (either name) |
| `INTERNAL_API_MAX_BODY_BYTES` | `65536` (max 1 MiB) | Internal API body limit |
| `BOT_READINESS_HOST` | `127.0.0.1` | Readiness server bind |
| `BOT_READINESS_PORT` | internal port + 1 (capped at 65535) | Readiness server port |
| `NODE_ENV` | `development` | Runtime mode |
| `LOG_LEVEL` | `info` | Log level |
| `LOG_FORMAT` | `pretty` (`json` also supported) | Log output format |
| `RECONCILE_OFFLINE_GUILD_REMOVALS` | `false` | Opt-in deletion of records for guilds the bot left while offline; see below before enabling |
| `DISABLE_PRIVILEGED_INTENTS` | `false` | Run without privileged intents where possible |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection |
| `WEB_URL` | `http://localhost:5173` | Panel URL used by `/painel` and giveaway flows |

### Dashboard auth and CORS (API, `apps/api/src/config.ts`)

`API_PORT`/`PORT` (`3000`), `API_HOST`, `API_BODY_LIMIT`, `TRUST_PROXY`, `JWT_SECRET` (required, 32+ chars), `JWT_EXPIRES_IN`, `DISCORD_CLIENT_SECRET` (required), `DISCORD_REDIRECT_URI`, `CORS_ORIGINS`, `WEB_URL`/`FRONTEND_URL`, `COOKIE_SAMESITE`, `COOKIE_SECURE`, `COOKIE_DOMAIN`, `RATE_LIMIT_MAX`, `RATE_LIMIT_TIME_WINDOW`.

### API-to-bot bridge and caches

`INTERNAL_API_CACHE_TTL_MS`, `INTERNAL_API_CACHE_MAX_ENTRIES`, `API_BOT_STATS_CACHE_TTL_MS`, `API_BOT_STATS_CACHE_MAX_AGE_MS`.

### Redis tuning

`REDIS_PASSWORD` (used when the URL carries no credentials), `REDIS_CONNECT_TIMEOUT_MS` (`3000`), `REDIS_COMMAND_TIMEOUT_MS` (`3000`).

### AI assistants (optional; off without configuration)

- Discord assistant and panel assistant: `CUSTOM_PROVIDER_BASE_URL` + `CUSTOM_PROVIDER_API_KEY` (OpenAI-compatible provider; the base URL also enables the `/ask` command), `DISCORD_AI_SYSTEM_PROMPT_PATH`, `PANEL_AI_SYSTEM_PROMPT_PATH` (alias: `PANEL_AI_PROMPT_PATH`), `DISCORD_AI_CHAT_TIMEOUT_MS`, `PANEL_AI_CHAT_TIMEOUT_MS`, `CUSTOM_PROVIDER_MODEL_LIST_TIMEOUT_MS`.
- Conversation memory in Redis: `AI_CONTEXT_TTL_SECONDS` (`1800`), `AI_CONTEXT_MAX_MESSAGES` (`12`), `AI_CONTEXT_MAX_MESSAGE_CHARS` (`700`), `AI_CONTEXT_CONTINUATION_SECONDS` (`120`), `AI_CONTEXT_ACTIVITY_CACHE_MAX_KEYS` (`5000`), `AI_CONTEXT_REDIS_PREFIX` (`yue:ai:context`).

### AI moderation (optional)

`OPENAI_API_KEY`, `OPENAI_MODERATION_IMAGE_MAX_BYTES` (default 20 MiB, clamp 64 KiB to 50 MiB), `OPENAI_MODERATION_IMAGE_PAYLOAD_MAX_BYTES` (default 45 MiB, clamp 1 to 50 MiB).

### Music

`LAVALINK_NODES` (JSON array of node definitions), `LAVALINK_DISABLED_NODES`.

### LivePix payments (optional)

`LIVEPIX_ENABLED` (`false`), `LIVEPIX_CLIENT_ID`, `LIVEPIX_CLIENT_SECRET`, `LIVEPIX_OAUTH_REDIRECT_URI`, `LIVEPIX_WEBHOOK_URL`, `LIVEPIX_TOKEN_ENCRYPTION_KEY` (must decode to 32 bytes), `LIVEPIX_OWNER_GUILD_IDS`, `LIVEPIX_PAYMENT_RETURN_URL` or `LIVEPIX_RETURN_URL`.

### Shared Nobre bridge (optional)

`VB_SHARED_NOBRE_ENABLED`, `VB_SHARED_NOBRE_GUILD_ID`, `VB_SHARED_NOBRE_ROLE_ID`, `VB_SHARED_NOBRE_TOKEN` (40+ chars, shared with the portal), `VB_SHARED_NOBRE_ORIGIN` (HTTPS), `VB_SHARED_NOBRE_EXTERNAL_WORKER` (`1` routes reconciliation to the legacy sidecar units instead of the in-bot scheduler), `VB_SHARED_NOBRE_WORKER_ENABLED`, `VB_SHARED_NOBRE_LISTENER_ENABLED` (sidecars only), `VB_NOBRE_LIFETIME_ROLE_ID`, `VB_SITE_CHECKOUT_ENABLED`. The website side adds `VB_DISCORD_LINK_ENABLED`, `VB_DISCORD_CLIENT_ID`, `VB_DISCORD_CLIENT_SECRET`. Details in [SHARED-NOBRE-VAI-BRASIL.md](SHARED-NOBRE-VAI-BRASIL.md).

### Owner and reviewer lists (CSV of Discord user IDs)

`OWNER_USER_IDS`, `GLOBAL_XP_RESET_USER_IDS`, `BADGE_ADMIN_USER_IDS`, `FAN_ART_REVIEWER_USER_IDS`. Owner status is re-derived from `OWNER_USER_IDS` on every authenticated request, so removing an ID revokes access on the next request.

### Web panel

Build-time: `VITE_API_URL`, `VITE_DISCORD_CLIENT_ID` (overridden at runtime through `/env.js`), `VITE_DEV_API_PROXY` (development proxy only).

### Feature caches

`KEYWORD_TRIGGER_CACHE_TTL_MS` (`10000`), `CUSTOM_COMMAND_CACHE_TTL_MS` (`10000`), `SUGGESTION_CONFIG_CACHE_TTL_MS` (`10000`), `GAMERPOWER_CACHE_TTL_MS`, `BOT_STATS_CACHE_TTL_MS`, `BOT_STATS_CACHE_MAX_AGE_MS`.

### Test-only

`RUN_DATABASE_INTEGRATION=1` enables database integration tests.
`RUN_REDIS_INTEGRATION=1` enables real BullMQ tests and requires `REDIS_INTEGRATION_URL` pointing at an isolated loopback Redis instance. Never enable these flags against production. Tests create and delete fixtures and the queue integration removes its own unique queue namespace.

## Release verification

Use a clean checkout with no production environment file, credentials, or connected Discord gateway. Provision disposable PostgreSQL and Redis instances with loopback-only ports and unique test databases. Set `DATABASE_URL` and `REDIS_INTEGRATION_URL` to these instances before enabling the integration flags.

```bash
pnpm install --frozen-lockfile
pnpm --filter @yuebot/database exec prisma migrate deploy
pnpm --filter @yuebot/database exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
pnpm lint
pnpm type-check
pnpm test
pnpm build
pnpm knip
```

Verify zero failures and no skipped integration tests. CI runs PostgreSQL 16 and Redis 7.4; also validate against the actual deployment database major version. Check that the tested revision matches the intended commit. Local checks alone do not establish that the GitHub workflow, release, or multi-architecture image succeeded.

Before updating production:

- Review the diff and confirm the target revision, successful CI, release tag, and both platform manifests in Docker Hub and GHCR. Record the previous and new image digests, including the host's architecture-specific digest.
- Verify environment and bind mounts without exposing credentials. Keep a consistent database backup and validate its integrity and isolated restoration when migrations or sensitive state are involved. Never overwrite newer payments with an old backup as routine rollback.
- Validate the authorized test guild and authenticated panel in a real browser at mobile and desktop widths. Check theme contrast, navigation, forms, and accessibility.
- Exercise moderation authorization and its revoked-access path, goal publication/edit/pause, giveaway delivery, and support role reconciliation. Use synthetic fixtures or authorized test accounts; no real payments or paid provider calls are required by the automated suite.
- Keep the partner API compatible with the primary container and its networking. Verify gateway, readiness, dashboard, partner API, migrations, and sanitized logs after recreation.

### Runtime considerations

- Administrative authorization is refreshed against Discord across requests; monitor rate limits and latency rather than reusing stale positive permissions.
- Support reconciliation repairs active unsynchronized benefits without extending their validity or calling LivePix. Expiry audit and outbox creation are transactional. Role writes are not atomic with PostgreSQL; concurrent changes are recovered by reconciliation.
- Discord message nonces reduce duplicate sends within the platform's recent-message window, not indefinitely. Failed deliveries require diagnosis and controlled retry; do not blindly replay the entire outbox.
- The AniList queue migrates its legacy recurring tick to a native BullMQ job scheduler. Worker shutdown preserves shared recurrence. Historical jobs are not automatically purged.
- Global temporary-role items with no guild binding are rejected; newly purchased timed effects are individually activatable. Older stacked inventory and historical manual-role provenance require explicit review, not automatic destructive repair.
- Custom provider URLs reject credentials, query strings, fragments and redirects; JSON and streaming response bodies are bounded. Verify configured providers with authorized synthetic requests. Separating retrieved context from system instructions is defense in depth, not a guarantee against prompt injection.

Preserve the previous deployment image and document rollback conditions. A rollback may require reconciling scheduler metadata as well as restoring the previous runtime; inspect durable state before acting.

## LivePix payment webhooks

Apply the normal database migrations before serving webhooks. Failed payment verification or an active processing attempt returns HTTP 503 so LivePix can redeliver. Only terminal results are acknowledged as processed or duplicate. An expired claim can be taken over without allowing the old worker to overwrite the result. Deployment does not replay historical events; an operator must use the existing manual payment verification flow after LivePix's retry window ends.

## Guild removal and retention

In the owner panel, **Sincronizar** refreshes server metadata from Discord without deleting stored data. A missing server, lost access, network failure or timeout leaves the stored record intact. **Sair** remains a separate owner-only action that removes the bot from the Discord server. A confirmed removal event continues to apply the normal retention policy below.

An ordinary restart never deletes guild data based on a gateway cache. Confirmed live removal events still remove the guild. Temporary unavailability or a disconnect is not a departure. If the bot left while offline, its stored record is retained by default. To reconcile such departures, first confirm the application identity and review a restorable database backup. Explicitly setting `RECONCILE_OFFLINE_GUILD_REMOVALS=true` enables deletion (including cascading relations) only for guilds absent from a completed membership inventory and individually confirmed inaccessible. Failed inventory requests, unstable connections and unconfirmed candidates are not evidence of removal.

## Poll expiration and birthday calendars

Expiring an open poll closes voting in the database and queues the results notification and original-message edit independently. The Discord delivery worker retries temporary failures with backoff and stops retrying when a destination is definitively inaccessible. Already-closed polls from before this change are not replayed automatically. If rolling back, examine in-flight poll deliveries and recorded stage timestamps before starting the old scheduler; do not manually replay old notifications.

Poll deadlines are shown in the Discord viewer's locale and timezone. The birthday calendar and age calculations still use the bot process's local timezone consistently, not individual guild or viewer timezones. Choose the runtime timezone deliberately before migrating a deployment or changing its calendar boundary.

## Updating

```bash
docker compose -f <variant>.yml pull
docker compose -f <variant>.yml up -d
```

The entrypoint applies pending migrations before the processes start. Rollback: point the variant at the previous `vX.Y.Z` tag and recreate; migrations are forward-only, so roll back only to a tag whose migrations your database already satisfies.

If `pnpm db:migrate:safe` generates a migration and deployment fails, keep its SQL. Check `prisma migrate status` and inspect the affected database before resolving or retrying. A failed deployment can already have applied part of the migration.

## Known gotchas

- **`DATABASE_URL` and `POSTGRES_PASSWORD` are coupled in the internal-db variants.** The Compose default `DATABASE_URL` only matches the built-in default password. The moment you set `POSTGRES_PASSWORD`, update `DATABASE_URL` to the same password, or the API and bot fail to authenticate to the database.
- **LivePix is opt-in.** All published variants forward the eight `LIVEPIX_*` settings shown in `.env.docker.example`. Set the credentials, callback URLs and encryption key in your private environment before enabling payments.
- **The API port is published on the loopback interface** (`127.0.0.1:${HOST_API_PORT:-3000}:3000`) on purpose: the API is meant to be reached through the panel's nginx same-origin proxy, not directly from the network.

### Local image smoke check

Build a disposable tag from the candidate commit, then run
`bash deploy/smoke-image.sh <local-image:tag>` on that architecture with
Docker Compose v2 and Node installed. It creates a private, uniquely named
network and disposable PostgreSQL/Redis instances; it starts the packaged
entrypoint, runs migrations, and checks API readiness, web assets and runtime
configuration. No ports are published and the Discord gateway and LivePix are
disabled. Pull the dependency images in advance on offline hosts. Only that
smoke project's containers, network and volumes are removed. A passing smoke
test is not a live Discord, release, or production deployment test.

Giveaway list/detail API reads are bounded: `limit` defaults to 25 and accepts
1–100. For a guild list, pass its returned `nextCursor` as `cursor`. Details
return eligible participant and winner totals in `giveaway._count`; advance
each list separately using `entryCursor` / `winnerCursor` from its respective
`entryNextCursor` / `winnerNextCursor`. A null cursor ends that collection.
Cursors are opaque, not page numbers. Export endpoints are unchanged.
