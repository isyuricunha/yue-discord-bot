import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { DiscordAPIError, PermissionFlagsBits, type Client } from 'discord.js'
import { supportService } from './support.service'
import { DiscordDeliveryScheduler } from '../discordDeliveryScheduler'

const enabled = process.env.RUN_DATABASE_INTEGRATION === '1'
type FulfillResult = { entitlementId: string; expiresAt: Date; alreadyFulfilled: boolean }
// Test the durable transaction after synthetic provider verification; no LivePix or Discord call.
const fulfill = (id: string, providerId: string) => (supportService as unknown as {
  fulfill_payment_once(id: string, providerId: string, created: null): Promise<FulfillResult>
}).fulfill_payment_once(id, providerId, null)

async function fixture(run: (guildId: string, payments: Array<{ id: string; providerId: string }>) => Promise<void>) {
  const guildId = 'support-test-' + randomUUID()
  await prisma.guild.create({ data: { id: guildId, name: 'Support test', ownerId: 'owner' } })
  try {
    const payments = await Promise.all(Array.from({ length: 8 }, async () => {
      const id = randomUUID()
      await prisma.supportPayment.create({ data: {
        id, guildId, userId: 'support-user', publicId: id,
        providerAccountId: 'test-account', livePixReference: id, planNameSnapshot: 'Test',
        amountCentsSnapshot: 100, durationDaysSnapshot: 30, roleIdSnapshot: 'support-role',
        status: 'PENDING',
      } })
      return { id, providerId: 'provider-' + id }
    }))
    await run(guildId, payments)
  } finally {
    await prisma.discordDelivery.deleteMany({ where: { guildId } })
    await prisma.guild.deleteMany({ where: { id: guildId } })
  }
}

test('parallel payments to the same entitlement preserve every purchased day and replay is idempotent', { skip: !enabled }, async () => {
  await fixture(async (guildId, payments) => {
    const before = Date.now()
    const results = await Promise.all(payments.flatMap(p => [fulfill(p.id,p.providerId),fulfill(p.id,p.providerId)]))
    const rows = await prisma.supportEntitlement.findMany({ where: { guildId } })
    assert.equal(rows.length, 1)
    assert.equal(results.filter(result => !result.alreadyFulfilled).length, payments.length)
    const expected = payments.length * 30 * 86400000
    const expiry = rows[0]!.expiresAt.getTime()
    assert.ok(expiry >= before + expected && expiry <= Date.now() + expected, 'every distinct payment must add its full duration')
    assert.equal(await prisma.supportPayment.count({ where: { guildId, status: 'FULFILLED' } }), payments.length)
    assert.equal(await prisma.supportAuditEvent.count({ where: { guildId, action: 'support.payment_fulfilled' } }), payments.length)
    assert.equal(await prisma.discordDelivery.count({ where: { guildId, kind: 'support_payment_dm' } }), payments.length)
  })
})

test('replay of a fulfilled payment with a missing entitlement fails closed', { skip: !enabled }, async () => {
  await fixture(async (guildId, payments) => {
    const p = payments[0]!
    await fulfill(p.id,p.providerId)
    await prisma.supportEntitlement.deleteMany({ where: { guildId } })
    await assert.rejects(fulfill(p.id,p.providerId), /já processado/)
    assert.equal(await prisma.supportEntitlement.count({ where: { guildId } }), 0)
    assert.equal(await prisma.supportAuditEvent.count({ where: { guildId, action: 'support.payment_fulfilled' } }), 1)
  })
})

