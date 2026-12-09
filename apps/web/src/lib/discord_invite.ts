/** Installation requests no elevated permissions; guild administrators grant capabilities as needed. */
export function discordInviteUrl(clientId?: string): string | null {
  if (!clientId) return null
  const params = new URLSearchParams({ client_id: clientId, scope: 'bot applications.commands', permissions: '0' })
  return `https://discord.com/oauth2/authorize?${params}`
}
