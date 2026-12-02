import { z } from 'zod'

const snowflake = z.string().regex(/^\d{17,20}$/)
export const supportGoalSchema = z.object({
  enabled: z.boolean(),
  channelId: snowflake.nullable(),
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500),
  supporterLabel: z.string().trim().min(1).max(40),
  target: z.number().int().min(1).max(1000000),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  roleIds: z.array(snowflake).max(25).transform(ids => [...new Set(ids)]),
  buttonUrl: z.string().max(512).refine(value => {
    try {
      const url = new URL(value)
      return url.protocol === 'https:' && !url.username && !url.password
    } catch { return false }
  }, 'Use a valid HTTPS URL').nullable(),
  pinMessage: z.boolean(),
}).strict().refine(data => !data.enabled || data.channelId !== null, {
  path: ['channelId'], message: 'Select a channel before enabling the goal',
})
export type SupportGoalInput = z.input<typeof supportGoalSchema>
export const defaultSupportGoal: SupportGoalInput = {
  enabled: false, channelId: null, title: 'Meta de apoiadores',
  description: 'Juntos, vamos mais longe!', supporterLabel: 'Apoiadores',
  target: 50, accentColor: '#A78BFA', roleIds: [], buttonUrl: null, pinMessage: false,
}

export function supportGoalProgress(count: number, target: number) {
  const remaining = Math.max(0, target - count)
  const percent = Math.floor(count / Math.max(1, target) * 100)
  return { remaining, percent, ratio: Math.min(1, count / Math.max(1, target)), achieved: remaining === 0 }
}
