import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { Client, DiscordAPIError, PermissionFlagsBits, RESTJSONErrorCodes, Routes } from 'discord.js'

import { start_internal_api } from './api'

async function with_server(run: (base_url: string, secret: string) => Promise<void>, override?: Client) {
  const secret = 's'.repeat(32)
  const client = override ?? ({
    guilds: { cache: new Map() },
    commands: new Map(),
    contextMenuCommands: new Map(),
  } as unknown as Client)
  const server = start_internal_api(client, {
    host: '127.0.0.1',
    port: 0,
    secret,
    maxBodyBytes: 64,
  })
  if (!server.listening) await once(server, 'listening')
  const address = server.address() as AddressInfo
  try {
    await run(`http://127.0.0.1:${address.port}`, secret)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
}

test('internal API rejects oversized authorized JSON with 413', async () => {
  await with_server(async (base, secret) => {
    const response = await fetch(`${base}/internal/profile`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'user', bio: 'x'.repeat(200) }),
    })
    assert.equal(response.status, 413)
    assert.deepEqual(await response.json(), { error: 'Request body too large' })
  })
})

test('internal API keeps malformed in-limit JSON as a 400 route error', async () => {
  await with_server(async (base, secret) => {
    const response = await fetch(`${base}/internal/profile`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: '{',
    })
    assert.equal(response.status, 400)
    assert.deepEqual(await response.json(), { error: 'Invalid body' })
  })
})

test('internal API authenticates before consuming an oversized body', async () => {
  await with_server(async (base) => {
    const response = await fetch(`${base}/internal/profile`, {
      method: 'POST',
      headers: { authorization: `Bearer wrong`, 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'user', bio: 'x'.repeat(200) }),
    })
    assert.equal(response.status, 401)
  })
})

test('internal stats return zeros before Discord is ready without calling Discord', async () => {
  const secret = 's'.repeat(32)
  let fetch_calls = 0
  const cache = Object.assign(new Map(), {
    map<T>(callback: (guild: unknown) => T) {
      return Array.from(this.values(), callback)
    },
  })
  const client = {
    guilds: {
      cache,
      fetch: async () => {
        fetch_calls += 1
        throw new Error('Discord is not ready')
      },
    },
    commands: new Map(),
    contextMenuCommands: new Map(),
  } as unknown as Client
  const server = start_internal_api(client, {
    host: '127.0.0.1',
    port: 0,
    secret,
    maxBodyBytes: 64,
  })
  if (!server.listening) await once(server, 'listening')
  const address = server.address() as AddressInfo

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/internal/stats`, {
      headers: { authorization: `Bearer ${secret}` },
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { servers: 0, users: 0 })
    assert.equal(fetch_calls, 0)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})


test('channel permission lookup is fresh, guild-scoped, and reports history and pin permissions independently', async () => {
  const credential = 'local-test-credential-not-used-in-production'
  const guildId = '300000000000000001'
  const channelId = '400000000000000001'
  let channelGuild = guildId
  let channelFetches = 0
  let memberFetches = 0
  const guild = {
    channels: { fetch: async (id: string, options: { force: boolean }) => {
      assert.equal(id, channelId)
      assert.equal(options.force, true)
      channelFetches++
      return {
        guildId: channelGuild,
        isTextBased: () => true,
        isDMBased: () => false,
        permissionsFor: () => ({ has: (flag: bigint) => [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory].includes(flag as typeof PermissionFlagsBits.ViewChannel) }),
      }
    } },
    members: { fetchMe: async (options: { force: boolean }) => {
      assert.equal(options.force, true)
      memberFetches++
      return { id: 'bot' }
    } },
  }
  const client = { guilds: { fetch: async (id: string) => { assert.equal(id,guildId); return guild } } } as unknown as Client
  const server = start_internal_api(client, { host: '127.0.0.1', port: 0, secret: credential, maxBodyBytes: 64 })
  if (!server.listening) await once(server, 'listening')
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/internal/guilds/${guildId}/channels/${channelId}/permissions/bot`
  try {
    const request = () => fetch(base, { headers: { authorization: `Bearer ${credential}` } })
    const response = await request()
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { permissions: { viewChannel: true, sendMessages: true, readMessageHistory: true, pinMessages: false, embedLinks: false } })
    channelGuild = '300000000000000002'
    assert.equal((await request()).status, 404)
    assert.equal(channelFetches, 2)
    assert.equal(memberFetches, 1)
  } finally {
    await new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve()))
  }
})


test('admin authorization refreshes guild, roles and member and propagates temporary Discord failures', async () => {
  const credential='local-test-credential-not-used-in-production'
  const guildId='300000000000000001', userId='200000000000000001'
  let allowed=true, failed=false, roleFetches=0, memberFetches=0
  const guild={
    roles:{fetch:async()=>{roleFetches++}},
    members:{fetch:async(options:{user:string;force:boolean})=>{
      assert.deepEqual(options,{user:userId,force:true})
      memberFetches++
      if(failed)throw Error('temporary failure')
      return {permissions:{has:()=>allowed}}
    }},
  }
  const client={guilds:{fetch:async(options:{guild:string;force:boolean})=>{
    assert.deepEqual(options,{guild:guildId,force:true});return guild
  }}} as unknown as Client
  const server=start_internal_api(client,{host:'127.0.0.1',port:0,secret:credential,maxBodyBytes:64})
  if(!server.listening)await once(server,'listening')
  const url=`http://127.0.0.1:${(server.address() as AddressInfo).port}/internal/guilds/${guildId}/permissions/admin/${userId}`
  const request=()=>fetch(url,{headers:{authorization:`Bearer ${credential}`}})
  try{
    assert.deepEqual(await (await request()).json(),{isAdmin:true})
    allowed=false
    assert.deepEqual(await (await request()).json(),{isAdmin:false})
    failed=true
    assert.equal((await request()).status,500)
    assert.equal(roleFetches,3)
    assert.equal(memberFetches,3)
  }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))}
})


