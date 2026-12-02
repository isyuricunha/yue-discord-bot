import type { AiRuntimeSettings } from "./ai_runtime_settings.service";
import {
	CustomTextProviderError,
	type custom_text_completion_input,
	type custom_text_completion_result,
} from "./custom_text_provider";

export type llm_capability = "text" | "web_search" | "image_generation";

export type llm_completion_input = {
	user_prompt: string;
	capability?: llm_capability;
	history?: Array<{
		role: "user" | "assistant";
		content: string;
	}>;
};

export type llm_completion_result = {
	content: string;
};

export type discord_ai_failure_category =
	| "authentication"
	| "authorization"
	| "timeout"
	| "rate_limited"
	| "server_error"
	| "transport"
	| "not_configured"
	| "client_error"
	| "programming_error"
	| "unknown";

export type discord_ai_failure_classification = {
	eligible: boolean;
	category: discord_ai_failure_category;
	statusCode: number | null;
};

export class LlmNotConfiguredError extends Error {
	readonly code = "LLM_NOT_CONFIGURED";

	constructor() {
		super("LLM runtime is not configured");
		this.name = "LlmNotConfiguredError";
	}
}

export class DiscordAiUnavailableError extends Error {
	readonly category: discord_ai_failure_category | "settings_unavailable";
	readonly statusCode: number | null;

	constructor(
		category: discord_ai_failure_category | "settings_unavailable" = "unknown",
		statusCode: number | null = null
	) {
		super("Discord AI is unavailable");
		this.name = "DiscordAiUnavailableError";
		this.category = category;
		this.statusCode = statusCode;
	}
}

const TRANSPORT_CODES = new Set([
	"ABORT_ERR",
	"ECONNRESET",
	"ETIMEDOUT",
	"ECONNREFUSED",
	"ENOTFOUND",
	"EAI_AGAIN",
]);

type error_with_transport_metadata = Error & {
	code?: unknown;
	cause?: unknown;
	statusCode?: unknown;
	status?: unknown;
};

function transport_failure(error: Error): boolean {
	if (error instanceof CustomTextProviderError) {
		return error.is_transport_failure;
	}
	if (error.name === "AbortError") return true;

	const typed = error as error_with_transport_metadata;
	if (
		typeof typed.code === "string" &&
		TRANSPORT_CODES.has(typed.code.toUpperCase())
	) {
		return true;
	}

	return typed.cause instanceof Error ? transport_failure(typed.cause) : false;
}

function error_status_code(error: unknown): number | null {
	if (!(error instanceof Error)) return null;
	const typed = error as error_with_transport_metadata;
	for (const value of [typed.statusCode, typed.status]) {
		if (typeof value === "number" && Number.isFinite(value)) return value;
	}
	return null;
}

function classify_status(statusCode: number): discord_ai_failure_classification {
	if (statusCode === 401) {
		return { eligible: true, category: "authentication", statusCode };
	}
	if (statusCode === 403) {
		return { eligible: true, category: "authorization", statusCode };
	}
	if (statusCode === 408) {
		return { eligible: true, category: "timeout", statusCode };
	}
	if (statusCode === 429) {
		return { eligible: true, category: "rate_limited", statusCode };
	}
	if (statusCode >= 500 && statusCode <= 599) {
		return { eligible: true, category: "server_error", statusCode };
	}
	if (statusCode >= 400 && statusCode <= 499) {
		return { eligible: false, category: "client_error", statusCode };
	}
	return { eligible: false, category: "unknown", statusCode };
}

export function classify_llm_failure(
	error: unknown
): discord_ai_failure_classification {
	if (error instanceof LlmNotConfiguredError) {
		return { eligible: true, category: "not_configured", statusCode: null };
	}
	if (error instanceof Error && transport_failure(error)) {
		return { eligible: true, category: "transport", statusCode: null };
	}
	const statusCode = error_status_code(error);
	if (statusCode !== null) {
		return classify_status(statusCode);
	}
	if (error instanceof TypeError) {
		return { eligible: false, category: "programming_error", statusCode: null };
	}
	if (error instanceof Error) {
		return { eligible: false, category: "unknown", statusCode: null };
	}
	return { eligible: false, category: "unknown", statusCode: null };
}

export interface LlmTextProvider {
	create_text_completion(
		input: custom_text_completion_input
	): Promise<custom_text_completion_result>;
}

export type AiRuntimeSettingsLoader = () => Promise<AiRuntimeSettings>;

export class LlmClient {
	constructor(
		private readonly deps: {
			textProvider?: LlmTextProvider | null;
			load_settings: AiRuntimeSettingsLoader;
		}
	) {}

	async create_completion(
		input: llm_completion_input
	): Promise<llm_completion_result> {
		if (!this.deps.textProvider) throw new LlmNotConfiguredError();

		let settings: AiRuntimeSettings;
		try {
			settings = await this.deps.load_settings();
		} catch {
			throw new DiscordAiUnavailableError("settings_unavailable");
		}

		const model = settings.customProviderModel?.trim() || null;
		if (!model) throw new LlmNotConfiguredError();

		try {
			const result = await this.deps.textProvider.create_text_completion({
				user_prompt: input.user_prompt,
				model,
				reasoning_mode: settings.customProviderReasoningMode,
				capability: input.capability ?? "text",
				history: input.history,
			});
			return { content: result.content };
		} catch (error: unknown) {
			const classification = classify_llm_failure(error);
			throw new DiscordAiUnavailableError(
				classification.category,
				classification.statusCode
			);
		}
	}
}

export function create_llm_client_for_tests(input: {
	textProvider?: LlmTextProvider | null;
	load_settings?: AiRuntimeSettingsLoader;
}): LlmClient {
	return new LlmClient({
		textProvider: input.textProvider ?? null,
		load_settings:
			input.load_settings ??
			(async () => ({
				customProviderModel: "opaque-test-model",
				customProviderReasoningMode: "omit",
			})),
	});
}
