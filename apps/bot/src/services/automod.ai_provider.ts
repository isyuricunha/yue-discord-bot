/**
 * Whether the AI moderation flow has anything it can do for this guild config.
 * Moderation runs on the OpenAI moderation API only, so a deployment without
 * an OpenAI key can skip the whole flow.
 */
export function should_run_ai_moderation(): boolean {
  // Trim matches the API availability endpoint: a whitespace-only key is not
  // a usable provider.
  return Boolean(process.env.OPENAI_API_KEY?.trim())
}
