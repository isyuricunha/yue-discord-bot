import { NavLink } from 'react-router-dom'

import { ArrowUpRight } from 'lucide-react'

type extras_link = {
  to: string
  title: string
  description: string
}

const links: extras_link[] = [
  {
    to: '/extras/sobre',
    title: 'Sobre a Yue',
    description: 'O que é a Yue, como adicionar no servidor e dúvidas comuns.',
  },
  {
    to: '/extras/moderacao',
    title: 'Moderação',
    description: 'Guia rápido dos comandos e do módulo de moderação.',
  },
  {
    to: '/docs/comandos',
    title: 'Comandos',
    description: 'Lista completa de comandos do bot com exemplos.',
  },
  {
    to: '/extras/placeholders',
    title: 'Placeholders & variáveis',
    description: 'Lista de placeholders suportados em mensagens e templates.',
  },
  {
    to: '/extras/apelo-de-ban',
    title: 'Apelo de ban',
    description: 'Informações e regras sobre pedidos de revisão.',
  },
]

export default function ExtrasHomePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="lumen-page-title">Extras</h1>
        <div className="mt-1 text-sm text-muted-foreground">
          Conteúdo público com guias e FAQs sobre a Yue.
        </div>
      </div>

      <div className="lunar-topic-directory">
        {links.map((item,index) => <NavLink key={item.to} to={item.to} className="lunar-topic-link">
          <span aria-hidden="true" className="lunar-topic-number">{String(index+1).padStart(2,'0')}</span>
          <span className="min-w-0 flex-1"><strong>{item.title}</strong><span>{item.description}</span></span>
          <ArrowUpRight aria-hidden="true" className="h-5 w-5 shrink-0 text-accent"/>
        </NavLink>)}
      </div>
    </div>
  )
}
