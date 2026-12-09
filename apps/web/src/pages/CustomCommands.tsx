import { SectionIndex } from '../components/ui/section_index'
import { useState } from 'react'
import { Command, Edit3, MessageSquare, Plus, Save, Trash2, X } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'

import { getApiUrl } from '../env'
import { Button, Card, CardContent, EmptyState, ErrorState, FormField, Input, Skeleton, Textarea } from '../components/ui'
import { toast_error, toast_success } from '../store/toast'

const API_URL = getApiUrl()

interface CustomCommand {
  id: string
  name: string
  description: string | null
  response: string
}

export default function CustomCommandsPage() {
  const { guildId } = useParams()
  const queryClient = useQueryClient()

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [response, setResponse] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editResponse, setEditResponse] = useState('')

  // Buscando os comandos de acordo com a API
  const { data: commands, isLoading, isError, refetch } = useQuery<CustomCommand[]>({
    queryKey: ['custom-commands', guildId],
    queryFn: async () => {
      const res = await axios.get(`${API_URL}/api/guilds/${guildId}/custom-commands`)
      return res.data
    },
    enabled: !!guildId,
  })

  // Hook Mutável para a criação
  const createMutation = useMutation({
    mutationFn: async (data: { name: string; description: string; response: string }) => {
      await axios.post(`${API_URL}/api/guilds/${guildId}/custom-commands`, data)
    },
    onSuccess: () => {
      toast_success('Comando criado com sucesso.')
      setName('')
      setDescription('')
      setResponse('')
      queryClient.invalidateQueries({ queryKey: ['custom-commands', guildId] })
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || 'Erro ao criar o comando.')
    }
  })

  const updateMutation = useMutation({
    mutationFn: async (data: { id: string; name: string; description: string; response: string }) => {
      await axios.put(`${API_URL}/api/guilds/${guildId}/custom-commands/${data.id}`, {
        name: data.name,
        description: data.description,
        response: data.response,
      })
    },
    onSuccess: () => {
      toast_success('Comando atualizado.')
      setEditingId(null)
      setEditName('')
      setEditDescription('')
      setEditResponse('')
      queryClient.invalidateQueries({ queryKey: ['custom-commands', guildId] })
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || 'Erro ao atualizar o comando.')
    }
  })

  // Hook Mutável para a exclusão
  const deleteMutation = useMutation({
    mutationFn: async (commandId: string) => {
      await axios.delete(`${API_URL}/api/guilds/${guildId}/custom-commands/${commandId}`)
    },
    onSuccess: (_data, commandId) => {
      toast_success('Comando removido.')
      if (editingId === commandId) {
        setEditingId(null)
      }
      queryClient.invalidateQueries({ queryKey: ['custom-commands', guildId] })
    },
    onError: () => {
      toast_error('Erro ao deletar o comando.')
    }
  })

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !response.trim()) {
       toast_error('Nome e Resposta são campos obrigatórios.')
       return
    }
    createMutation.mutate({ name, description, response })
  }

  const startEditing = (command: CustomCommand) => {
    setEditingId(command.id)
    setEditName(command.name)
    setEditDescription(command.description ?? '')
    setEditResponse(command.response)
  }

  const cancelEditing = () => {
    setEditingId(null)
    setEditName('')
    setEditDescription('')
    setEditResponse('')
  }

  const handleUpdate = (e: React.FormEvent, commandId: string) => {
    e.preventDefault()
    if (!editName.trim() || !editResponse.trim()) {
       toast_error('Nome e Resposta são campos obrigatórios.')
       return
    }
    updateMutation.mutate({
      id: commandId,
      name: editName,
      description: editDescription,
      response: editResponse,
    })
  }

  return (
    <div className="lumen-workspace lumen-studio mx-auto w-full max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl border border-border/80 bg-surface/60 text-accent">
            <Command className="h-5 w-5" />
          </span>
          <div>
            <h1 className="lumen-page-title text-foreground">Comandos Customizados</h1>
            <div className="text-sm text-muted-foreground">Crie atalhos e respostas automáticas interagindo com a Yue</div>
          </div>
        </div>
      </div>

      <SectionIndex sections={[{"id": "lumen-customcommands-create", "label": "Criar"}, {"id": "lumen-customcommands-active", "label": "Comandos ativos"}]} />

      <div className="lunar-studio-split">
        <Card className="stagger-item border-accent/20 h-fit">
          <CardContent className="space-y-4 p-6">
            <div>
              <h2 id="lumen-customcommands-create" tabIndex={-1} className="lumen-section-heading lumen-section-target text-sm font-semibold">Novo Comando</h2>
              <div className="mt-1 text-xs text-muted-foreground">O bot responderá exatamente com esse texto.</div>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <FormField label="Nome do Comando (Gatilho)">
                <Input
                   placeholder="Ex: !regras"
                   value={name}
                   onChange={(e) => setName(e.target.value)}
                   disabled={createMutation.isPending}
                />
              </FormField>

              <FormField label="Descrição (Opcional)">
                <Input
                   placeholder="Ex: Mostra as regras do servidor"
                   value={description}
                   onChange={(e) => setDescription(e.target.value)}
                   disabled={createMutation.isPending}
                />
              </FormField>

              <FormField label="Resposta da Yue">
                <Textarea
                   placeholder="Mensagem a ser enviada..."
                   className="h-32 resize-none"
                   value={response}
                   onChange={(e) => setResponse(e.target.value)}
                   disabled={createMutation.isPending}
                />
              </FormField>

              <Button type="submit" className="w-full" disabled={createMutation.isPending}>
                <Plus className="h-4 w-4 shrink-0" />
                <span>Adicionar Comando</span>
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="stagger-item border-accent/20">
          <CardContent className="space-y-4 p-6">
            <div>
              <h2 id="lumen-customcommands-active" tabIndex={-1} className="lumen-section-heading lumen-section-target text-sm font-semibold">Comandos Ativos</h2>
              <div className="mt-1 text-xs text-muted-foreground">Lista de respostas automáticas configuradas neste servidor.</div>
            </div>

            {isLoading ? (
               <div className="space-y-3">
                 {Array.from({ length: 4 }).map((_, i) => (
                   <Skeleton key={i} className="h-20 w-full rounded-2xl" />
                 ))}
               </div>
            ) : isError ? (
               <ErrorState title="Não foi possível carregar os comandos" onAction={() => void refetch()} />
            ) : !commands?.length ? (
               <EmptyState title="Nenhum comando criado" description="Adicione seu primeiro comando ao lado." />
            ) : (
              <div className="space-y-3">
                {commands.map((cmd) => (
                  <div key={cmd.id} className="rounded-2xl border border-border/70 bg-surface/30 px-4 py-3">
                    {editingId === cmd.id ? (
                      <form onSubmit={(e) => handleUpdate(e, cmd.id)} className="space-y-3">
                        <div className="grid gap-3 md:grid-cols-2">
                          <FormField label="Nome do Comando">
                            <Input
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              disabled={updateMutation.isPending}
                            />
                          </FormField>
                          <FormField label="Descrição">
                            <Input
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              disabled={updateMutation.isPending}
                            />
                          </FormField>
                        </div>
                        <FormField label="Resposta da Yue">
                          <Textarea
                            className="h-28 resize-none"
                            value={editResponse}
                            onChange={(e) => setEditResponse(e.target.value)}
                            disabled={updateMutation.isPending}
                          />
                        </FormField>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={cancelEditing}
                            disabled={updateMutation.isPending}
                          >
                            <X className="h-4 w-4" />
                            <span>Cancelar</span>
                          </Button>
                          <Button type="submit" size="sm" disabled={updateMutation.isPending}>
                            <Save className="h-4 w-4" />
                            <span>Salvar</span>
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                             <MessageSquare className="h-4 w-4 text-accent" />
                             <span className="font-semibold text-sm">{cmd.name}</span>
                          </div>
                          {cmd.description && <div className="mt-1 text-xs font-medium text-muted-foreground">{cmd.description}</div>}
                          <div className="mt-2 text-xs text-foreground/80 bg-background/50 p-2 rounded-lg border border-border/50">
                            {cmd.response}
                          </div>
                        </div>

                        <div className="flex shrink-0 gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => startEditing(cmd)}
                            disabled={deleteMutation.isPending}
                            aria-label="Editar comando"
                          >
                            <Edit3 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => deleteMutation.mutate(cmd.id)}
                            disabled={deleteMutation.isPending}
                            className="text-danger hover:text-danger hover:bg-danger/10"
                            aria-label="Deletar comando"
                          >
                             <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
