import test from 'node:test'
import assert from 'node:assert/strict'

import { GamerPowerService, getGiveawayUrl, type GamerPowerGiveaway } from './gamerpower.service'

type http_get = <T>(
  url: string,
  options: { timeout: number; headers: { Accept: string } }
) => Promise<{ data: T }>

test('GamerPowerService.getAllGiveaways: does not send multiple types (avoids type=game,loot,...)', async () => {
  const calls: string[] = []

  const http_get: http_get = async <T>(url: string, _options) => {
    calls.push(url)
    return { data: [] as unknown as T }
  }

  const service = new GamerPowerService({ http_get })

  await service.getAllGiveaways({
    types: ['game', 'loot', 'beta'],
    sortBy: 'date',
  })

  assert.equal(calls.length, 1)
  const called = calls[0] ?? ''
  assert.ok(called.includes('/giveaways?'))
  assert.ok(called.includes('sort-by=date'))
  assert.ok(!called.includes('type='))
})

test('GamerPowerService.getAllGiveaways: includes single type when provided', async () => {
  const calls: string[] = []

  const http_get: http_get = async <T>(url: string, _options) => {
    calls.push(url)
    return { data: [] as unknown as T }
  }

  const service = new GamerPowerService({ http_get })

  await service.getAllGiveaways({
    types: ['game'],
    sortBy: 'date',
  })

  assert.equal(calls.length, 1)
  const called = calls[0] ?? ''
  assert.ok(called.includes('type=game'))
})

test('GamerPowerService.getAllGiveaways: falls back on 404 by retrying without type', async () => {
  const calls: string[] = []

  const http_get: http_get = async <T>(url: string, _options) => {
    calls.push(url)

    if (calls.length === 1) {
      const err: any = new Error('not found')
      err.isAxiosError = true
      err.response = { status: 404 }
      throw err
    }

    return { data: [{ id: 1 } as any] as unknown as T }
  }

  const service = new GamerPowerService({ http_get })

  const result = await service.getAllGiveaways({
    platforms: ['steam'],
    types: ['game'],
    sortBy: 'date',
  })

  assert.equal(result.length, 1)
  assert.ok(calls.length >= 2)

  const first = calls[0] ?? ''
  const second = calls[1] ?? ''
  assert.ok(first.includes('platform=steam'))
  assert.ok(first.includes('type=game'))
  assert.ok(second.includes('platform=steam'))
  assert.ok(!second.includes('type='))
})

test('GamerPowerService.getAllGiveaways: serves a fresh cached response without a second HTTP request', async () => {
  const calls: string[] = []
  const cached = [{ id: 123, title: 'Cached Giveaway' } as any]

  const http_get: http_get = async <T>(url: string, _options) => {
    calls.push(url)

    return { data: cached as unknown as T }
  }

  const service = new GamerPowerService({
    http_get,
    cache_ttl_ms: 60_000,
    max_attempts: 1,
  })

  const first = await service.getAllGiveaways({ sortBy: 'date' })
  const second = await service.getAllGiveaways({ sortBy: 'date' })

  assert.deepEqual(first, cached)
  assert.deepEqual(second, cached)
  assert.equal(calls.length, 1)
})

test('getGiveawayUrl prioritizes the documented claim URL then canonical GamerPower URL', () => {
  const giveaway = {
    open_giveaway_url: 'https://www.gamerpower.com/open/claim',
    gamerpower_url: 'https://www.gamerpower.com/claim',
  } as GamerPowerGiveaway

  assert.equal(getGiveawayUrl(giveaway), 'https://www.gamerpower.com/open/claim')

  giveaway.open_giveaway_url = undefined
  assert.equal(getGiveawayUrl(giveaway), 'https://www.gamerpower.com/claim')
})


test('concurrent identical GamerPower requests share one HTTP request and cache remains bounded', async()=>{
  let calls=0
  const http_get:http_get=async<T>()=>{calls++;await Promise.resolve();return {data:[] as unknown as T}}
  const service=new GamerPowerService({http_get,cache_ttl_ms:60000})
  await Promise.all(Array.from({length:30},()=>service.getAllGiveaways({sortBy:'date'})))
  assert.equal(calls,1)
  for(let i=0;i<150;i++)await service.getAllGiveaways({platforms:['test-'+i]})
  assert.equal((service as any).cache.size,128)
  assert.equal((service as any).inFlight.size,0)
})