test('retrying a fulfilled payment repairs failed role synchronization without granting additional days', { skip: !enabled }, async () => {
  await fixture(async (guildId, payments) => {
    const p = payments[0]!
    const granted = await fulfill(p.id,p.providerId)
    await prisma.supportPayment.update({ where: { id: p.id }, data: { roleSyncStatus: 'FAILED', failureCode: 'guild_not_found' } })
    let adds = 0
    const guild = {
      roles: { everyone: { id: guildId }, fetch: async () => ({ id: 'support-role', position: 1, managed: false }) },
      members: { fetch: async () => ({ roles: { add: async () => { adds++ } } }),
        fetchMe: async () => ({ permissions: { has: (permission: bigint) => permission === PermissionFlagsBits.ManageRoles }, roles: { highest: { position: 10 } } }) },
    }
    const client = { guilds: { fetch: async () => guild } } as unknown as Client
    const result = await supportService.verify_and_fulfill_payment(client,guildId,p.id)
    assert.equal(result.status,'already_fulfilled')
    assert.equal(adds,1)
    const payment = await prisma.supportPayment.findUniqueOrThrow({ where: { id: p.id } })
    assert.equal(payment.roleSyncStatus,'SYNCED')
    assert.equal(payment.failureCode,null)
    const entitlement = await prisma.supportEntitlement.findUniqueOrThrow({ where: { id: granted.entitlementId } })
    assert.equal(entitlement.expiresAt.getTime(),granted.expiresAt.getTime())
    await supportService.verify_and_fulfill_payment(client,guildId,p.id)
    assert.equal(adds,1)
    assert.equal(await prisma.supportAuditEvent.count({ where: { guildId, action: 'support.payment_fulfilled' } }),1)
  })
})

test('temporary member fetch failures never acknowledge role removal and active renewals are preserved', { skip: !enabled }, async () => {
  await fixture(async (guildId,payments) => {
    const p = payments[0]!
    const grant = await fulfill(p.id,p.providerId)
    let removals = 0
    let fail = true
    const client = { guilds: { fetch: async () => ({ members: { fetch: async () => {
      if (fail) throw Error('Discord temporarily unavailable')
      return { roles: { cache: { has: () => true }, remove: async () => { removals++ } } }
    } } }) } } as unknown as Client
    assert.equal((await supportService.remove_entitlement_role(client,grant.entitlementId)).status,'synced')
    assert.equal(removals,0)
    await prisma.supportEntitlement.update({ where: { id: grant.entitlementId }, data: { status: 'REVOKED' } })
    assert.equal((await supportService.remove_entitlement_role(client,grant.entitlementId)).status,'failed')
    assert.equal((await prisma.supportEntitlement.findUniqueOrThrow({ where: { id: grant.entitlementId } })).roleSyncStatus,'FAILED')
    fail = false
    assert.equal((await supportService.remove_entitlement_role(client,grant.entitlementId)).status,'removed')
    assert.equal(removals,1)
    assert.equal((await prisma.supportEntitlement.findUniqueOrThrow({ where: { id: grant.entitlementId } })).roleSyncStatus,'SYNCED')
  })
})

