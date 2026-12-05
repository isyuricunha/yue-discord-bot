import test from 'node:test'
import assert from 'node:assert/strict'
import type { FastifyBaseLogger } from 'fastify'
import { is_guild_admin } from './bot_internal_api'

test('admin permission is not cached across requests and malformed responses fail closed', async () => {
  const log={info:()=>{},warn:()=>{},error:()=>{},debug:()=>{}} as unknown as FastifyBaseLogger
  const original=globalThis.fetch
  let allowed:unknown=true
  let calls=0
  globalThis.fetch=(async()=>{calls++;return new Response(JSON.stringify({isAdmin:allowed}))}) as typeof fetch
  try{
    assert.equal((await is_guild_admin('guild','user',log)).isAdmin,true)
    allowed=false
    assert.equal((await is_guild_admin('guild','user',log)).isAdmin,false)
    allowed='true'
    await assert.rejects(is_guild_admin('guild','user',log),/Invalid admin authorization response/)
    assert.equal(calls,3)
  }finally{globalThis.fetch=original}
})
