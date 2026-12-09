import test from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'

import { prisma } from '@yuebot/database'
import { randomUUID } from 'node:crypto'

import { createLivePixRoutes } from './livepix.routes'

type livepix_db = {
  livePixWebhookEvent: {
    create: (args: any) => Promise<any>
    updateMany: (args: any) => Promise<any>
  }
  supportPayment: {
    findUnique: (args: any) => Promise<any>
  }
}

function make_db(overrides: { payment?: unknown } = {}) {
  const calls = { create: 0, update: 0 }

  const db: livepix_db = {
    livePixWebhookEvent: {
      create: async () => {
        calls.create += 1
        return { id: 'event-1' }
      },
      updateMany: async () => {
        calls.update += 1
        return { count: 1 }
      },
    },
    supportPayment: {
      findUnique: async () => overrides.payment ?? null,
    },
  }

  return { db, calls }
}

type dependencies = NonNullable<Parameters<typeof createLivePixRoutes>[0]>

const fulfilled = { success: true, status: 'fulfilled', message: 'ok' } as const

function test_app(
  db: dependencies['db'],
  verify: dependencies['verifyAndFulfillSupportPayment'],
) {
  const app = Fastify()
  app.register(
    createLivePixRoutes({
      config: {
        livePix: {
          enabled: true,
          clientId: 'expected-client',
          clientSecret: 'secret',
          oauthRedirectUri: 'https://example.test/oauth/callback',
          webhookUrl: 'https://example.test/api/livepix/webhook',
          tokenEncryptionKey: 'a'.repeat(32),
          ownerGuildIds: [],
        },
        web: { url: 'https://example.test' },
      },
      handleLivePixOAuthCallback: async () => { throw new Error('unused') },
      db,
      verifyAndFulfillSupportPayment: verify,
    }),
    { prefix: '/api' }
  )
  return app
}

function send_webhook(app: ReturnType<typeof test_app>, reference: string | null, resourceType = 'payment', event = 'new') {
  const resource: Record<string, unknown> = { type: resourceType, id: `provider-${reference}` }
  if (reference !== null) resource.reference = reference
  return app.inject({
    method: 'POST',
    url: '/api/livepix/webhook',
    payload: { clientId: 'expected-client', userId: 'test-owner', event, resource },
  })
}

async function inject_webhook(db: livepix_db, reference: string | null, resourceType = 'payment', event = 'new') {
  const app = test_app(db as unknown as dependencies['db'], async () => fulfilled)
  try {
    return await send_webhook(app, reference, resourceType, event)
  } finally {
    await app.close()
  }
}

test('forged webhook with an unknown reference is ignored without persisting anything (audit finding API-001)', async () => {
  const { db, calls } = make_db({ payment: null })

  const response = await inject_webhook(db, 'forged-reference')

  assert.equal(response.statusCode, 200)
  assert.equal(response.json().ignored, true)
  assert.equal(calls.create, 0, 'forged events must not be persisted')
  assert.equal(calls.update, 0)
})

test('non-payment resources are ignored without persisting anything (audit finding API-001)', async () => {
  const { db, calls } = make_db({ payment: null })

  const response = await inject_webhook(db, null, 'subscription')

  assert.equal(response.statusCode, 200)
  assert.equal(response.json().ignored, true)
  assert.equal(calls.create, 0)
  assert.equal(calls.update, 0)
})

test('webhooks tied to a real payment reference are persisted once and fulfilled', async () => {
  const { db, calls } = make_db({
    payment: { id: 'payment-1', guildId: 'guild-1' },
  })

  const response = await inject_webhook(db, 'known-reference')

  assert.equal(response.statusCode, 200)
  assert.equal(response.json().status, 'fulfilled')
  assert.equal(calls.create, 1)
  assert.equal(calls.update, 1)
})

test('unsupported payment events are ignored even for a known reference', async () => {
  const { db, calls } = make_db({ payment: { id: 'test-payment', guildId: 'test-guild' } })
  const response = await inject_webhook(db, 'known-reference', 'payment', 'example.other')
  assert.deepEqual(response.json(), { success: true, ignored: true })
  assert.equal(calls.create, 0)
})

const using_database = process.env.RUN_DATABASE_INTEGRATION === '1'

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}

