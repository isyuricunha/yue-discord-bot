import { prisma } from "@yuebot/database";
import {
	normalize_custom_provider_reasoning_mode,
	type custom_provider_reasoning_mode,
} from "@yuebot/shared";

export type AiRuntimeSettings = {
	customProviderModel: string | null;
	customProviderReasoningMode: custom_provider_reasoning_mode;
};

type AiRuntimeSettingsRow = {
	customProviderModel: string | null;
	customProviderReasoningMode: string;
};

const AI_RUNTIME_SETTINGS_QUERY = {
	where: { id: "global" },
	select: {
		customProviderModel: true,
		customProviderReasoningMode: true,
	},
} as const;

export type AiRuntimeSettingsReader = (
	query: typeof AI_RUNTIME_SETTINGS_QUERY
) => Promise<AiRuntimeSettingsRow | null>;

const default_reader: AiRuntimeSettingsReader = (query) =>
	prisma.botSettings.findUnique(query);

function unconfigured_settings(): AiRuntimeSettings {
	return {
		customProviderModel: null,
		customProviderReasoningMode: "omit",
	};
}

export async function load_ai_runtime_settings(
	readSettings: AiRuntimeSettingsReader = default_reader
): Promise<AiRuntimeSettings> {
	try {
		const row = await readSettings(AI_RUNTIME_SETTINGS_QUERY);
		if (!row) return unconfigured_settings();

		const model = row.customProviderModel?.trim() || null;
		return {
			customProviderModel: model,
			customProviderReasoningMode:
				normalize_custom_provider_reasoning_mode(
					row.customProviderReasoningMode
				),
		};
	} catch {
		return unconfigured_settings();
	}
}
