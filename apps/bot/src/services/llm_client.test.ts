import assert from "node:assert/strict";
import test from "node:test";

import type { custom_text_completion_input } from "./custom_text_provider";
import { CustomTextProviderError } from "./custom_text_provider";
import {
	classify_llm_failure,
	create_llm_client_for_tests,
	DiscordAiUnavailableError,
	LlmNotConfiguredError,
	type llm_completion_input,
} from "./llm_client";
import type { AiRuntimeSettings } from "./ai_runtime_settings.service";

type provider_stub = {
	create_text_completion: (
		input: custom_text_completion_input
	) => Promise<{ content: string }>;
};

function settings(overrides: Partial<AiRuntimeSettings> = {}): AiRuntimeSettings {
	return {
		customProviderModel: "opaque/model",
		customProviderReasoningMode: "omit",
		...overrides,
	};
}

function create_provider_stub(
	behavior: (input: custom_text_completion_input) => Promise<{ content: string }>
): provider_stub {
	return { create_text_completion: behavior };
}

test("classify_llm_failure keeps strict typed eligibility", () => {
	for (const status of [401, 403, 408, 429, 500, 503, 599]) {
		const classification = classify_llm_failure(
			Object.assign(new Error("safe"), { statusCode: status })
		);
		assert.equal(classification.eligible, true);
	}

	for (const status of [400, 404, 409, 418, 422, 499]) {
		const classification = classify_llm_failure(
			Object.assign(new Error("safe"), { statusCode: status })
		);
		assert.equal(classification.eligible, false);
	}

	assert.deepEqual(classify_llm_failure(new LlmNotConfiguredError()), {
		eligible: true,
		category: "not_configured",
		statusCode: null,
	});

	const reset = Object.assign(new Error("reset"), { code: "ECONNRESET" });
	assert.deepEqual(classify_llm_failure(reset), {
		eligible: true,
		category: "transport",
		statusCode: null,
	});

	const transportCause = Object.assign(new Error("socket"), { code: "ETIMEDOUT" });
	const fetchFailure = new TypeError("fetch failed", { cause: transportCause });
	assert.equal(classify_llm_failure(fetchFailure).eligible, true);

	const abort = new Error("aborted");
	abort.name = "AbortError";
	assert.equal(classify_llm_failure(abort).eligible, true);

	assert.deepEqual(
		classify_llm_failure(new CustomTextProviderError(429)),
		{
			eligible: true,
			category: "rate_limited",
			statusCode: 429,
		}
	);
	assert.deepEqual(
		classify_llm_failure(new CustomTextProviderError(null, true)),
		{
			eligible: true,
			category: "transport",
			statusCode: null,
		}
	);
	assert.deepEqual(classify_llm_failure(new CustomTextProviderError(400)), {
		eligible: false,
		category: "client_error",
		statusCode: 400,
	});

	for (const error of [
		null,
		undefined,
		new Error("plain"),
		new TypeError("ordinary type error"),
		{ statusCode: 503 },
		{ status: 429 },
	]) {
		assert.equal(classify_llm_failure(error).eligible, false);
	}
});

test("create_completion returns the provider content on success", async () => {
	let captured: custom_text_completion_input | null = null;
	const client = create_llm_client_for_tests({
		textProvider: create_provider_stub(async (input) => {
			captured = input;
			return { content: "provider answer" };
		}) as never,
		load_settings: async () => settings(),
	});

	const history = [
		{ role: "user" as const, content: "previous question" },
		{ role: "assistant" as const, content: "previous answer" },
	];
	const input: llm_completion_input = {
		user_prompt: "natural request",
		capability: "web_search",
		history,
	};
	const result = await client.create_completion(input);

	assert.deepEqual(result, { content: "provider answer" });
	assert.deepEqual(captured, {
		user_prompt: "natural request",
		model: "opaque/model",
		reasoning_mode: "omit",
		capability: "web_search",
		history,
	});
});