test('outbox expiration respects an active shared Nobre grant and transfers removal provenance', { skip: !enabled }, async () => {
  await fixture(async (guildId,payments) => {
    // The bridge config requires Discord snowflakes; use an independent numeric test guild.
    const sharedGuild = '300000000000000001'
    const sharedUser = '200000000000000001'
    const sharedRole = '400000000000000001'
    const variables = { VB_SHARED_NOBRE_ENABLED:'1',VB_SHARED_NOBRE_GUILD_ID:sharedGuild,VB_SHARED_NOBRE_ROLE_ID:sharedRole,
      VB_SHARED_NOBRE_TOKEN:'test-only-credential-'.repeat(3),VB_SHARED_NOBRE_ORIGIN:'https://example.invalid' }
    const before = Object.fromEntries(Object.keys(variables).map(key=>[key,process.env[key]]))
    Object.assign(process.env,variables)
    await prisma.guild.create({data:{id:sharedGuild,name:'Shared test',ownerId:'owner'}})
    try {
      const entitlement = await prisma.supportEntitlement.create({data:{guildId:sharedGuild,userId:sharedUser,roleId:sharedRole,status:'EXPIRED',startsAt:new Date(0),expiresAt:new Date(1000)}})
      await prisma.sharedNobreMirror.create({data:{guildId:sharedGuild,discordId:sharedUser,roleId:sharedRole,linked:true,expiresAt:new Date(Date.now()+86400000)}})
      let discordCalls=0
      const client={guilds:{fetch:async()=>{discordCalls++;throw Error('unexpected Discord call')}}} as unknown as Client
      const scheduler=new DiscordDeliveryScheduler(client) as unknown as {deliver_support_role_remove(row:{guildId:string;userId:string},payload:Record<string,unknown>):Promise<void>}
      await scheduler.deliver_support_role_remove({guildId:sharedGuild,userId:sharedUser},{entitlementId:entitlement.id,expiresAt:entitlement.expiresAt.toISOString()})
      assert.equal(discordCalls,0)
      assert.equal((await prisma.sharedNobreMirror.findUniqueOrThrow({where:{guildId_discordId:{guildId:sharedGuild,discordId:sharedUser}}})).roleManagedByBridge,true)
      assert.equal((await prisma.supportEntitlement.findUniqueOrThrow({where:{id:entitlement.id}})).roleSyncStatus,'SYNCED')
      // Keep the outer fixture referenced; it is isolated and never used by the bridge.
      assert.ok(guildId && payments.length)
    } finally {
      await prisma.sharedNobreMirror.deleteMany({where:{guildId:sharedGuild}})
      await prisma.guild.deleteMany({where:{id:sharedGuild}})
      for(const [key,value] of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value}
    }
  })
})

test('a previously recorded provider mismatch can never become a grant through a stale verification', { skip: !enabled }, async () => {
  await fixture(async (guildId,payments) => {
    const p=payments[0]!
    await prisma.supportPayment.update({where:{id:p.id},data:{status:'MISMATCH',mismatchCode:'reference_mismatch'}})
    await assert.rejects(fulfill(p.id,p.providerId),/dados divergentes/)
    assert.equal(await prisma.supportEntitlement.count({where:{guildId}}),0)
    assert.equal((await prisma.supportPayment.findUniqueOrThrow({where:{id:p.id}})).status,'MISMATCH')
    assert.equal(await prisma.discordDelivery.count({where:{guildId}}),0)
  })
})


test('reminder batch catches up after downtime but never queues expired benefits', { skip: !enabled }, async () => {
  await fixture(async (guildId,payments) => {
    await prisma.guildSupportConfig.create({data:{guildId,enabled:true,reminderEnabled:true,reminderDaysBefore:3}})
    const near = await fulfill(payments[0]!.id,payments[0]!.providerId)
    await prisma.supportEntitlement.update({where:{id:near.entitlementId},data:{expiresAt:new Date(Date.now()+3600000)}})
    const expired=await prisma.supportEntitlement.create({data:{guildId,userId:'expired-user',roleId:'role',status:'ACTIVE',startsAt:new Date(0),expiresAt:new Date(Date.now()-3600000)}})
    await supportService.run_reminder_batch({} as Client)
    await supportService.run_reminder_batch({} as Client)
    assert.equal(await prisma.discordDelivery.count({where:{guildId,kind:'support_reminder_dm'}}),1)
    assert.ok((await prisma.supportEntitlement.findUniqueOrThrow({where:{id:near.entitlementId}})).lastReminderAt)
    assert.equal((await prisma.supportEntitlement.findUniqueOrThrow({where:{id:expired.id}})).lastReminderAt,null)
  })
})


