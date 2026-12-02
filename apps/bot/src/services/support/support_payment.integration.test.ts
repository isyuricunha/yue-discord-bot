import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { PermissionFlagsBits, type Client } from 'discord.js'
import { supportService } from './support.service'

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
