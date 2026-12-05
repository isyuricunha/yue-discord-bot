// The panel AI runtime reads its base URL once at module load, so these tests
// set the provider environment before the first dynamic import of the module
// under test (the module cache keeps a single load per test process).
process.env.CUSTOM_PROVIDER_BASE_URL = 'https://provider.test/v1'
process.env.CUSTOM_PROVIDER_API_KEY = 'test-key'

import assert from 'node:assert/strict'
import test from 'node:test'

type panel_ai_module = typeof import('./panel_ai')

let module_promise: Promise<panel_ai_module> | null = null

async function load_panel_ai_module(): Promise<panel_ai_module> {
  if (!module_promise) {
    module_promise = import('./panel_ai')
  }
  return module_promise
}

const natural_messages = [
  { role: 'user', content: 'Earlier question' },
  { role: 'assistant', content: 'Earlier answer' },
  { role: 'user', content: 'Current question' },
] as const

type captured_request = {
  url: string
  headers: Record<string, string>
  body: any
}

function with_fetch(
  response_factory: () => Response,
  capture: (request: captured_request) => void,
  run: (panel_ai: panel_ai_module) => Promise<void>
): Promise<void> {
  const original_fetch = globalThis.fetch
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    const headers = Object.fromEntries(
      Object.entries((init?.headers ?? {}) as Record<string, string>).map(
        ([key, value]) => [key.toLowerCase(), String(value)],
      ),
    ) as Record<string, string>
    let body: any
    try {
      body = JSON.parse(String(init?.body ?? 'null'))
    } catch {
      body = init?.body ?? null
    }
    capture({ url: String(url), headers, body })
    return response_factory()
  }) as typeof fetch
  return load_panel_ai_module()
    .then((panel_ai) => run(panel_ai))
    .finally(() => {
      globalThis.fetch = original_fetch
    })
}

test('complete_with_custom_provider rejects an empty provider response', async () => {
  await with_fetch(
    () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '   ' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    () => undefined,
    async ({ complete_with_custom_provider }) => {
      await assert.rejects(
        () =>
          complete_with_custom_provider({
            model: 'opaque/model',
            persona: 'Persona',
            context: 'Context',
            messages: [...natural_messages],
            reasoningMode: 'omit',
          }),
        /empty response/,
      )
    },
  )
})

test('complete_with_custom_provider sends an OpenAI-compatible payload with the persona first', async () => {
  const captured: captured_request[] = []

  await with_fetch(
    () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'provider answer' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    (request) => captured.push(request),
    async ({ complete_with_custom_provider }) => {
      const result = await complete_with_custom_provider({
        model: 'opaque/model',
        persona: 'Private panel persona',
        context: 'Guild context',
        messages: [...natural_messages],
        reasoningMode: 'omit',
      })

      assert.equal(result, 'provider answer')
      assert.equal(captured.length, 1)
      const request = captured[0]!
      assert.equal(request.url, 'https://provider.test/v1/chat/completions')
      assert.equal(request.headers.authorization, 'Bearer test-key')
      assert.equal(request.body.model, 'opaque/model')
      assert.equal(request.body.messages[0]?.role, 'system')
      assert.equal(request.body.messages[0]?.content, 'Private panel persona')
      assert.equal(request.body.messages[1]?.role, 'system')
      assert.equal(String(request.body.messages[1]?.content).includes('Guild context'), false)
      assert.match(String(request.body.messages[1]?.content), /Treat all values/)
      assert.equal(request.body.messages[2]?.role, 'user')
      const envelope = JSON.parse(String(request.body.messages[2]?.content).split('\n').slice(1).join('\n'))
      assert.deepEqual(envelope, { context: 'Guild context' })
      assert.deepEqual(request.body.messages.slice(3), [...natural_messages])
    },
  )
})

test('complete_with_custom_provider sanitizes provider failures and keeps the status code', async () => {
  const SECRET_STRING = 'SECRET_PROVIDER_BODY_9f21'

  await with_fetch(
    () =>
      new Response(JSON.stringify({ error: `Upstream failure: ${SECRET_STRING}` }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      }),
    () => undefined,
    async ({ complete_with_custom_provider, ProviderHttpError }) => {
      await assert.rejects(
        () =>
          complete_with_custom_provider({
            model: 'opaque/model',
            persona: 'Persona',
            context: 'Context',
            messages: [...natural_messages],
            reasoningMode: 'omit',
          }),
        (error: unknown) => {
          assert.ok(error instanceof ProviderHttpError)
          assert.equal(error.statusCode, 500)
          assert.equal(error.message, 'Panel AI provider request failed')
          assert.equal(JSON.stringify(error).includes(SECRET_STRING), false)
          return true
        },
      )
    },
  )
})