test('expiration reconciliation reopens old failed removals but not recent failures, and audits expiration once', { skip: !enabled }, async () => {
  await fixture(async (guildId,payments) => {
    const grant = await fulfill(payments[0]!.id,payments[0]!.providerId)
    await prisma.supportEntitlement.update({where:{id:grant.entitlementId},data:{startsAt:new Date(Date.now()-86400000),expiresAt:new Date(Date.now()-1000)}})
    await supportService.run_expiration_batch({} as Client)
    const where={guildId,kind:'support_role_remove'}
    const delivery=await prisma.discordDelivery.findFirstOrThrow({where})
    await prisma.discordDelivery.update({where:{id:delivery.id},data:{attempts:12,failedAt:new Date(),lastError:'test'}})
    await supportService.run_expiration_batch({} as Client)
    assert.equal((await prisma.discordDelivery.findUniqueOrThrow({where:{id:delivery.id}})).attempts,12)
    await prisma.discordDelivery.update({where:{id:delivery.id},data:{failedAt:new Date(Date.now()-7200000)}})
    await supportService.run_expiration_batch({} as Client)
    const reopened=await prisma.discordDelivery.findUniqueOrThrow({where:{id:delivery.id}})
    assert.equal(reopened.failedAt,null)
    assert.equal(reopened.attempts,0)
    assert.equal(await prisma.discordDelivery.count({where}),1)
    assert.equal(await prisma.supportAuditEvent.count({where:{guildId,action:'support.entitlement_expired'}}),1)
  })
})


test('concurrent expiration scans commit one audit event and one durable removal', {skip:!enabled},async()=>{
 await fixture(async(guildId,payments)=>{
  const grant=await fulfill(payments[0]!.id,payments[0]!.providerId)
  await prisma.supportEntitlement.update({where:{id:grant.entitlementId},data:{startsAt:new Date(0),expiresAt:new Date(1000)}})
  await Promise.all(Array.from({length:4},()=>supportService.run_expiration_batch({} as Client)))
  assert.equal(await prisma.supportAuditEvent.count({where:{guildId,action:'support.entitlement_expired'}}),1)
  assert.equal(await prisma.discordDelivery.count({where:{guildId,kind:'support_role_remove'}}),1)
  assert.equal((await prisma.supportEntitlement.findUniqueOrThrow({where:{id:grant.entitlementId}})).status,'EXPIRED')
 })
})


test('active unsynced paid benefits recover automatically after Discord outage without extending validity', {skip:!enabled},async()=>{
 await fixture(async(guildId,payments)=>{
  const grant=await fulfill(payments[0]!.id,payments[0]!.providerId)
  let adds=0
  const guild={
    roles:{everyone:{id:guildId},fetch:async()=>({id:'support-role',position:1,managed:false})},
    members:{fetch:async()=>({roles:{add:async()=>{adds++}}}),
      fetchMe:async()=>({permissions:{has:()=>true},roles:{highest:{position:10}}})}
  }
  const client={guilds:{fetch:async()=>guild}} as unknown as Client
  await Promise.all([supportService.run_role_reconciliation_batch(client),supportService.run_role_reconciliation_batch(client)])
  const entitlement=await prisma.supportEntitlement.findUniqueOrThrow({where:{id:grant.entitlementId}})
  assert.equal(adds,1)
  assert.equal(entitlement.roleSyncStatus,'SYNCED')
  assert.equal(entitlement.expiresAt.getTime(),grant.expiresAt.getTime())
  assert.equal(await prisma.supportPayment.count({where:{guildId,status:'FULFILLED',roleSyncStatus:'SYNCED'}}),1)
 })
})


test('role removal rechecks renewal after member lookup and leaves racing renewed benefits pending for repair', {skip:!enabled},async()=>{
 await fixture(async(guildId,payments)=>{
  const grant=await fulfill(payments[0]!.id,payments[0]!.providerId)
  const id=grant.entitlementId
  const expire=()=>prisma.supportEntitlement.update({where:{id},data:{status:'EXPIRED',startsAt:new Date(0),expiresAt:new Date(1000)}})
  await expire()
  let removals=0,renewDuringFetch=true
  const client={guilds:{fetch:async()=>({members:{fetch:async()=>{
    if(renewDuringFetch)await fulfill(payments[1]!.id,payments[1]!.providerId)
    return {roles:{cache:{has:()=>true},remove:async()=>{
      removals++
      await fulfill(payments[2]!.id,payments[2]!.providerId)
      await prisma.supportEntitlement.update({where:{id},data:{roleSyncStatus:'SYNCED'}})
    }}}
  }}})}} as unknown as Client
  assert.equal((await supportService.remove_entitlement_role(client,id)).status,'failed')
  assert.equal(removals,0)
  await expire()
  renewDuringFetch=false
  assert.equal((await supportService.remove_entitlement_role(client,id)).status,'failed')
  assert.equal(removals,1)
  const saved=await prisma.supportEntitlement.findUniqueOrThrow({where:{id}})
  assert.equal(saved.status,'ACTIVE')
  assert.equal(saved.roleSyncStatus,'PENDING')
  assert.equal(saved.lastRoleSyncAt,null)
 })
})


