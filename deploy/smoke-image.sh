#!/usr/bin/env bash
# Start the exact locally built image on its native platform. Never publish it.
set -euo pipefail
cd "$(dirname "$0")"
export SMOKE_IMAGE="${1:?Usage: smoke-image.sh <local-image:tag>}"
docker image inspect "$SMOKE_IMAGE" >/dev/null
project="yue-smoke-$(node -p 'require("node:crypto").randomBytes(8).toString("hex")')"
SMOKE_SECRET="$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')"
export SMOKE_SECRET
dc=(docker compose --project-name "$project" --file compose.smoke.yml)
trap '"${dc[@]}" down --volumes --timeout 8' EXIT
# Inspect status only; startup logs could contain sensitive runtime settings.
if ! "${dc[@]}" up --no-build -d --wait --wait-timeout 240; then
  "${dc[@]}" ps --all
  exit 1
fi
"${dc[@]}" exec -T app node --input-type=module <<'NODE'
import assert from 'node:assert/strict';
const response = await fetch('http://127.0.0.1:3000/ready', {signal: AbortSignal.timeout(5000)});
assert.equal(response.status, 200);
const {status, checks} = await response.json();
assert.equal(status, 'ready');
assert.equal(checks.database, 'ok');
assert.equal(checks.botClient, 'disabled');
const env = await (await fetch('http://127.0.0.1:8080/env.js', {signal: AbortSignal.timeout(5000)})).text();
assert.match(env, /"discordClientId":\s*"smoke-client"/);
NODE
"${dc[@]}" exec -T app node --input-type=module < check-web-assets.mjs
