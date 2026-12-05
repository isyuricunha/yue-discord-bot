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

type openai_stream_line_result = {
  delta: string
  done: boolean
  failed?: boolean
}

function consume_openai_stream_line(
  line: string,
  onDelta: (delta: string) => void,
): openai_stream_line_result {
  const trimmed = line.trim()
  if (!trimmed.startsWith('data:')) return { delta: '', done: false }
  const data = trimmed.slice(5).trim()
  if (!data) return { delta: '', done: false }
  if (data === '[DONE]') return { delta: '', done: true }
  try {
    const payload = JSON.parse(data) as unknown
    if (payload && typeof payload === 'object' && (payload as { error?: unknown }).error) {
      return { delta: '', done: false, failed: true }
    }
    const delta = extract_openai_stream_delta(payload)
    if (delta) onDelta(delta)
    return { delta, done: false }
  } catch {
    // Ignore malformed provider event lines and continue the stream.
    return { delta: '', done: false }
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
  let receivedBytes = 0
  const maxResponseBytes = 8 * 1024 * 1024

  try {
    let response: Response
    try {
      response = await fetch(url, {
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
        redirect: 'error',
        signal: controller.signal,
      })
    } catch {
      throw new ProviderHttpError()
    }

    if (!response.ok) throw new ProviderHttpError(response.status)
    if (!response.body) throw new ProviderHttpError()

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let done_seen = false

    stream_read: while (true) {
      let read_result: Awaited<ReturnType<typeof reader.read>>
      try {
        read_result = await reader.read()
      } catch {
        throw new ProviderHttpError()
      }
      const { value, done } = read_result
      if (done) break
      receivedBytes += value.byteLength
      if (receivedBytes > maxResponseBytes) {
        await reader.cancel().catch(() => undefined)
        throw new ProviderHttpError()
      }
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const event = consume_openai_stream_line(line, onDelta)
        content += event.delta
        if (event.failed) {
          await reader.cancel().catch(() => undefined)
          throw new ProviderHttpError()
        }
        if (event.done) {
          done_seen = true
          await reader.cancel().catch(() => undefined)
          break stream_read
        }
      }
    }

    // After [DONE] the remaining buffer is trailing provider data, not answer
    // content. Only a stream that closes without the marker flushes its tail.
    buffer += decoder.decode()
    if (!done_seen && buffer.trim()) {
      const event = consume_openai_stream_line(buffer, onDelta)
      if (event.failed) throw new ProviderHttpError()
      content += event.delta
    }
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