test("create_completion trims the configured model", async () => {
	let captured: custom_text_completion_input | null = null;
	const client = create_llm_client_for_tests({
		textProvider: create_provider_stub(async (input) => {
			captured = input;
			return { content: "ok" };
		}) as never,
		load_settings: async () =>
			settings({
				customProviderModel: "  opaque/model  ",
				customProviderReasoningMode: "high",
			}),
	});

	await client.create_completion({ user_prompt: "q" });
	assert.equal(captured?.model, "opaque/model");
	assert.equal(captured?.reasoning_mode, "high");
});

test("create_completion throws LlmNotConfiguredError without a provider", async () => {
	const client = create_llm_client_for_tests({ textProvider: null });
	await assert.rejects(
		() => client.create_completion({ user_prompt: "q" }),
		LlmNotConfiguredError
	);
});

test("create_completion throws LlmNotConfiguredError without a configured model", async () => {
	for (const model of [null, "   "]) {
		const client = create_llm_client_for_tests({
			textProvider: create_provider_stub(async () => ({
				content: "unexpected",
			})) as never,
			load_settings: async () => settings({ customProviderModel: model }),
		});
		await assert.rejects(
			() => client.create_completion({ user_prompt: "q" }),
			(error: unknown) => {
				assert.ok(error instanceof LlmNotConfiguredError);
				return true;
			}
		);
	}
});

test("eligible provider failures become DiscordAiUnavailableError without leaking details", async () => {
	const secret = "SECRET_PROVIDER_RESPONSE";
	const client = create_llm_client_for_tests({
		textProvider: create_provider_stub(async () => {
			throw Object.assign(new Error(secret), { statusCode: 503 });
		}) as never,
		load_settings: async () => settings(),
	});

	await assert.rejects(
		() => client.create_completion({ user_prompt: "q" }),
		(error: unknown) => {
			assert.ok(error instanceof DiscordAiUnavailableError);
			assert.equal(error.category, "server_error");
			assert.equal(error.statusCode, 503);
			const serialized = JSON.stringify(error);
			assert.equal(serialized.includes(secret), false);
			assert.equal("cause" in error, false);
			return true;
		}
	);
});

test("client errors are reported but not retry-eligible", async () => {
	const client = create_llm_client_for_tests({
		textProvider: create_provider_stub(async () => {
			throw Object.assign(new Error("bad request"), { statusCode: 400 });
		}) as never,
		load_settings: async () => settings(),
	});

	await assert.rejects(
		() => client.create_completion({ user_prompt: "q" }),
		(error: unknown) => {
			assert.ok(error instanceof DiscordAiUnavailableError);
			assert.equal(error.category, "client_error");
			return true;
		}
	);
});

test("settings-loader failure is normalized without leaking database details", async () => {
	const secret = "SECRET_DATABASE_CONNECTION_STRING";
	const client = create_llm_client_for_tests({
		textProvider: create_provider_stub(async () => ({ content: "unexpected" })) as never,
		load_settings: async () => {
			throw new Error(secret);
		},
	});

	await assert.rejects(
		() => client.create_completion({ user_prompt: "question" }),
		(error: unknown) => {
			assert.ok(error instanceof DiscordAiUnavailableError);
			assert.equal(error.category, "settings_unavailable");
			assert.equal(JSON.stringify(error).includes(secret), false);
			return true;
		}
	);
});

test("unknown provider failures surface as unavailable with the unknown category", async () => {
	const secret = "SECRET_PROVIDER_BODY";
	const client = create_llm_client_for_tests({
		textProvider: create_provider_stub(async () => {
			throw new Error(secret);
		}) as never,
		load_settings: async () => settings(),
	});

	await assert.rejects(
		() => client.create_completion({ user_prompt: "q" }),
		(error: unknown) => {
			assert.ok(error instanceof DiscordAiUnavailableError);
			const serialized = JSON.stringify(error);
			assert.equal(serialized.includes(secret), false);
			assert.equal("cause" in error, false);
			return true;
		}
	);
});
