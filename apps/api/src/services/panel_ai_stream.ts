import {
  build_custom_provider_payload,
  custom_provider_endpoint,
} from '@yuebot/shared'

import { CONFIG } from '../config'
import {
  build_custom_provider_messages,
  ProviderHttpError,
  type panel_ai_completion_input,
  type panel_ai_dependencies,
} from './panel_ai'

export type panel_ai_stream_dependencies = panel_ai_dependencies & {
  streamWithCustomProvider?: (
    input: panel_ai_completion_input,
    onDelta: (delta: string) => void,
  ) => Promise<string>
}

function extract_openai_stream_delta(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return ''
  const body = payload as { choices?: Array<{ delta?: { content?: unknown } }> }
  const content = body.choices?.[0]?.delta?.content
  return typeof content === 'string' ? content : ''
}

function consume_openai_stream_line(line: string, onDelta: (delta: string) => void): string {
  const trimmed = line.trim()
  if (!trimmed.startsWith('data:')) return ''
  const data = trimmed.slice(5).trim()
  if (!data || data === '[DONE]') return ''
  try {
    const delta = extract_openai_stream_delta(JSON.parse(data))
    if (delta) onDelta(delta)
    return delta
  } catch {
    // Ignore malformed provider event lines and continue the stream.
    return ''
  }
}

async function stream_with_custom_provider(
  input: panel_ai_completion_input,
  onDelta: (delta: string) => void,
  timeoutMs: number,
): Promise<string> {
  const model = input.runtime.customModel
  if (!model) throw new Error('Custom Provider model is not configured')
  const url = custom_provider_endpoint(CONFIG.panelAi.customProviderBaseUrl, '/chat/completions')
  if (!url) throw new Error('Custom Provider is not configured')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  const apiKey = CONFIG.panelAi.customProviderApiKey.trim()
  let content = ''

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        accept: 'text/event-stream',
        'content-type': 'application/json',
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        ...build_custom_provider_payload({
          model,
          messages: build_custom_provider_messages(input.persona, input.context, input.messages),
          reasoningMode: input.runtime.customReasoningMode,
        }),
        stream: true,
      }),
      signal: controller.signal,
    })

    if (!response.ok) throw new ProviderHttpError(response.status)
    if (!response.body) throw new Error('Custom Provider did not return a stream')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) content += consume_openai_stream_line(line, onDelta)
    }

    buffer += decoder.decode()
    if (buffer.trim()) content += consume_openai_stream_line(buffer, onDelta)
  } finally {
    clearTimeout(timeout)
  }

  if (!content.trim()) throw new ProviderHttpError()
  return content
}

export async function complete_panel_ai_stream(
  rawInput: panel_ai_completion_input,
  dependencies: panel_ai_stream_dependencies,
  onDelta: (delta: string) => void,
): Promise<string> {
  const input: panel_ai_completion_input = { ...rawInput, runtime: rawInput.runtime }

  if (dependencies.streamWithCustomProvider) {
    return dependencies.streamWithCustomProvider(input, onDelta)
  }
  return stream_with_custom_provider(
    input,
    onDelta,
    CONFIG.panelAi.chatTimeoutMs,
  )
}
