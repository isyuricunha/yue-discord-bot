import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cursorPage } from './cursor_page'

test('lookahead pagination returns every row exactly once with skip: 1', () => {
  const rows = Array.from({ length: 7 }, (_, i) => ({ id: String(i) }))
  const seen: string[] = []
  let cursor: string | null = null
  do {
    const start: number = cursor === null ? 0 : rows.findIndex(row => row.id === cursor) + 1
    const result = cursorPage(rows.slice(start, start + 3), 2)
    seen.push(...result.page.map(row => row.id))
    cursor = result.nextCursor
  } while (cursor !== null)
  assert.deepEqual(seen, rows.map(row => row.id))
})

test('empty and exactly full pages terminate without a false next cursor', () => {
  assert.deepEqual(cursorPage([], 2), { page: [], nextCursor: null })
  const rows = [{ id: 'a' }, { id: 'b' }]
  assert.deepEqual(cursorPage(rows, 2), { page: rows, nextCursor: null })
})
