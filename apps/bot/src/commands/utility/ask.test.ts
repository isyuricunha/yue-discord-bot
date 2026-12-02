import assert from "node:assert/strict";
import test from "node:test";

import type { ChatInputCommandInteraction } from "discord.js";

import { create_llm_client_for_tests } from "../../services/llm_client";
import { createAskCommand } from "./ask";

function create_interaction(question: string) {
	const replies: unknown[] = [];
	const followUps: unknown[] = [];
	let deferred = false;

	const interaction = {
		options: { getString: () => question },
		reply: async (payload: unknown) => {
			replies.push(payload);
		},
		deferReply: async () => {
			deferred = true;
		},
		editReply: async (payload: unknown) => {
			replies.push(payload);
		},
		followUp: async (payload: unknown) => {
			followUps.push(payload);
		},
	} as unknown as ChatInputCommandInteraction;

	return {
		interaction,
		replies,
		followUps,
		wasDeferred: () => deferred,
	};
}

test("ask command posts provider text without runtime metadata", async () => {
	let capturedInput: unknown = null;
	const client = create_llm_client_for_tests({
		textProvider: {
			create_text_completion: async (input) => {
				capturedInput = input;
				return { content: "Paris is the capital of France." };
			},
		} as never,
	});
	const command = createAskCommand({ getLlmClient: () => client });
	const state = create_interaction("What is the capital of France?");

	await command.execute(state.interaction);

	assert.equal(state.wasDeferred(), true);
	assert.deepEqual(capturedInput, {
		user_prompt: "What is the capital of France?",
		model: "opaque-test-model",
		reasoning_mode: "omit",
		capability: "text",
		history: undefined,
	});
	assert.equal(state.replies.length, 1);
	const payload = state.replies[0] as { content: string };
	assert.equal(payload.content, "Paris is the capital of France.");
	const serialized = JSON.stringify(payload).toLowerCase();
	for (const forbidden of ["mistral", "custom", "provider", "fallback", "opaque-test-model"]) {
		assert.equal(serialized.includes(forbidden), false);
	}
});

test("ask command splits long answers across follow-ups", async () => {
	const longAnswer = "a".repeat(2_100);
	const client = create_llm_client_for_tests({
		textProvider: {
			create_text_completion: async () => ({ content: longAnswer }),
		} as never,
	});
	const command = createAskCommand({ getLlmClient: () => client });
	const state = create_interaction("hello");

	await command.execute(state.interaction);

	const first = state.replies[0] as { content: string };
	assert.ok(first.content.length <= 2_000);
	assert.equal(state.followUps.length, 1);
});

test("ask command returns a generic unavailable response on total failure", async () => {
	const secret = "SECRET_PROVIDER_RESPONSE";
	const client = create_llm_client_for_tests({
		textProvider: {
			create_text_completion: async () => {
				throw new Error(secret);
			},
		} as never,
	});
	const command = createAskCommand({ getLlmClient: () => client });
	const state = create_interaction("question");

	await command.execute(state.interaction);

	const payload = state.replies[0] as { content: string };
	assert.equal(payload.content.includes("IA indisponível"), true);
	assert.equal(payload.content.includes(secret), false);
	const serialized = JSON.stringify(payload).toLowerCase();
	for (const forbidden of ["mistral", "custom", "provider", "fallback", "model"]) {
		assert.equal(serialized.includes(forbidden), false);
	}
});

test("ask command reports an unconfigured bot without external work", async () => {
	const command = createAskCommand({ getLlmClient: () => null });
	const state = create_interaction("question");

	await command.execute(state.interaction);

	assert.equal(state.wasDeferred(), true);
	assert.equal(
		(state.replies[0] as { content: string }).content.includes("não configurada"),
		true
	);
});

test("ask command reports a missing saved model as unconfigured", async () => {
	const client = create_llm_client_for_tests({
		textProvider: {
			create_text_completion: async () => ({ content: "unexpected" }),
		} as never,
		load_settings: async () => ({
			customProviderModel: null,
			customProviderReasoningMode: "omit",
		}),
	});
	const command = createAskCommand({ getLlmClient: () => client });
	const state = create_interaction("question");

	await command.execute(state.interaction);

	assert.equal(
		(state.replies[0] as { content: string }).content,
		"❌ IA não configurada neste bot."
	);
});
