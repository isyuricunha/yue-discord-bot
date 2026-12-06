import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'

const livePix = Object.fromEntries([
  'LIVEPIX_CLIENT_ID', 'LIVEPIX_CLIENT_SECRET', 'LIVEPIX_OAUTH_REDIRECT_URI',
  'LIVEPIX_WEBHOOK_URL', 'LIVEPIX_PAYMENT_RETURN_URL', 'LIVEPIX_TOKEN_ENCRYPTION_KEY',
  'LIVEPIX_OWNER_GUILD_IDS',
].map(key => [key, `example-${key}`]))

for (const registry of ['ghcr', 'dockerhub']) {
  for (const database of ['external', 'internal']) {
    const file = `docker-compose.${registry}.${database}-db.yml`
    test(`${file} preserves published ports and explicitly configured LivePix settings`, () => {
      // Render only the public example and controlled overrides, never a local .env.
      const binary = process.env.YUE_COMPOSE_BINARY || 'docker'
      const prefix = process.env.YUE_COMPOSE_BINARY ? [] : ['compose']
      const config = JSON.parse(execFileSync(binary, [
        ...prefix, '--env-file', '.env.docker.example', '-f', file, 'config', '--format', 'json',
      ], { encoding: 'utf8', env: {
        PATH: process.env.PATH, HOME: process.env.HOME, HOST_WEB_PORT: '18080', HOST_API_PORT: '13000',
        LIVEPIX_ENABLED: 'true', ...livePix,
      } }))
      const app = config.services.yuebot
      for (const [key, value] of Object.entries({ LIVEPIX_ENABLED: 'true', ...livePix })) {
        assert.equal(app.environment[key], value, `${file} must forward ${key}`)
      }
      const ports = app.ports
      assert.ok(ports.some(port => port.target === 8080 && String(port.published) === '18080'))
      assert.ok(ports.some(port => port.target === 3000 && String(port.published) === '13000' && port.host_ip === '127.0.0.1'))
    })
  }
}
