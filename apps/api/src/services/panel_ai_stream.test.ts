// Set provider configuration before the dynamically imported API module reads it.
process.env.CUSTOM_PROVIDER_BASE_URL = 'https://provider.test/v1'
process.env.CUSTOM_PROVIDER_API_KEY = 'test-key'
process.env.PANEL_AI_CHAT_TIMEOUT_MS = '1000'

import assert from 'node:assert/strict'
import test from 'node:test'
import type { panel_ai_completion_input } from './panel_ai'

type stream_module = typeof import('./panel_ai_stream')
type panel_ai_module = typeof import('./panel_ai')
type test_modules = stream_module & Pick<panel_ai_module, 'ProviderHttpError'>

let stream_module_promise: Promise<test_modules> | null = null

async function load_stream_module(): Promise<test_modules> {
  if (!stream_module_promise) {
    stream_module_promise = Promise.all([import('./panel_ai_stream'), import('./panel_ai')]).then(
      ([stream, panel]) => ({ ...stream, ProviderHttpError: panel.ProviderHttpError }),
    )
  }
  return stream_module_promise
}

function input(): panel_ai_completion_input {
  return {
    runtime: { customModel: 'opaque/model', customReasoningMode: 'omit' },
    persona: 'Private panel persona',
    context: 'Guild context',
    messages: [{ role: 'user', content: 'Question' }],
  }
}

function open_stream_after_done_response(chunks: string[]): {
  response: Response
  was_cancelled: () => boolean
} {
  const encoder = new TextEncoder()
  let cancelled = false
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
    },
    cancel() {
      cancelled = true
    },
  })
  return {
    response: new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    }),
    was_cancelled: () => cancelled,
  }
}

function chunked_response(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(stream, {
    status,
    headers: { 'content-type': 'text/event-stream' },
  })
}

async function with_fetch_stub(
  fetch_stub: typeof fetch,
  run: (module: test_modules) => Promise<void>,
): Promise<void> {
  const original_fetch = globalThis.fetch
  globalThis.fetch = fetch_stub
  try {
    await run(await load_stream_module())
  } finally {
    globalThis.fetch = original_fetch
  }
}

test('OpenAI-compatible stream parses split SSE frames and stops at the completion marker', async () => {
  const wire = [
    'data: {"choices":[{"delta":{"content":"Hello"}}]}\r\n\r\n',
    'data: {"choices":[{"delta":{"content":" world"}}]}\n\n',
    'data: [DONE]\n\n',
    'data: {"choices":[{"delta":{"content":" ignored-after-done"}}]}\n\n',
  ].join('')
  const chunks = [wire.slice(0, 18), wire.slice(18, 49), wire.slice(49)]
  const open_stream = open_stream_after_done_response(chunks)
  const captured: { url: string; init?: RequestInit }[] = []
  const deltas: string[] = []

  await with_fetch_stub(
    (async (url: string | URL | Request, init?: RequestInit) => {
      captured.push({ url: String(url), init })
      return open_stream.response
    }) as typeof fetch,
    async ({ complete_panel_ai_stream }) => {
      const result = await complete_panel_ai_stream(input(), {}, (delta) => deltas.push(delta))
      assert.equal(result, 'Hello world')
      assert.deepEqual(deltas, ['Hello', ' world'])
    },
  )

  assert.equal(open_stream.was_cancelled(), true, 'the reader cancels the provider stream after [DONE]')
  assert.equal(captured.length, 1)
  assert.equal(captured[0]?.url, 'https://provider.test/v1/chat/completions')
  const init = captured[0]?.init
  assert.equal(init?.method, 'POST')
  assert.equal(init?.redirect, 'error')
  assert.equal((init?.headers as Record<string, string>).authorization, 'Bearer test-key')
  const body = JSON.parse(String(init?.body))
  assert.equal(body.model, 'opaque/model')
  assert.equal(body.stream, true)
  assert.equal(body.messages[0].content, 'Private panel persona')
  assert.equal('temperature' in body, false, 'the stream payload omits temperature so the provider applies its model default')
})

test('OpenAI-compatible stream discards the trailing buffer after [DONE]', async () => {
  // A provider that keeps writing after [DONE] can leave a complete event in
  // the buffer without a trailing newline; the flush must not emit it.
  const wire = [
    'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
    'data: [DONE]\n\n',
    'data: {"choices":[{"delta":{"content":" trailing-partial"}}]}',
  ].join('')
  const response = chunked_response([wire])
  const deltas: string[] = []

  await with_fetch_stub(
    (async () => response) as typeof fetch,
    async ({ complete_panel_ai_stream }) => {
      const result = await complete_panel_ai_stream(input(), {}, (delta) => deltas.push(delta))
      assert.equal(result, 'Hello')
      assert.deepEqual(deltas, ['Hello'])
    },
  )
})

