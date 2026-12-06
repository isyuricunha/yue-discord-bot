import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { Prisma, prisma } from '@yuebot/database'
import { z } from 'zod'
import { verify_and_fulfill_support_payment } from '../internal/bot_internal_api'
import { CONFIG } from '../config'
import { safe_error_details } from '../utils/safe_error'
import { handle_livepix_oauth_callback, SupportApiError } from '../services/support/livepix_connections'

type livepix_routes_dependencies = {
  db: Pick<typeof prisma, 'livePixWebhookEvent' | 'supportPayment'>
  config: Pick<typeof CONFIG, 'livePix' | 'web'>
  handleLivePixOAuthCallback: typeof handle_livepix_oauth_callback
  verifyAndFulfillSupportPayment: typeof verify_and_fulfill_support_payment
}

const livepixWebhookSchema = z.object({
  userId: z.string().min(1).optional(),
  clientId: z.string().min(1).optional(),
  event: z.string().min(1),
  resource: z.object({
    id: z.string().min(1).optional(),
    reference: z.string().min(1).optional(),
    type: z.string().min(1),
  }),
})

function is_unique_constraint_error(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

function build_webhook_dedupe_key(input: {
  clientId: string | null
  event: string
  resourceType: string
  resourceId: string | null
  reference: string | null
}) {
  return [
    input.clientId ?? 'unknown-client',
    input.event,
    input.resourceType,
    input.resourceId ?? input.reference ?? 'unknown-resource',
  ].join(':')
}

// Longer than the API-to-bot verification deadline (20s). Redelivery can
// recover a process crash; a replaced claim cannot finish the newer attempt.
const webhook_claim_ms = 60_000

type webhook_event = Pick<Prisma.LivePixWebhookEventUncheckedCreateInput,
  'dedupeKey' | 'clientId' | 'event' | 'resourceType' | 'resourceId' | 'reference'
> & { guildId: string; supportPaymentId: string }

async function claim_webhook_event(db: livepix_routes_dependencies['db'], event: webhook_event) {
  const now = new Date()
  const claimToken = randomUUID()
  const claim = { status: 'RECEIVED' as const, claimToken, claimExpiresAt: new Date(now.getTime() + webhook_claim_ms) }
  try {
    const created = await db.livePixWebhookEvent.create({ data: { ...event, ...claim }, select: { id: true } })
    return { state: 'claimed', id: created.id, claimToken } as const
  } catch (error: unknown) {
    if (!is_unique_constraint_error(error)) throw error
  }

  const where = { dedupeKey: event.dedupeKey, guildId: event.guildId, supportPaymentId: event.supportPaymentId }
  const [claimed] = await db.livePixWebhookEvent.updateManyAndReturn({
    where: {
      ...where,
      OR: [
        { status: 'RETRYABLE_FAILURE' },
        { status: 'RECEIVED', OR: [{ claimExpiresAt: null }, { claimExpiresAt: { lte: now } }] },
      ],
    },
    data: { ...claim, failureCode: null, processedAt: null },
    select: { id: true },
  })
  if (claimed) return { state: 'claimed', id: claimed.id, claimToken } as const

  const current = await db.livePixWebhookEvent.findUnique({ where, select: { status: true } })
  if (current?.status === 'PROCESSED' || current?.status === 'PERMANENT_FAILURE' || current?.status === 'IGNORED') {
    return { state: 'terminal' } as const
  }
  return { state: 'pending' } as const
}

function html(body: string) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>LivePix</title>
  </head>
  <body>
    <main style="font-family: system-ui, sans-serif; max-width: 40rem; margin: 4rem auto; padding: 0 1rem;">
      ${body}
    </main>
  </body>
</html>`
}

function default_livepix_routes_dependencies(): livepix_routes_dependencies {
  return {
    db: prisma,
    config: CONFIG,
    handleLivePixOAuthCallback: handle_livepix_oauth_callback,
    verifyAndFulfillSupportPayment: verify_and_fulfill_support_payment,
  }
}

export function createLivePixRoutes(
  dependencies: livepix_routes_dependencies = default_livepix_routes_dependencies()
) {
  return async function livePixRoutesWithDependencies(fastify: FastifyInstance) {
    fastify.get('/livepix/oauth/callback', async (request, reply) => {
      const query = request.query as { code?: string; state?: string; error?: string }

      if (query.error) {
        return reply
          .type('text/html; charset=utf-8')
          .code(400)
          .send(html('<h1>LivePix connection was not completed.</h1><p>Return to the dashboard and try connecting again.</p>'))
      }

      if (!query.code || !query.state) {
        return reply
          .type('text/html; charset=utf-8')
          .code(400)
          .send(html('<h1>Invalid LivePix callback.</h1><p>Return to the dashboard and start the connection again.</p>'))
      }

      try {
        const result = await dependencies.handleLivePixOAuthCallback({
          code: query.code,
          state: query.state,
          log: request.log,
        })

        const redirect = new URL(`/guild/${result.guildId}/support`, dependencies.config.web.url)
        redirect.searchParams.set('livepix', 'connected')
        return reply.redirect(redirect.toString())
      } catch (error) {
        const status = error instanceof SupportApiError ? error.statusCode : 500
        request.log.warn({ err: safe_error_details(error) }, 'LivePix OAuth callback failed')
        return reply
          .type('text/html; charset=utf-8')
          .code(status)
          .send(html('<h1>LivePix connection failed.</h1><p>Return to the dashboard and try connecting again.</p>'))
      }
    })

    fastify.get('/livepix/return', async (_request, reply) => {
      return reply
        .type('text/html; charset=utf-8')
        .send(
          html(
            '<h1>Payment submitted.</h1><p>Return to Discord and use "Verificar pagamento" while confirmation is processed.</p>'
          )
        )
    })

    fastify.post('/livepix/webhook', async (request, reply) => {
      if (!dependencies.config.livePix.enabled) {
        return reply.code(503).send({ error: 'LivePix is not configured' })
      }

      const parsed = livepixWebhookSchema.safeParse(request.body)
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid webhook payload' })
      }

      const payload = parsed.data
      const clientId = payload.clientId ?? null
      const resourceId = payload.resource.id ?? null
      const reference = payload.resource.reference ?? null
      const resourceType = payload.resource.type

      if (clientId && dependencies.config.livePix.clientId && clientId !== dependencies.config.livePix.clientId) {
        request.log.warn({ clientId, event: payload.event, resourceType }, 'Rejected LivePix webhook for unexpected client')
        return reply.code(400).send({ error: 'Invalid webhook payload' })
      }

      const dedupeKey = build_webhook_dedupe_key({
        clientId,
        event: payload.event,
        resourceType,
        resourceId,
        reference,
      })

      // LivePix does not sign webhook payloads (its API docs prescribe
      // re-querying the API for details, which verifyAndFulfillSupportPayment
      // does). Unknown references and unsupported resource types are therefore
      // answered without persisting anything, so forged webhooks cannot fill
      // the event table (audit finding API-001). Fulfillment still only runs
      // for references that resolve to a real support payment and is
      // re-verified against the LivePix API.
      if (resourceType !== 'payment' || payload.event !== 'new' || !reference) {
        return reply.send({ success: true, ignored: true })
      }

      const payment = await dependencies.db.supportPayment.findUnique({
        where: { livePixReference: reference },
        select: { id: true, guildId: true },
      })

      if (!payment) {
        return reply.send({ success: true, ignored: true })
      }

      let claim
      try {
        claim = await claim_webhook_event(dependencies.db, {
          dedupeKey, clientId, event: payload.event, resourceType, resourceId, reference,
          guildId: payment.guildId, supportPaymentId: payment.id,
        })
      } catch (error: unknown) {
        request.log.error({ err: safe_error_details(error) }, 'Failed to claim LivePix webhook event')
        return reply.code(503).send({ error: 'Temporary failure' })
      }

      if (claim.state === 'terminal') {
        return reply.send({ success: true, duplicate: true })
      }
      if (claim.state === 'pending') {
        return reply.code(503).send({ error: 'Temporary failure' })
      }

      const where = { id: claim.id, claimToken: claim.claimToken, status: 'RECEIVED' as const }
      const release = { claimToken: null, claimExpiresAt: null }
      try {
        const fulfillment = await dependencies.verifyAndFulfillSupportPayment(
          { guildId: payment.guildId, paymentId: payment.id },
          request.log
        )

        const mismatch = fulfillment.status === 'mismatch'
        const fulfilled = fulfillment.status === 'fulfilled' || fulfillment.status === 'already_fulfilled'
        const terminal = mismatch || fulfilled
        const result = await dependencies.db.livePixWebhookEvent.updateMany({
          where,
          data: {
            ...release,
            status: mismatch ? 'PERMANENT_FAILURE' : fulfilled ? 'PROCESSED' : 'RETRYABLE_FAILURE',
            processedAt: terminal ? new Date() : null,
            failureCode: mismatch ? 'payment_mismatch' : fulfilled ? null : 'verification_incomplete',
          },
        })
        if (!terminal || result.count !== 1) {
          return reply.code(503).send({ error: 'Temporary failure' })
        }

        return reply.send({ success: true, status: fulfillment.status })
      } catch (error: unknown) {
        request.log.warn({ err: safe_error_details(error), eventId: claim.id }, 'LivePix webhook fulfillment failed')
        await dependencies.db.livePixWebhookEvent.updateMany({
          where,
          data: { ...release, status: 'RETRYABLE_FAILURE', failureCode: 'fulfillment_failed' },
        }).catch((releaseError: unknown) => {
          request.log.warn({ err: safe_error_details(releaseError), eventId: claim.id }, 'Failed to release LivePix webhook claim')
        })

        return reply.code(503).send({ error: 'Temporary failure' })
      }
    })
  }
}

export async function livePixRoutes(fastify: FastifyInstance) {
  return createLivePixRoutes()(fastify)
}
