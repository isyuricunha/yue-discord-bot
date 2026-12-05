import { randomInt } from 'node:crypto'

// Sample without replacement. Each participant is represented once, with a
// bounded integer weight rather than an array expanded by its multiplier.
export function draw_giveaway_winners<T extends {userId: string}>(
  entries: readonly T[], count: number,
  weight: (entry: T) => number = () => 1,
  draw: (max: number) => number = randomInt,
): T[] {
  const pool: {entry:T;weight:number}[] = []
  const seen = new Set<string>()
  for (const entry of entries) {
    if (seen.has(entry.userId)) continue
    seen.add(entry.userId)
    const raw = weight(entry)
    pool.push({entry,weight:Number.isSafeInteger(raw) && raw >= 1 && raw <= 100 ? raw : 1})
  }
  const winners:T[] = []
  const limit = Number.isSafeInteger(count) ? Math.max(0,Math.min(count,pool.length)) : 0
  let total = pool.reduce((sum,row)=>sum+row.weight,0)
  while (winners.length < limit) {
    let target = draw(total)
    let index = 0
    while (target >= pool[index]!.weight) {
      target -= pool[index]!.weight
      index++
    }
    const [selected] = pool.splice(index,1)
    winners.push(selected!.entry)
    total -= selected!.weight
  }
  return winners
}
