// The extra row indicates that another page exists; it must not be skipped.
export function cursorPage<T extends { id: string }>(rows: T[], limit: number) {
  const page = rows.slice(0, limit)
  return { page, nextCursor: rows.length > limit ? page.at(-1)?.id ?? null : null }
}
