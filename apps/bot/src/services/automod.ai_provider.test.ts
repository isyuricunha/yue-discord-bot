import test from 'node:test'
import assert from 'node:assert/strict'

import { should_run_ai_moderation } from './automod.ai_provider'

function with_env(env: { openai?: string }, run: () => void) {
  const openai_backup = process.env.OPENAI_API_KEY
  try {
    if (env.openai === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = env.openai
    run()
  } finally {
    if (openai_backup === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = openai_backup
  }
}

test('should_run_ai_moderation: true with a usable OpenAI key', () => {
  with_env({ openai: 'k' }, () => {
    assert.equal(should_run_ai_moderation(), true)
  })
})

test('should_run_ai_moderation: false without a key', () => {
  with_env({ openai: undefined }, () => {
    assert.equal(should_run_ai_moderation(), false)
  })
})

test('should_run_ai_moderation: whitespace-only key counts as missing, matching the API', () => {
  with_env({ openai: '   ' }, () => {
    assert.equal(should_run_ai_moderation(), false)
  })
})
