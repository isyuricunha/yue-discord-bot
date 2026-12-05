import { SectionIndex } from '../components/ui/section_index'
import { Card, CardContent, CardHeader } from '../components/ui'

export default function TermsPage() {
  return (
    <div className="lumen-workspace lumen-reading lunar-legal mx-auto w-full max-w-4xl space-y-6">
      <header className="lunar-reading-hero">
        <h1 className="lumen-page-title text-foreground">Termos de Uso</h1>
        <div className="mt-1 text-sm text-muted-foreground">
          Regras e condições para usar a Yue (bot e painel).
        </div>
      </header>

      <SectionIndex sections={[{"id": "lumen-terms-summary", "label": "Resumo"}, {"id": "lumen-terms-eligibility", "label": "Elegibilidade"}, {"id": "lumen-terms-allowed", "label": "Uso permitido"}, {"id": "lumen-terms-forbidden", "label": "Uso proibido"}, {"id": "lumen-terms-availability", "label": "Disponibilidade"}, {"id": "lumen-terms-content", "label": "Conteúdo"}, {"id": "lumen-terms-contact", "label": "Contato"}, {"id": "lumen-terms-law", "label": "Lei"}, {"id": "lumen-terms-notice", "label": "Aviso"}]} />

      <Card className="lunar-reading-section">
        <CardHeader>
          <h2 id="lumen-terms-summary" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Resumo</h2>
          <div className="mt-1 text-sm text-muted-foreground">
            Ao usar o painel ou interagir com a Yue no Discord, você concorda com estes Termos.
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <div>
            A Yue é um bot multifuncional para Discord. O serviço inclui um painel web para configuração de módulos como: recepção de membros, registro de auditoria, níveis de experiência (XP), loja virtual, economia virtual e ferramentas de moderação.
          </div>
          <div>
            Estes Termos se aplicam ao uso do bot e do painel, incluindo quaisquer integrações com a plataforma Discord.
          </div>
        </CardContent>
      </Card>

      <Card className="lunar-reading-section">
        <CardHeader>
          <h2 id="lumen-terms-eligibility" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Elegibilidade e responsabilidades</h2>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <div>
            • Você deve estar em conformidade com os Termos do Discord e as regras do servidor em que usa a Yue.
          </div>
          <div>
            • Você é o único responsável pelas configurações de canais, conteúdo de mensagens, itens de loja criados e artes de fãs submetidas.
          </div>
          <div>
            • Você deve ter permissões administrativas ativas para gerenciar comandos, economia e punições diretamente no painel.
          </div>
        </CardContent>
      </Card>

      <Card className="lunar-reading-section">
        <CardHeader>
          <h2 id="lumen-terms-allowed" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Uso permitido</h2>
          <div className="mt-1 text-sm text-muted-foreground">O que você pode fazer.</div>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <div>
            Você pode usar a Yue para:
          </div>
          <div>
            • Gerenciar e moderar seu servidor com ferramentas automatizadas.
          </div>
          <div>
            • Configurar sistemas de entretenimento, como economia virtual e jogos.
          </div>
          <div>
            • Criar experiências interativas para sua comunidade.
          </div>
        </CardContent>
      </Card>

      <Card className="lunar-reading-section">
        <CardHeader>
          <h2 id="lumen-terms-forbidden" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Uso proibido</h2>
          <div className="mt-1 text-sm text-muted-foreground">O que não é permitido.</div>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <div>
            Você não pode:
          </div>
          <div>
            • Tentar explorar falhas ou burlar limites em jogos de entretenimento virtual.
          </div>
          <div>
            • Usar a Yue para assédio, spam ou coleta de dados pessoais de outros usuários.
          </div>
          <div>
            • Inserir links fraudulentos ou submeter conteúdo maliciosoabusando das ferramentas sociais.
          </div>
          <div>
            • Violar as políticas do Discord ou as leis aplicáveis.
          </div>
        </CardContent>
      </Card>

      <Card className="lunar-reading-section">
        <CardHeader>
          <h2 id="lumen-terms-availability" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Disponibilidade e mudanças</h2>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <div>
            O serviço pode sofrer alterações, interrupções ou descontinuação a qualquer momento.
          </div>
          <div>
            Podemos ajustar recursos, limites e comportamento do bot para melhorar segurança, estabilidade e conformidade.
          </div>
        </CardContent>
      </Card>

      <Card className="lunar-reading-section">
        <CardHeader>
          <h2 id="lumen-terms-content" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Conteúdo e propriedade</h2>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <div>
            Conteúdo criado por você (mensagens, configurações, textos e templates) permanece sob sua responsabilidade.
          </div>
          <div>
            O painel armazena esses dados para fornecer as funcionalidades solicitadas.
          </div>
        </CardContent>
      </Card>

      <Card className="lunar-reading-section">
        <CardHeader>
          <h2 id="lumen-terms-contact" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Contato</h2>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <div>
            Para reportar violações destes Termos ou solicitar informações, entre em contato através do servidor de suporte da Yue no Discord.
          </div>
        </CardContent>
      </Card>

      <Card className="lunar-reading-section">
        <CardHeader>
          <h2 id="lumen-terms-law" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Lei aplicável</h2>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <div>
            Estes Termos são regidos pelas leis do Brasil. Qualquer disputa será resolvida nos tribunais brasileiros.
          </div>
        </CardContent>
      </Card>

      <Card className="lunar-reading-section border-accent/20">
        <CardHeader>
          <h2 id="lumen-terms-notice" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Aviso legal</h2>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <div>
            Estes Termos não constituem aconselhamento jurídico. Se você tiver dúvidas, procure orientação profissional.
          </div>
          <div>
            Última atualização: 30/12/2025
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
