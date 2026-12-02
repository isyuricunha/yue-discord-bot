import { logger } from "../utils/logger";
import { load_ai_runtime_settings } from "./ai_runtime_settings.service";
import {
	CustomTextProvider,
	get_discord_ai_chat_timeout_ms,
	request_json,
} from "./custom_text_provider";
import { load_discord_ai_system_prompt } from "./discord_ai_system_prompt";
import { LlmClient } from "./llm_client";

let cached: LlmClient | null | undefined;

function summarize_llm_env_config(): {
	provider: { enabled: boolean };
} {
	const baseUrl = process.env.CUSTOM_PROVIDER_BASE_URL?.trim() ?? "";
	return {
		provider: { enabled: baseUrl.length > 0 },
	};
}

export function reset_llm_client_singleton_for_tests(): void {
	cached = undefined;
}

export function set_llm_client_singleton_for_tests(
	client: LlmClient | null
): void {
	cached = client;
}

export function get_llm_client(): LlmClient | null {
	if (cached !== undefined) return cached;

	logger.info(
		{ llm: summarize_llm_env_config() },
		"LLM config loaded (safe summary)"
	);

	const baseUrl = process.env.CUSTOM_PROVIDER_BASE_URL?.trim() ?? "";
	if (!baseUrl) {
		cached = null;
		return cached;
	}

	const textProvider = new CustomTextProvider({
		base_url: baseUrl,
		api_key: process.env.CUSTOM_PROVIDER_API_KEY ?? "",
		fetch_json: request_json,
		timeout_ms: get_discord_ai_chat_timeout_ms(),
		system_prompt: load_discord_ai_system_prompt,
	});

	logger.info(
		{
			providers: {
				custom: true,
			},
		},
		"LLM client initialized"
	);

	cached = new LlmClient({
		textProvider,
		load_settings: load_ai_runtime_settings,
	});

	return cached;
}
