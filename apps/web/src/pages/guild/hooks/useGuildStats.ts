import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { getApiUrl } from '../../../env'

export interface GuildStats {
  totalMembers: number
  moderationActions7d: number
  moderationActions30d: number
  activeGiveaways: number
  totalGiveaways: number
  bannedWords: number
  recentActions: {
    id: string
    action: string
    userId: string
    moderatorId: string
    reason: string | null
    createdAt: string
    userName: string | null
  }[]
  actionsByType?: Record<string, number>
  chartData?: {
    date: string
    newMembers: number
    moderationActions: number
    economy: number
  }[]
}

export function useGuildStats(guildId: string | undefined) {
  const api = getApiUrl()
  return useQuery({
    queryKey: ['guild-stats', guildId],
    enabled: Boolean(api && guildId),
    queryFn: async () => {
      const response = await axios.get<GuildStats>(`${api}/api/guilds/${guildId}/stats`)
      return response.data
    },
  })
}
