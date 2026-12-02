import assert from "node:assert/strict";
import test from "node:test";

import type { Message } from "discord.js";

import { afkService } from "../services/afk.service";
import { autoModService } from "../services/automod.service";
import { honeypotService } from "../services/honeypot.service";
import { autoroleService } from "../services/autorole.service";
import { get_conversation_backend } from "../services/conversation_backend_factory";
import { customCommandService } from "../services/customCommand.service";
import { keywordTriggerService } from "../services/keywordTrigger.service";
import { create_llm_client_for_tests } from "../services/llm_client";
import {
	reset_llm_client_singleton_for_tests,
	set_llm_client_singleton_for_tests,
} from "../services/llm_client_singleton";
import { suggestionService } from "../services/suggestion.service";
import { xpService } from "../services/xp.service";
import { handleMessageCreate } from "./messageCreate";

type mutable_record = Record<string, unknown>;

function patch_method(
	target: object,
	name: string,
	replacement: unknown
): () => void {
	const record = target as mutable_record;
	const original = record[name];
	record[name] = replacement;
	return () => {
		record[name] = original;
	};
}

function isolate_non_ai_services(): () => void {
	const restore = [
		patch_method(honeypotService, "handle_message", async () => false),
		patch_method(autoModService, "checkMessage", async () => false),
		patch_method(afkService, "getAfk", async () => null),
		patch_method(afkService, "getAfks", async () => []),
		patch_method(autoroleService, "handle_message", async () => undefined),
		patch_method(suggestionService, "handle_message", async () => false),
		patch_method(customCommandService, "handle_message", async () => false),
		patch_method(keywordTriggerService, "handle_message", async () => undefined),
		patch_method(xpService, "handle_message", async () => undefined),
	];
	return () => {
		for (const restoreMethod of restore.reverse()) restoreMethod();
	};
}

let messageSequence = 0;

function create_message(content: string) {
	messageSequence += 1;
	const guildId = `guild-${messageSequence}`;
	const channelId = `channel-${messageSequence}`;
	const userId = `user-${messageSequence}`;
	const replies: Array<{
		content?: string;
		files?: unknown[];
		allowedMentions?: unknown;
	}> = [];
	const followUps: unknown[] = [];

	const message = {
		content,
		author: { id: userId, bot: false },
		client: { user: { id: "bot-user" } },
		guild: { id: guildId },
		guildId,
		channelId,
		mentions: { users: new Map<string, unknown>() },
		reference: null,
		channel: {
			id: channelId,
			messages: { cache: new Map<string, unknown>() },
			sendTyping: async () => undefined,
			send: async (payload: unknown) => {
				followUps.push(payload);
			},
		},
		fetchReference: async () => {
			throw new Error("No reference");
		},
		reply: async (payload: {
			content?: string;
			files?: unknown[];
			allowedMentions?: unknown;
		}) => {
			replies.push(payload);
			return undefined;
		},
	} as unknown as Message;

	return {
		message,
		replies,
		followUps,
		key: `${guildId}:${channelId}:${userId}`,
	};
}

async function cleanup_message_test(
	restoreServices: () => void,
	key: string
) {
	restoreServices();
	reset_llm_client_singleton_for_tests();
	await get_conversation_backend().clear(key);
}

test("messageCreate sends image requests as text-only image_generation capability", async (t) => {
	const restoreServices = isolate_non_ai_services();
	const state = create_message("Yue gere uma imagem de uma cidade cyberpunk");
	t.after(() => cleanup_message_test(restoreServices, state.key));

	let capturedInput: {
		user_prompt: string;
		capability: string;
		history?: unknown[];
	} | null = null;
	const client = create_llm_client_for_tests({
		textProvider: {
			create_text_completion: async (input) => {
				capturedInput = input;
				return {
					content:
						"Posso montar uma descrição e um prompt detalhado para essa imagem.",
				};
			},
		} as never,
	});
	set_llm_client_singleton_for_tests(client);

	await handleMessageCreate(state.message);

	assert.ok(capturedInput);
	assert.equal(capturedInput.capability, "image_generation");
	assert.equal(capturedInput.user_prompt, "gere uma imagem de uma cidade cyberpunk");
	assert.equal(
		JSON.stringify(capturedInput).includes("image_generation tool"),
		false
	);
	assert.equal(state.replies.length, 1);
	assert.equal(state.replies[0]?.files, undefined);
	assert.deepEqual(state.replies[0]?.allowedMentions, {
		parse: [],
		repliedUser: false,
	});

	const history = await get_conversation_backend().get_history(state.key);
	assert.deepEqual(history, [
		{ role: "user", content: "gere uma imagem de uma cidade cyberpunk" },
		{
			role: "assistant",
			content:
				"Posso montar uma descrição e um prompt detalhado para essa imagem.",
		},
	]);
});

