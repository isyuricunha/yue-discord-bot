import type { FastifyInstance } from 'fastify'
import { prisma, Prisma } from '@yuebot/database'

import {
  custom_provider_is_configured,
  custom_provider_model,
  list_custom_provider_models,
  test_custom_provider_model,
} from '../services/custom_provider'
import {
  type custom_provider_reasoning_mode,
  normalize_custom_provider_reasoning_mode
} from '@yuebot/shared'
import { normalize_panel_ai_runtime, panel_ai_runtime, test_panel_ai_runtime } from '../services/panel_ai'
import { panel_ai_metrics } from '../services/panel_ai_metrics'
import { is_owner } from '../utils/permissions'
import { safe_error_details } from '../utils/safe_error'

const ALLOWED_REASONING_MODES = new Set(['omit', 'none', 'minimal', 'low', 'medium', 'high'])

export type panel_ai_owner_deps = {
  db: {
    botSettings: {
      findUnique: (args: any) => Promise<any>
      upsert: (args: any) => Promise<any>
    }
    ownerActionLog: {
      create: (args: any) => Promise<any>
    }
  }
  isOwner: (userId: string) => boolean
  customProviderIsConfigured: () => boolean
  listCustomProviderModels: () => Promise<custom_provider_model[]>
  testCustomProviderModel: (model: string, mode: custom_provider_reasoning_mode) => Promise<any>
  testPanelAiRuntime: (runtime: panel_ai_runtime) => Promise<any>
}

function parse_settings(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const input = body as Record<string, unknown>
  const customModel = typeof input.customModel === 'string' ? input.customModel.trim() : ''
  const sensitiveContextEnabled = typeof input.sensitiveContextEnabled === 'boolean' ? input.sensitiveContextEnabled : null
  const rawMode = input.customReasoningMode
  const customReasoningMode = typeof rawMode === 'string' && ALLOWED_REASONING_MODES.has(rawMode) ? (rawMode as custom_provider_reasoning_mode) : null

  if (sensitiveContextEnabled === null || customReasoningMode === null) return null
  if (!customModel) return null

  return {
    customModel,
    customReasoningMode,
    sensitiveContextEnabled,
  }
}

