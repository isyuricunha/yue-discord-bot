type position = { id: string; createdAt: Date }
const DEFAULT_LIMIT = 25

export function parseGiveawayLimit(value: unknown): number | null {
  if (value === undefined) return DEFAULT_LIMIT
  if (typeof value !== 'string' || !/^(?:[1-9]\d?|100)$/.test(value)) return null
  return Number(value)
}

// Store both sort keys so removing the anchor row does not break pagination.
export function parseGiveawayCursor(value: unknown): position | null | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > 256 || !/^[A-Za-z0-9_-]+$/.test(value)) return null
  const source = Buffer.from(value, 'base64url').toString('utf8')
  if (Buffer.from(source).toString('base64url') !== value) return null
  const [stamp, id, ...extra] = source.split('|')
  if (!stamp || !id || extra.length || !/^[\w-]{1,128}$/.test(id)) return null
  const createdAt = new Date(stamp)
  if (!Number.isFinite(createdAt.valueOf()) || createdAt.toISOString() !== stamp) return null
  return { id, createdAt }
}

export const giveawayPageOrder = [{ createdAt: 'desc' as const }, { id: 'desc' as const }]

export function afterGiveawayCursor(position: position | undefined, ascending = false) {
  if (!position) return {}
  const op = ascending ? 'gt' : 'lt'
  return { OR: [
    { createdAt: { [op]: position.createdAt } },
    { createdAt: position.createdAt, id: { [op]: position.id } },
  ] }
}

export function giveawayPage<T extends position>(rows: T[], limit: number) {
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  const nextCursor = rows.length > limit && last
    ? Buffer.from(last.createdAt.toISOString() + '|' + last.id).toString('base64url')
    : null
  return { page, nextCursor }
}
