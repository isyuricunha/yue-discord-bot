/**
 * Category taxonomy used by the AI moderation services.
 *
 * Panel thresholds and logs speak the OpenAI taxonomy.
 */

export const openai_categories = [
  'harassment',
  'harassment/threatening',
  'hate',
  'hate/threatening',
  'illicit',
  'illicit/violent',
  'self-harm',
  'self-harm/intent',
  'self-harm/instructions',
  'sexual',
  'sexual/minors',
  'violence',
  'violence/graphic',
] as const

export type openai_category = (typeof openai_categories)[number]

/** Shared result shape returned by the moderation service. */
export type moderation_result = {
  /** Whether the provider request actually ran (false: missing key or call failure). */
  ok: boolean
  flagged: boolean
  /** Categories that exceeded the configured threshold (OpenAI taxonomy). */
  triggeredCategories: openai_category[]
  /** Raw category scores, mapped to the OpenAI taxonomy. */
  scores: Record<string, number>
}
