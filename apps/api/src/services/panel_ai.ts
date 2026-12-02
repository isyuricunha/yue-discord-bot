import {
  type custom_provider_reasoning_mode,
  normalize_custom_provider_reasoning_mode,
  build_custom_provider_payload,
  extract_custom_provider_text
} from '@yuebot/shared'

import { CONFIG } from '../config'
import {
  custom_provider_is_configured,
  test_custom_provider_model,
} from './custom_provider'
import { PANEL_CONTRACT_RULES } from './panel_context'

export class ProviderNotConfiguredError extends Error {
  readonly code = 'PROVIDER_NOT_CONFIGURED'
  constructor(message = 'Panel AI provider is not configured') {
    super(message)
    this.name = 'ProviderNotConfiguredError'
  }
}

/** Sanitized provider failure: never carries provider response bodies. */
export class ProviderHttpError extends Error {
  readonly statusCode?: number
  constructor(statusCode?: number) {
    super('Panel AI provider request failed')
    this.name = 'ProviderHttpError'
    if (typeof statusCode === 'number') this.statusCode = statusCode
  }
}

export type panel_ai_message = {
  role: 'user' | 'assistant'
  content: string
}

export type panel_ai_runtime = {
  customModel: string | null
  customReasoningMode: custom_provider_reasoning_mode
}

export function normalize_panel_ai_runtime(input: {
  customModel?: unknown
  customReasoningMode?: unknown
}): panel_ai_runtime {
  const customModel = typeof input.customModel === 'string' ? input.customModel.trim() || null : null
  const customReasoningMode = normalize_custom_provider_reasoning_mode(input.customReasoningMode)
  return { customModel, customReasoningMode }
}

type custom_provider_message = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export type panel_ai_dependencies = {
  completeWithCustomProvider?: (input: {
    model: string
    persona: string
    context: string
    messages: readonly panel_ai_message[]
    reasoningMode: custom_provider_reasoning_mode
  }) => Promise<string>
}

export type panel_ai_completion_input = {
  runtime: panel_ai_runtime
  persona: string
  context: string
  messages: panel_ai_message[]
}

function custom_provider_chat_endpoint() {
  const raw = CONFIG.panelAi.customProviderBaseUrl.trim().replace(/\/+$/, '')
  if (!raw) return null
  const url = new URL(raw)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Custom Provider URL must use HTTP or HTTPS')
  const base = url.toString().replace(/\/$/, '')
  return base.endsWith('/v1') ? `${base}/chat/completions` : `${base}/v1/chat/completions`
}

async function request_json(url: string, init: RequestInit, timeout_ms: number) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeout_ms)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const body = (await response.json().catch(() => null)) as unknown
    if (!response.ok) {
      throw Object.assign(new Error(`Panel AI request failed with status ${response.status}`), {
        statusCode: response.status,
      })
    }
    return body
  } finally {
    clearTimeout(timeout)
  }
}

export function build_custom_provider_messages(
  persona: string,
  context: string,
  messages: readonly panel_ai_message[],
): custom_provider_message[] {
  const custom_messages: custom_provider_message[] = []
  const trimmed_persona = persona.trim()
  const context_with_contract = [context.trim(), PANEL_CONTRACT_RULES].filter(Boolean).join('\n\n')
  if (trimmed_persona) custom_messages.push({ role: 'system', content: trimmed_persona })
  if (context_with_contract) custom_messages.push({ role: 'system', content: context_with_contract })
  for (const message of messages) {
    custom_messages.push({ role: message.role, content: message.content })
  }
  return custom_messages
}

export async function complete_with_custom_provider(input: {
  model: string
  persona: string
  context: string
  messages: readonly panel_ai_message[]
  reasoningMode: custom_provider_reasoning_mode
}): Promise<string> {
  const url = custom_provider_chat_endpoint()
  if (!url) throw new Error('Custom Provider is not configured')
  const key = CONFIG.panelAi.customProviderApiKey.trim()

  const payload = build_custom_provider_payload({
    model: input.model,
    messages: build_custom_provider_messages(input.persona, input.context, input.messages),
    reasoningMode: input.reasoningMode,
  })

  let response: unknown
  try {
    response = await request_json(
      url,
      {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          ...(key ? { authorization: `Bearer ${key}` } : {}),
        },
        body: JSON.stringify(payload),
      },
      CONFIG.panelAi.chatTimeoutMs,
    )
  } catch (error: unknown) {
    const typed = error as { statusCode?: unknown; status?: unknown }
    const status =
      typeof typed?.statusCode === 'number'
        ? typed.statusCode
        : typeof typed?.status === 'number'
          ? typed.status
          : undefined
    throw new ProviderHttpError(status)
  }

  return extract_custom_provider_text(response)
}

export async function complete_panel_ai(
  input: panel_ai_completion_input,
  dependencies: panel_ai_dependencies = {},
): Promise<string> {
  const runtime = normalize_panel_ai_runtime(input.runtime)

  if (!runtime.customModel) throw new Error('Custom Provider model is not configured')
  const customFn = dependencies.completeWithCustomProvider || complete_with_custom_provider
  return customFn({
    model: runtime.customModel,
    persona: input.persona,
    context: input.context,
    messages: input.messages,
    reasoningMode: runtime.customReasoningMode,
  })
}

export function panel_ai_provider_is_configured(): boolean {
  return custom_provider_is_configured()
}

export async function test_panel_ai_runtime(runtime: panel_ai_runtime) {
  const normalized = normalize_panel_ai_runtime(runtime)

  if (!normalized.customModel) throw new Error('Custom Provider model is not configured')
  return test_custom_provider_model(normalized.customModel, normalized.customReasoningMode)
}