test('panel moderation refuses a ban when target membership lookup fails temporarily',async()=>{
  const credential='synthetic-local-test-value'
  const guildId='300000000000000001', moderatorId='200000000000000001', userId='200000000000000002'
  let bans=0,lookups=0
  const guild={
    id:guildId,ownerId:'200000000000000003',
    roles:{fetch:async()=>{}},
    members:{
      fetch:async({user,force}:{user:string;force:boolean})=>{
        assert.equal(force,true)
        lookups++
        if(user===userId)throw Error('temporary lookup failure')
        return {id:moderatorId,user:{id:moderatorId},guild,permissions:{has:()=>true},roles:{highest:{comparePositionTo:()=>1}}}
      },
      fetchMe:async()=>({permissions:{has:()=>true}}),
      ban:async()=>{bans++},
    }
  }
  const client={user:{id:'bot'},guilds:{fetch:async()=>guild},users:{fetch:async()=>({id:userId})}} as unknown as Client
  const server=start_internal_api(client,{host:'127.0.0.1',port:0,secret:credential,maxBodyBytes:4096})
  if(!server.listening)await once(server,'listening')
  try{
    const url=`http://127.0.0.1:${(server.address() as AddressInfo).port}/internal/guilds/${guildId}/moderation/ban`
    const response=await fetch(url,{method:'POST',headers:{authorization:`Bearer ${credential}`,'content-type':'application/json'},body:JSON.stringify({userId,moderatorId,reason:'test'})})
    assert.equal(response.status,500)
    assert.equal(lookups,2)
    assert.equal(bans,0)
  }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))}
})

test('guild metadata uses the Discord REST response even without a gateway cache entry', async (t) => {
  const guildId = '300000000000000001'
  const ownerId = '300000000000000002'
  const client = new Client({ intents: [], shardCount: 1 })
  const get = t.mock.method(client.rest, 'get', async (route) => {
    assert.equal(route, Routes.guild(guildId))
    // Discord Get Guild does not include gateway-only channel data.
    return { id: guildId, name: 'Fresh name', icon: null, owner_id: ownerId, system_channel_id: null }
  })
  await with_server(async (base, secret) => {
    const response = await fetch(`${base}/internal/guilds/${guildId}/info`, {
      headers: { authorization: `Bearer ${secret}` },
    })
    assert.equal(response.status, 200)
    const body = await response.json() as { guild: { name: string; ownerId: string } }
    assert.equal(body.guild.name, 'Fresh name')
    assert.equal(body.guild.ownerId, ownerId)
    assert.equal(get.mock.callCount(), 1)
    assert.equal(client.guilds.cache.has(guildId), false)
  }, client)
})

test('guild info and leave distinguish Discord absence, access and temporary errors', async (t) => {
  const guildId = '300000000000000001'
  const client = new Client({ intents: [], shardCount: 1 })
  const rejection = (code: number, status: number) =>
    new DiscordAPIError({ code, message: 'Private upstream details' }, code, status, 'GET',
      'https://discord.com/api/guilds/example', { files: [], body: undefined })
  let error: Error = rejection(RESTJSONErrorCodes.UnknownGuild, 404)
  t.mock.method(client.rest, 'get', async () => { throw error })
  const leave = t.mock.method(client.rest, 'delete', async () => { throw new Error('unexpected removal') })

  await with_server(async (base, secret) => {
    for (const [failure, expected] of [
      [error, 404],
      [rejection(RESTJSONErrorCodes.MissingAccess, 403), 403],
      [rejection(0, 404), 503],
      [new Error('network unavailable'), 503],
      [new DOMException('request timed out', 'TimeoutError'), 503],
    ] as const) {
      error = failure
      for (const [method, path] of [['GET', 'info'], ['POST', 'leave']] as const) {
        const response = await fetch(`${base}/internal/guilds/${guildId}/${path}`, {
          method, headers: { authorization: `Bearer ${secret}` },
        })
        assert.equal(response.status, expected, `${method} ${path}: ${failure.name}`)
        assert.doesNotMatch(JSON.stringify(await response.json()), /private upstream|network unavailable|request timed out/i)
      }
    }
    assert.equal(leave.mock.callCount(), 0)
  }, client)
})

test('the explicit internal leave still calls the Discord leave operation once', async (t) => {
  const guildId = '300000000000000001'
  const client = new Client({ intents: [], shardCount: 1 })
  Object.assign(client, { user: { id: '300000000000000003' } })
  t.mock.method(client.rest, 'get', async () => ({
    id: guildId, name: 'Server', icon: null, owner_id: '300000000000000002',
  }))
  const leave = t.mock.method(client.rest, 'delete', async (route) => {
    assert.equal(route, Routes.userGuild(guildId))
    return undefined
  })
  await with_server(async (base, secret) => {
    const response = await fetch(`${base}/internal/guilds/${guildId}/leave`, {
      method: 'POST', headers: { authorization: `Bearer ${secret}` },
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { success: true })
    assert.equal(leave.mock.callCount(), 1)
  }, client)
})