test('a reminder scan cannot claim a different renewal expiry from its original snapshot', {skip:!enabled},async()=>{
 await fixture(async(guildId,payments)=>{
  await prisma.guildSupportConfig.create({data:{guildId,enabled:true,reminderEnabled:true,reminderDaysBefore:3}})
  const grant=await fulfill(payments[0]!.id,payments[0]!.providerId)
  const first=new Date(Date.now()+3600000),second=new Date(Date.now()+7200000)
  await prisma.supportEntitlement.update({where:{id:grant.entitlementId},data:{expiresAt:first}})
  const original=prisma.supportEntitlement.findMany
  const snapshot=await original.call(prisma.supportEntitlement,{where:{id:grant.entitlementId}})
  try{
   ;(prisma.supportEntitlement as any).findMany=async()=>{
     await prisma.supportEntitlement.update({where:{id:grant.entitlementId},data:{expiresAt:second}})
     return snapshot
   }
   await supportService.run_reminder_batch({} as Client)
   assert.equal((await prisma.supportEntitlement.findUniqueOrThrow({where:{id:grant.entitlementId}})).lastReminderAt,null)
   assert.equal(await prisma.discordDelivery.count({where:{guildId,kind:'support_reminder_dm'}}),0)
  }finally{prisma.supportEntitlement.findMany=original}
  await supportService.run_reminder_batch({} as Client)
  const row=await prisma.discordDelivery.findFirstOrThrow({where:{guildId,kind:'support_reminder_dm'}})
  assert.equal((row.payload as {expiresAt:string}).expiresAt,second.toISOString())
 })
})


test('support deliveries validate recipient scope and ignore expired confirmations or obsolete removal snapshots', {skip:!enabled},async()=>{
 await fixture(async(guildId,payments)=>{
  const grant=await fulfill(payments[0]!.id,payments[0]!.providerId)
  const id=grant.entitlementId
  let calls=0
  const scheduler=new DiscordDeliveryScheduler({guilds:{fetch:async()=>{calls++;throw Error('unexpected Discord call')}}} as unknown as Client) as any
  const row={id:'delivery',guildId,userId:'support-user',kind:'support_payment_dm',payload:{entitlementId:id,expiresAt:grant.expiresAt.toISOString()}}
  await assert.rejects(scheduler.deliver({...row,userId:'other'}),/scope_mismatch/)
  await assert.rejects(scheduler.deliver({...row,guildId:'other',kind:'support_reminder_dm'}),/scope_mismatch/)
  await assert.rejects(scheduler.deliver({...row,guildId:'other',kind:'support_role_remove'}),/scope_mismatch/)
  await prisma.supportEntitlement.update({where:{id},data:{startsAt:new Date(0),expiresAt:new Date(1000),roleSyncStatus:'SYNCED'}})
  await scheduler.deliver(row)
  await scheduler.deliver({...row,kind:'support_role_remove'})
  assert.equal(calls,0)
 })
})


