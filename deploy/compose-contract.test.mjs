import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'

for (const registry of ['ghcr', 'dockerhub']) {
  for (const database of ['external', 'internal']) {
    const file = `docker-compose.${registry}.${database}-db.yml`
    test(`${file} publishes nginx and keeps the direct API binding private`, () => {
      // Render only the public example and controlled overrides, never a local .env.
      const binary = process.env.YUE_COMPOSE_BINARY || 'docker'
      const prefix = process.env.YUE_COMPOSE_BINARY ? [] : ['compose']
      const config = JSON.parse(execFileSync(binary, [
        ...prefix, '--env-file', '.env.docker.example', '-f', file, 'config', '--format', 'json',
      ], { encoding: 'utf8', env: {
        PATH: process.env.PATH, HOME: process.env.HOME, HOST_WEB_PORT: '18080', HOST_API_PORT: '13000',
      } }))
      const ports = config.services.yuebot.ports
      assert.ok(ports.some(port => port.target === 8080 && String(port.published) === '18080'))
      assert.ok(ports.some(port => port.target === 3000 && String(port.published) === '13000' && port.host_ip === '127.0.0.1'))
    })
  }
}