test('OpenAI-compatible stream fails on an SSE error object sent over HTTP 200', async () => {
  const wire = [
    'data: {"choices":[{"delta":{"content":"partial "}}]}\n\n',
    'data: {"error":{"message":"upstream failure details"}}\n\n',
  ].join('')
  const response = chunked_response([wire])
  const deltas: string[] = []

  await with_fetch_stub(
    (async () => response) as typeof fetch,
    async ({ complete_panel_ai_stream, ProviderHttpError }) => {
      await assert.rejects(
        () => complete_panel_ai_stream(input(), {}, (delta) => deltas.push(delta)),
        (error: unknown) => {
          assert.ok(error instanceof ProviderHttpError)
          assert.equal(error.statusCode, undefined)
          assert.equal(error.message, 'Panel AI provider request failed')
          assert.equal(JSON.stringify(error).includes('upstream failure details'), false)
          return true
        },
      )
    },
  )
  assert.deepEqual(deltas, ['partial '], 'deltas emitted before the failure are not rolled back')
})

test('OpenAI-compatible stream fails on an SSE error object in the final flush', async () => {
  const response = chunked_response(['data: {"error":{"message":"late failure"}}'])

  await with_fetch_stub(
    (async () => response) as typeof fetch,
    async ({ complete_panel_ai_stream, ProviderHttpError }) => {
      await assert.rejects(
        () => complete_panel_ai_stream(input(), {}, () => undefined),
        (error: unknown) => {
          assert.ok(error instanceof ProviderHttpError)
          assert.equal(error.message, 'Panel AI provider request failed')
          return true
        },
      )
    },
  )
})

test('OpenAI-compatible stream sanitizes upstream HTTP errors and preserves status', async () => {
  const secret = 'SECRET_STREAM_PROVIDER_BODY'
  await with_fetch_stub(
    (async () =>
      new Response(JSON.stringify({ error: secret }), {
        status: 502,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch,
    async ({ complete_panel_ai_stream, ProviderHttpError }) => {
      await assert.rejects(
        () => complete_panel_ai_stream(input(), {}, () => undefined),
        (error: unknown) => {
          assert.ok(error instanceof ProviderHttpError)
          assert.equal(error.statusCode, 502)
          assert.equal(error.message, 'Panel AI provider request failed')
          assert.equal(JSON.stringify(error).includes(secret), false)
          return true
        },
      )
    },
  )
})

test('OpenAI-compatible stream rejects empty streams without exposing provider content', async () => {
  await with_fetch_stub(
    (async () => chunked_response(['data: [DONE]\n\n'])) as typeof fetch,
    async ({ complete_panel_ai_stream, ProviderHttpError }) => {
      await assert.rejects(
        () => complete_panel_ai_stream(input(), {}, () => undefined),
        (error: unknown) => {
          assert.ok(error instanceof ProviderHttpError)
          assert.equal(error.statusCode, undefined)
          assert.equal(error.message, 'Panel AI provider request failed')
          return true
        },
      )
    },
  )
})

test('OpenAI-compatible stream sanitizes transport failures', async () => {
  const secret = 'SECRET_STREAM_TRANSPORT_DETAILS'
  await with_fetch_stub(
    (async () => {
      throw new Error(secret)
    }) as typeof fetch,
    async ({ complete_panel_ai_stream, ProviderHttpError }) => {
      await assert.rejects(
        () => complete_panel_ai_stream(input(), {}, () => undefined),
        (error: unknown) => {
          assert.ok(error instanceof ProviderHttpError)
          assert.equal(error.statusCode, undefined)
          assert.equal(error.message, 'Panel AI provider request failed')
          assert.equal(JSON.stringify(error).includes(secret), false)
          return true
        },
      )
    },
  )
})


test('provider stream cancels an oversized unterminated event instead of buffering without limit', async () => {
  const open = open_stream_after_done_response(['data: '+ 'x'.repeat(8*1024*1024)])
  const deltas:string[]=[]
  await with_fetch_stub((async()=>open.response) as typeof fetch,async({complete_panel_ai_stream,ProviderHttpError})=>{
    await assert.rejects(complete_panel_ai_stream(input(),{},delta=>deltas.push(delta)),ProviderHttpError)
  })
  assert.equal(open.was_cancelled(),true)
  assert.deepEqual(deltas,[])
})
