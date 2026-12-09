import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { Card, CardContent } from '../../components/ui'

type chart_point = {
  date: string
  newMembers: number
  moderationActions: number
  economy: number
}

type props = {
  data: chart_point[]
}

export default function OverviewCharts({ data }: props) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardContent className="p-6">
          <div className="mb-4 text-sm font-medium">Ingresso de Membros (7 dias)</div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height={256}>
              <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorMembers" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--lumen-info)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--lumen-info)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--lumen-border-default)" vertical={false} />
                <XAxis dataKey="date" stroke="var(--lumen-text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--lumen-text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `${value}`} />
                <Tooltip
                  contentStyle={{ backgroundColor: 'var(--lumen-bg-popover)', borderColor: 'var(--lumen-border-default)', borderRadius: 'var(--lumen-radius-popover)', boxShadow: 'var(--lumen-floating-shadow)' }}
                  itemStyle={{ color: 'var(--lumen-text-normal)' }}
                />
                <Area type="monotone" dataKey="newMembers" name="Novos Membros" stroke="var(--lumen-info)" fillOpacity={1} fill="url(#colorMembers)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <div className="mb-4 text-sm font-medium">Economia & Moderação (7 dias)</div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height={256}>
              <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorEcon" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--lumen-accent)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--lumen-accent)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorMod" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--lumen-danger)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--lumen-danger)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--lumen-border-default)" vertical={false} />
                <XAxis dataKey="date" stroke="var(--lumen-text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--lumen-text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `${value}`} />
                <Tooltip
                  contentStyle={{ backgroundColor: 'var(--lumen-bg-popover)', borderColor: 'var(--lumen-border-default)', borderRadius: 'var(--lumen-radius-popover)', boxShadow: 'var(--lumen-floating-shadow)' }}
                  itemStyle={{ color: 'var(--lumen-text-normal)' }}
                />
                <Area type="monotone" dataKey="economy" name="Transações Globais" stroke="var(--lumen-accent)" fillOpacity={1} fill="url(#colorEcon)" />
                <Area type="monotone" dataKey="moderationActions" name="Ações de Mod." stroke="var(--lumen-danger)" fillOpacity={1} fill="url(#colorMod)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
