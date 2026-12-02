import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const migrationPath = resolve(
  process.cwd(),
  '../../packages/database/prisma/migrations/20261202020000_openai_compatible_runtime/migration.sql',
)

test('AI runtime migration invalidates old panel conversations even without a settings row', () => {
  const sql = readFileSync(migrationPath, 'utf8')

  assert.match(sql, /INSERT INTO "bot_settings"/)
  assert.match(sql, /VALUES \('global', CURRENT_TIMESTAMP, 2\)/)
  assert.match(sql, /ON CONFLICT \("id"\) DO UPDATE/)
  assert.match(sql, /"panelAiConversationVersion" = "bot_settings"\."panelAiConversationVersion" \+ 1/)
  assert.match(sql, /"updatedAt" = CURRENT_TIMESTAMP/)
})
