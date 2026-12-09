const PAGE_SIZE = 200

type Sources = {
  listStored: () => Promise<string[]>
  isCached: (id: string) => boolean
  listRemote: (after: string, limit: number) => Promise<string[]>
  confirmAbsent: (id: string) => Promise<boolean>
  isStable: () => boolean
  remove: (ids: string[]) => Promise<number>
}

// A gateway cache only identifies candidates. Never make a destructive decision
// until pagination completes and the guild-specific API confirms removal.
export async function reconcileGuildMembership(enabled: boolean, source: Sources): Promise<number> {
  if (!enabled || !source.isStable()) return 0
  const missing = new Set((await source.listStored()).filter(id => !source.isCached(id)))
  if (!missing.size) return 0

  let after = '0'
  while (missing.size) {
    if (!source.isStable()) return 0
    const page = await source.listRemote(after, PAGE_SIZE)
    if (page.length > PAGE_SIZE || new Set(page).size !== page.length ||
      page.some(id => !/^\d{1,20}$/.test(id) || BigInt(id) <= BigInt(after))) {
      throw new Error('Discord returned an invalid membership page; reconciliation skipped')
    }
    for (const id of page) missing.delete(id)
    if (page.length < PAGE_SIZE) break
    after = page.reduce((max, id) => BigInt(id) > BigInt(max) ? id : max, after)
  }

  const confirmed: string[] = []
  for (const id of missing) {
    if (!source.isStable()) return 0
    if (!source.isCached(id) && await source.confirmAbsent(id)) confirmed.push(id)
  }
  if (!source.isStable()) return 0
  const absent = confirmed.filter(id => !source.isCached(id))
  return absent.length ? source.remove(absent) : 0
}

export function confirmedGuildRemovalEvent(ready: boolean, available: boolean): boolean {
  return ready && available
}