async function payment_fixture(run: (payment: { id: string; guildId: string }) => Promise<void>) {
  const id = randomUUID()
  const guildId = `livepix-webhook-test-${id}`
  await prisma.guild.create({ data: { id: guildId, name: 'Webhook test', ownerId: 'test-owner' } })
  try {
    await prisma.supportPayment.create({
      data: {
        id, guildId, userId: 'test-user', publicId: id, providerAccountId: 'test-account',
        livePixReference: id, planNameSnapshot: 'Test', amountCentsSnapshot: 100,
        durationDaysSnapshot: 30, roleIdSnapshot: 'test-role', status: 'PENDING',
      },
    })
    await run({ id, guildId })
  } finally {
    await prisma.livePixWebhookEvent.deleteMany({ where: { guildId } })
    await prisma.guild.delete({ where: { id: guildId } })
  }
}

test('valid payment deliveries are retried after database-persisted temporary outcomes and deduped once fulfilled',
  { skip: !using_database }, async () => {
    await payment_fixture(async ({ id, guildId }) => {
      let attempts = 0
      const app = test_app(prisma, async (payment) => {
        assert.deepEqual(payment, { guildId, paymentId: id })
        attempts += 1
        if (attempts === 1) throw new Error('synthetic connectivity failure')
        if (attempts === 2) return { ...fulfilled, status: 'pending' }
        if (attempts === 3) return { ...fulfilled, status: 'connection_error' }
        if (attempts === 4) return { ...fulfilled, status: 'role_sync_failed' }
        return fulfilled
      })
      try {
        for (let attempt = 0; attempt < 4; attempt++) {
          assert.equal((await send_webhook(app, id)).statusCode, 503)
          const rows = await prisma.livePixWebhookEvent.findMany({ where: { guildId } })
          assert.equal(rows.length, 1)
          assert.equal(rows[0]?.status, 'RETRYABLE_FAILURE')
          assert.equal(rows[0]?.processedAt, null)
        }
        assert.equal((await send_webhook(app, id)).json().status, 'fulfilled')
        assert.deepEqual((await send_webhook(app, id)).json(), { success: true, duplicate: true })
        assert.equal(attempts, 5)
      } finally {
        await app.close()
      }
    })
  })

test('concurrent payment redelivery does not verify twice or ACK work that is in progress',
  { skip: !using_database, timeout: 10_000 }, async () => {
    await payment_fixture(async ({ id, guildId }) => {
      const started = deferred()
      const release = deferred()
      let attempts = 0
      const app = test_app(prisma, async () => {
        attempts += 1
        started.resolve()
        await release.promise
        return fulfilled
      })
      const first = Promise.resolve(send_webhook(app, id))
      try {
        await started.promise
        const replies = await Promise.all(Array.from({ length: 3 }, () => send_webhook(app, id)))
        assert.ok(replies.every(reply => reply.statusCode === 503))
        assert.equal(attempts, 1)
      } finally {
        release.resolve()
        try {
          assert.equal((await first).statusCode, 200)
          assert.equal(await prisma.livePixWebhookEvent.count({ where: { guildId, status: 'PROCESSED' } }), 1)
        } finally {
          await app.close()
        }
      }
    })
  })

test('expired claim is recovered; the earlier worker cannot overwrite its terminal result',
  { skip: !using_database, timeout: 10_000 }, async () => {
    await payment_fixture(async ({ id, guildId }) => {
      const started = deferred()
      const release = deferred()
      let attempts = 0
      const app = test_app(prisma, async () => {
        if (++attempts === 1) {
          started.resolve()
          await release.promise
          return fulfilled
        }
        return { ...fulfilled, status: 'mismatch' }
      })
      const first = Promise.resolve(send_webhook(app, id))
      try {
        await started.promise
        await prisma.livePixWebhookEvent.updateMany({
          where: { guildId, status: 'RECEIVED' }, data: { claimExpiresAt: new Date(0) },
        })
        const next = await send_webhook(app, id)
        assert.equal(next.statusCode, 200)
        assert.equal(next.json().status, 'mismatch')
        release.resolve()
        assert.equal((await first).statusCode, 503)
        assert.deepEqual((await send_webhook(app, id)).json(), { success: true, duplicate: true })
        const rows = await prisma.livePixWebhookEvent.findMany({ where: { guildId } })
        assert.equal(rows.length, 1)
        assert.equal(rows[0]?.status, 'PERMANENT_FAILURE')
        assert.equal(rows[0]?.failureCode, 'payment_mismatch')
        assert.equal(rows[0]?.claimToken, null)
        assert.equal(attempts, 2)
      } finally {
        release.resolve()
        await first
        await app.close()
      }
    })
  })