test("messageCreate runs one local DDG request and embeds the results in the prompt", async (t) => {
	const restoreServices = isolate_non_ai_services();
	const previousFetch = globalThis.fetch;

	let fetchCalls = 0;
	globalThis.fetch = async () => {
		fetchCalls += 1;
		return new Response(
			JSON.stringify({
				AbstractText: "A stable fact from the search adapter.",
				AbstractURL: "https://example.test/source",
				RelatedTopics: [],
			}),
			{ status: 200, headers: { "content-type": "application/json" } }
		);
	};

	const state = create_message("Yue search: stable fact");
	t.after(async () => {
		globalThis.fetch = previousFetch;
		await cleanup_message_test(restoreServices, state.key);
	});

	let customPrompt = "";
	let capability = "";
	const client = create_llm_client_for_tests({
		textProvider: {
			create_text_completion: async (input) => {
				customPrompt = input.user_prompt;
				capability = input.capability;
				return { content: "General-knowledge text response." };
			},
		} as never,
	});
	set_llm_client_singleton_for_tests(client);

	await handleMessageCreate(state.message);

	assert.equal(fetchCalls, 1);
	assert.equal(capability, "text");
	assert.ok(customPrompt.includes("stable fact"));
	assert.ok(customPrompt.includes("A stable fact from the search adapter."));
	assert.equal(
		state.replies[0]?.content,
		"General-knowledge text response."
	);
	assert.equal(state.replies[0]?.content?.includes("example.test"), false);
});

test("messageCreate keeps the web_search contract when the search returns no sources", async (t) => {
	const restoreServices = isolate_non_ai_services();
	const previousFetch = globalThis.fetch;

	let fetchCalls = 0;
	globalThis.fetch = async () => {
		fetchCalls += 1;
		return new Response(
			JSON.stringify({
				AbstractText: null,
				AbstractURL: null,
				RelatedTopics: [],
			}),
			{ status: 200, headers: { "content-type": "application/json" } }
		);
	};

	const state = create_message("Yue search: empty results");
	t.after(async () => {
		globalThis.fetch = previousFetch;
		await cleanup_message_test(restoreServices, state.key);
	});

	let customPrompt = "";
	let capability = "";
	const client = create_llm_client_for_tests({
		textProvider: {
			create_text_completion: async (input) => {
				customPrompt = input.user_prompt;
				capability = input.capability;
				return { content: "I could not verify this against live sources." };
			},
		} as never,
	});
	set_llm_client_singleton_for_tests(client);

	await handleMessageCreate(state.message);

	// The DDG adapter falls back from instant answers to an HTML search, so one
	// or two fetches are both valid; what matters is the empty-result contract.
	assert.ok(fetchCalls >= 1);
	assert.equal(capability, "web_search");
	assert.equal(customPrompt, "empty results");
	assert.equal(customPrompt.includes("You are given web search results"), false);
	assert.equal(
		state.replies[0]?.content,
		"I could not verify this against live sources."
	);
});

test("messageCreate keeps source-ready text without attachments", async (t) => {
	const restoreServices = isolate_non_ai_services();
	const state = create_message("Yue hello");
	t.after(() => cleanup_message_test(restoreServices, state.key));

	const client = create_llm_client_for_tests({
		textProvider: {
			create_text_completion: async () => ({
				content: "Answer with a source: https://example.test",
			}),
		} as never,
	});
	set_llm_client_singleton_for_tests(client);

	await handleMessageCreate(state.message);

	assert.equal(
		state.replies[0]?.content,
		"Answer with a source: https://example.test"
	);
	assert.equal(state.replies[0]?.files, undefined);
	assert.deepEqual(state.replies[0]?.allowedMentions, {
		parse: [],
		repliedUser: false,
	});
});