test('role grant refuses a revoked snapshot after Discord lookup and does not acknowledge a changed benefit', {skip:!enabled},async()=>{
 await fixture(async(guildId,payments)=>{
  const grant=await fulfill(payments[0]!.id,payments[0]!.providerId)
  const id=grant.entitlementId
  let adds=0, revokeBeforeAdd=true
  const revoke=()=>prisma.supportEntitlement.update({where:{id},data:{status:'REVOKED',revokedAt:new Date(),roleSyncStatus:'PENDING'}})
  const guild={
   roles:{everyone:{id:guildId},fetch:async()=>({id:'support-role',position:1,managed:false})},
   members:{fetch:async()=>{
    if(revokeBeforeAdd)await revoke()
    return {roles:{add:async()=>{adds++;await revoke()}}}
   },fetchMe:async()=>({permissions:{has:()=>true},roles:{highest:{position:10}}})}
  }
  const client={guilds:{fetch:async()=>guild}} as unknown as Client
  assert.equal((await supportService.sync_entitlement_role(client,id)).status,'failed')
  assert.equal(adds,0)
  await prisma.supportEntitlement.update({where:{id},data:{status:'ACTIVE',revokedAt:null}})
  revokeBeforeAdd=false
  assert.equal((await supportService.sync_entitlement_role(client,id)).status,'failed')
  assert.equal(adds,1)
  const saved=await prisma.supportEntitlement.findUniqueOrThrow({where:{id}})
  assert.equal(saved.status,'REVOKED')
  assert.equal(saved.roleSyncStatus,'PENDING')
  assert.equal(await prisma.supportPayment.count({where:{guildId,status:'FULFILLED',roleSyncStatus:'SYNCED'}}),0)
 })
})


test('a previously delivered removal can be rearmed when a racing grant leaves an inactive benefit unsynced', {skip:!enabled},async()=>{
 await fixture(async(guildId,payments)=>{
  const grant=await fulfill(payments[0]!.id,payments[0]!.providerId)
  const id=grant.entitlementId
  await prisma.supportEntitlement.update({where:{id},data:{startsAt:new Date(0),expiresAt:new Date(1000)}})
  await supportService.run_expiration_batch({} as Client)
  const where={guildId,kind:'support_role_remove'}
  const delivery=await prisma.discordDelivery.findFirstOrThrow({where})
  await prisma.discordDelivery.update({where:{id:delivery.id},data:{deliveredAt:new Date(),attempts:1}})
  await prisma.supportEntitlement.update({where:{id},data:{roleSyncStatus:'SYNCED'}})
  await supportService.run_expiration_batch({} as Client)
  assert.ok((await prisma.discordDelivery.findUniqueOrThrow({where:{id:delivery.id}})).deliveredAt)
  await prisma.supportEntitlement.update({where:{id},data:{roleSyncStatus:'PENDING'}})
  await Promise.all([supportService.run_expiration_batch({} as Client),supportService.run_expiration_batch({} as Client)])
  const saved=await prisma.discordDelivery.findUniqueOrThrow({where:{id:delivery.id}})
  assert.equal(saved.deliveredAt,null)
  assert.equal(saved.attempts,0)
  assert.equal(await prisma.discordDelivery.count({where}),1)
  assert.equal(await prisma.supportAuditEvent.count({where:{guildId,action:'support.entitlement_expired'}}),1)
 })
})


test('confirmed member absence cannot mark a concurrently renewed entitlement as synchronized', {skip:!enabled},async()=>{
 await fixture(async(guildId,payments)=>{
  const grant=await fulfill(payments[0]!.id,payments[0]!.providerId)
  const id=grant.entitlementId
  await prisma.supportEntitlement.update({where:{id},data:{status:'EXPIRED',startsAt:new Date(0),expiresAt:new Date(1000)}})
  const client={guilds:{fetch:async()=>({members:{fetch:async()=>{
    await fulfill(payments[1]!.id,payments[1]!.providerId)
    throw new DiscordAPIError({message:'Unknown Member',code:10007},10007,404,'GET','https://example.invalid',{})
  }}})}} as unknown as Client
  assert.equal((await supportService.remove_entitlement_role(client,id)).status,'failed')
  const saved=await prisma.supportEntitlement.findUniqueOrThrow({where:{id}})
  assert.equal(saved.guildId,guildId)
  assert.equal(saved.status,'ACTIVE')
  assert.equal(saved.roleSyncStatus,'PENDING')
 })
})