function parse_test_request(body: unknown) {
  if (body === undefined || (typeof body === 'object' && body !== null && !Array.isArray(body) && Object.keys(body).length === 0)) {
    return { target: 'primary' as const }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const input = body as Record<string, unknown>
  const target = input.target

  if (target === 'primary') {
    return { target: 'primary' as const }
  }

  if (target === 'custom') {
    const customModel = typeof input.customModel === 'string' ? input.customModel.trim() : ''
    const rawMode = input.customReasoningMode
    const customReasoningMode =
      typeof rawMode === 'string' && ALLOWED_REASONING_MODES.has(rawMode)
        ? (rawMode as custom_provider_reasoning_mode)
        : null
    if (!customModel || customReasoningMode === null) return null
    return { target: 'custom' as const, customModel, customReasoningMode }
  }

  return null
}

function catalog(value: unknown) {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []
}

export function createPanelAiOwnerRoutes(overrides: Partial<panel_ai_owner_deps> = {}) {
  let refresh_in_flight: Promise<void> | null = null

  return async function panelAiOwnerRoutes(fastify: FastifyInstance) {
    const db = overrides.db ?? prisma
    const isOwner = overrides.isOwner ?? is_owner
    const customProviderIsConfigured = overrides.customProviderIsConfigured ?? custom_provider_is_configured
    const listCustomProviderModelsFn = overrides.listCustomProviderModels ?? list_custom_provider_models
    const testCustomProviderModelFn = overrides.testCustomProviderModel ?? test_custom_provider_model
    const testPanelAiRuntimeFn = overrides.testPanelAiRuntime ?? test_panel_ai_runtime

    fastify.get('/owner/panel-ai/metrics', { preHandler: [fastify.authenticate] }, async (request, reply) => {
      if (!isOwner(request.user.userId)) return reply.code(403).send({ error: 'Forbidden' })
      return reply.send({ success: true, metrics: panel_ai_metrics.snapshot() })
    })

    fastify.get('/owner/panel-ai', { preHandler: [fastify.authenticate] }, async (request, reply) => {
      if (!isOwner(request.user.userId)) return reply.code(403).send({ error: 'Forbidden' })
      const settings = await db.botSettings.findUnique({ where: { id: 'global' } })
      const customConfigured = customProviderIsConfigured()

      return reply.send({
        success: true,
        settings: {
          customModel: settings?.customProviderModel ?? null,
          customReasoningMode: normalize_custom_provider_reasoning_mode(settings?.customProviderReasoningMode),
          sensitiveContextEnabled: settings?.panelAiSensitiveContextEnabled ?? false,
          conversationVersion: settings?.panelAiConversationVersion ?? 1,
        },
        runtimes: {
          customProviderConfigured: customConfigured,
        },
        catalog: {
          models: catalog(settings?.customProviderModelCatalog),
          syncedAt: settings?.customProviderModelCatalogSyncedAt
            ? new Date(settings.customProviderModelCatalogSyncedAt).toISOString()
            : null,
          error: settings?.customProviderModelCatalogError ?? null,
          refreshing: refresh_in_flight !== null,
        },
      })
    })

    fastify.put('/owner/panel-ai', { preHandler: [fastify.authenticate] }, async (request, reply) => {
      if (!isOwner(request.user.userId)) return reply.code(403).send({ error: 'Forbidden' })
      const input = parse_settings(request.body)
      if (!input) return reply.code(400).send({ error: 'Invalid body' })
      if (!customProviderIsConfigured()) {
        return reply.code(409).send({ error: 'Custom Provider is not configured' })
      }

      const current = await db.botSettings.findUnique({ where: { id: 'global' } })
      const panelAffectingChanged =
        !current ||
        current.customProviderModel !== input.customModel ||
        current.customProviderReasoningMode !== input.customReasoningMode ||
        current.panelAiSensitiveContextEnabled !== input.sensitiveContextEnabled

      const updateData: Prisma.BotSettingsUpdateInput = {
        customProviderModel: input.customModel,
        customProviderReasoningMode: input.customReasoningMode,
        panelAiSensitiveContextEnabled: input.sensitiveContextEnabled,
      }
      if (panelAffectingChanged) {
        updateData.panelAiConversationVersion = { increment: 1 }
      }

      const saved = await db.botSettings.upsert({
        where: { id: 'global' },
        update: updateData,
        create: {
          id: 'global',
          customProviderModel: input.customModel,
          customProviderReasoningMode: input.customReasoningMode,
          panelAiSensitiveContextEnabled: input.sensitiveContextEnabled,
        },
        select: {
          customProviderModel: true,
          customProviderReasoningMode: true,
          panelAiSensitiveContextEnabled: true,
          panelAiConversationVersion: true,
        },
      })

      await db.ownerActionLog.create({
        data: {
          actorUserId: request.user.userId,
          type: 'update_panel_ai_runtime',
          status: 'executed',
          request: input,
          result: saved,
          executedAt: new Date(),
        },
      })
      return reply.send({
        success: true,
        settings: {
          customModel: saved.customProviderModel ?? null,
          customReasoningMode: normalize_custom_provider_reasoning_mode(saved.customProviderReasoningMode),
          sensitiveContextEnabled: saved.panelAiSensitiveContextEnabled,
          conversationVersion: saved.panelAiConversationVersion,
        },
      })
    })

    fastify.post('/owner/panel-ai/catalog/refresh', { preHandler: [fastify.authenticate] }, async (request, reply) => {
      if (!isOwner(request.user.userId)) return reply.code(403).send({ error: 'Forbidden' })
      if (!customProviderIsConfigured()) return reply.code(409).send({ error: 'Custom Provider is not configured' })
      if (!refresh_in_flight) {
        refresh_in_flight = listCustomProviderModelsFn()
          .then(async (models) => {
            await db.botSettings.upsert({
              where: { id: 'global' },
              update: {
                customProviderModelCatalog: models,
                customProviderModelCatalogSyncedAt: new Date(),
                customProviderModelCatalogError: null,
              },
              create: { id: 'global', customProviderModelCatalog: models, customProviderModelCatalogSyncedAt: new Date() },
            })
          })
          .catch(async (error: unknown) => {
            request.log.warn({ err: safe_error_details(error) }, 'Panel AI model catalog refresh failed')
            await db.botSettings.upsert({
              where: { id: 'global' },
              update: { customProviderModelCatalogError: error instanceof Error ? error.message : 'Model catalog refresh failed' },
              create: { id: 'global', customProviderModelCatalogError: 'Model catalog refresh failed' },
            })
          })
          .finally(() => {
            refresh_in_flight = null
          })
      }
      await db.ownerActionLog.create({
        data: {
          actorUserId: request.user.userId,
          type: 'refresh_custom_provider_model_catalog',
          status: 'executed',
          request: {},
          result: { started: true },
          executedAt: new Date(),
        },
      })
      return reply.code(202).send({ success: true, refreshing: true })
    })

    fastify.post('/owner/panel-ai/test', { preHandler: [fastify.authenticate] }, async (request, reply) => {
      if (!isOwner(request.user.userId)) return reply.code(403).send({ error: 'Forbidden' })
      const testInput = parse_test_request(request.body)
      if (!testInput) return reply.code(400).send({ error: 'Invalid body' })

      if (testInput.target === 'custom') {
        if (!customProviderIsConfigured()) return reply.code(409).send({ error: 'Custom Provider is not configured' })
        try {
          const result = await testCustomProviderModelFn(testInput.customModel, testInput.customReasoningMode)
          await db.ownerActionLog.create({
            data: {
              actorUserId: request.user.userId,
              type: 'test_custom_provider_model',
              status: 'executed',
              request: { target: 'custom', model: testInput.customModel, reasoningMode: testInput.customReasoningMode },
              result,
              executedAt: new Date(),
            },
          })
          return reply.send({
            success: true,
            result: {
              target: 'custom',
              model: result.model,
              reasoningMode: result.reasoningMode,
              latencyMs: result.latencyMs,
            },
          })
        } catch (error: unknown) {
          request.log.warn({ err: safe_error_details(error) }, 'Panel AI Custom Provider test failed')
          return reply.code(502).send({ error: 'Custom Provider test failed' })
        }
      }

      const settings = await db.botSettings.findUnique({ where: { id: 'global' } })
      const runtime = normalize_panel_ai_runtime({
        customModel: settings?.customProviderModel,
        customReasoningMode: settings?.customProviderReasoningMode,
      })

      if (!runtime.customModel || !customProviderIsConfigured()) {
        return reply.code(409).send({ error: 'Custom Provider is not configured' })
      }

      try {
        const result = await testPanelAiRuntimeFn(runtime)
        await db.ownerActionLog.create({
          data: {
            actorUserId: request.user.userId,
            type: 'test_panel_ai_runtime',
            status: 'executed',
            request: {
              target: 'primary',
              model: runtime.customModel,
              reasoningMode: runtime.customReasoningMode,
            },
            result,
            executedAt: new Date(),
          },
        })
        return reply.send({
          success: true,
          result: {
            target: 'primary',
            model: runtime.customModel ?? undefined,
            latencyMs: result.latencyMs,
          },
        })
      } catch (error: unknown) {
        request.log.warn({ err: safe_error_details(error) }, 'Panel AI runtime test failed')
        return reply.code(502).send({ error: 'Runtime test failed' })
      }
    })
  }
}

export const panelAiOwnerRoutes = createPanelAiOwnerRoutes()
