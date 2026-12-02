import test from 'node:test'
import assert from 'node:assert/strict'

import { openai_categories } from './automod.ai_categories'

test('openai_categories: shared taxonomy is non-empty and unique', () => {
  assert.ok(openai_categories.length > 0)
  assert.equal(new Set(openai_categories).size, openai_categories.length)
})

test('openai_categories: contains the core categories', () => {
  for (const category of ['sexual', 'self-harm', 'hate', 'violence', 'illicit'] as const) {
    assert.ok(
      (openai_categories as readonly string[]).includes(category),
      `missing category ${category}`
    )
  }
})
