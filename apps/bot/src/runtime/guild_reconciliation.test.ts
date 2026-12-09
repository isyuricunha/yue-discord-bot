import assert from 'node:assert/strict'
import test from 'node:test'
import { confirmedGuildRemovalEvent, reconcileGuildMembership } from './guild_reconciliation'

function fixture() {
  const removed: string[][] = []
  const cached = new Set<string>()
  const source = {
    listStored: async () => ['201', '202'],
    isCached: (id: string) => cached.has(id),
    listRemote: async (_after: string, _limit: number): Promise<string[]> => ['201'],
    confirmAbsent: async (_id: string) => true,
    isStable: () => true,
    remove: async (ids: string[]) => { removed.push(ids); return ids.length },
  }
  return { removed, cached, source }
}
test('startup is non-destructive by default, even if the gateway cache is empty', async () => {
  const { source, removed } = fixture()
  source.listStored = async () => { throw new Error('no queries expected') }
  assert.equal(await reconcileGuildMembership(false, source), 0)
  assert.deepEqual(removed, [])
})
test('only removes a confirmed departure after checking all membership pages', async () => {
  const { source, removed } = fixture()
  const cursors: string[] = []
  source.listRemote = async (after, limit) => {
    cursors.push(after); assert.equal(limit, 200)
    return after === '0' ? Array.from({ length: 200 }, (_, i) => String(i + 1)) : ['201']
  }
  assert.equal(await reconcileGuildMembership(true, source), 1)
  assert.deepEqual(cursors, ['0', '200'])
  assert.deepEqual(removed, [['202']])
})
test('a failed or repeating page does not authorize deletions', async () => {
  for (const repeated of [false, true]) {
    const { source, removed } = fixture()
    const page = Array.from({ length: 200 }, (_, i) => String(i + 1))
    source.listRemote = async after => {
      if (after === '0' || repeated) return page
      throw new Error('unavailable')
    }
    await assert.rejects(reconcileGuildMembership(true, source))
    assert.deepEqual(removed, [])
  }
})
test('a short inventory cannot remove a guild that the individual lookup still reaches', async () => {
  const { source, removed } = fixture()
  source.listRemote = async () => []
  source.confirmAbsent = async () => false
  assert.equal(await reconcileGuildMembership(true, source), 0)
  assert.deepEqual(removed, [])
})
test('a transient individual lookup error cancels the pending removal batch', async () => {
  const { source, removed } = fixture()
  source.listRemote = async () => []
  source.confirmAbsent = async id => { if (id === '202') throw new Error('temporary failure'); return true }
  await assert.rejects(reconcileGuildMembership(true, source))
  assert.deepEqual(removed, [])
})
test('a rejoin or gateway reconnect during verification keeps guild data', async () => {
  for (const reconnect of [false, true]) {
    const { source, removed, cached } = fixture()
    let stable = true
    source.isStable = () => stable
    source.confirmAbsent = async id => {
      if (reconnect) stable = false
      else cached.add(id)
      return true
    }
    assert.equal(await reconcileGuildMembership(true, source), 0)
    assert.deepEqual(removed, [])
  }
  assert.equal(confirmedGuildRemovalEvent(true, true), true)
  assert.equal(confirmedGuildRemovalEvent(true, false), false)
  assert.equal(confirmedGuildRemovalEvent(false, true), false)
})
