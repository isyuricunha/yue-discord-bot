import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, test, vi, beforeEach } from 'vitest'
import axios from 'axios'

import OwnerPanelAiPage from './OwnerPanelAi'
import { getApiUrl } from '../env'

vi.mock('axios')
vi.mock('../env', () => ({
  getApiUrl: () => 'http://localhost:3000',
}))

function renderComponent() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: 0, staleTime: 0, retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <OwnerPanelAiPage />
    </QueryClientProvider>,
  )
}

describe('OwnerPanelAiPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(axios.get).mockResolvedValue({
      data: {
        settings: {
          customModel: 'opaque/test-model',
          customReasoningMode: 'omit',
          sensitiveContextEnabled: false,
        },
        runtimes: {
          customProviderConfigured: true,
        },
        catalog: {
          models: [
            { id: 'opaque/test-model', group: 'opaque', label: 'test-model' },
            { id: 'opaque/model-2', group: 'opaque', label: 'model-2' },
          ],
          syncedAt: null,
          error: null,
          refreshing: false,
        },
      },
    })
  })

  test('renders generic page title and populates initial saved settings', async () => {
    renderComponent()
    fireEvent.click(screen.getByRole("tab", { name: "Runtime e modelos" }))

    await waitFor(() => {
      expect(screen.getByText('Assistente do Painel')).toBeInTheDocument()
    })

    expect(screen.getByText('Runtime OpenAI-Compatible')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Modelo / })).toBeInTheDocument()
    expect(screen.getByText('Status do teste local:')).toBeInTheDocument()
    expect(screen.getByText('Não testado')).toBeInTheDocument()
  })

  test('reasoning selector contains exactly six exact values and accessible labels', async () => {
    renderComponent()
    fireEvent.click(screen.getByRole("tab", { name: "Runtime e modelos" }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Configuração de raciocínio / })).toBeInTheDocument()
    })

    const reasoningBtn = screen.getByRole('button', { name: /^Configuração de raciocínio / })
    fireEvent.click(reasoningBtn)

    const options = screen.getAllByRole('option')
    expect(options.length).toBe(6)
    expect(options.map((o) => o.textContent)).toEqual([
      'Padrão do modelo — não enviar parâmetro',
      'Desativado',
      'Mínimo',
      'Baixo',
      'Médio',
      'Alto',
    ])
  })

  test('save button sends exact payload fields', async () => {
    vi.mocked(axios.get).mockResolvedValue({
      data: {
        settings: {
          customModel: 'opaque/test-model',
          customReasoningMode: 'medium',
          sensitiveContextEnabled: true,
        },
        runtimes: { customProviderConfigured: true },
        catalog: {
          models: [{ id: 'opaque/test-model', group: 'opaque', label: 'test-model' }],
          syncedAt: null,
          error: null,
          refreshing: false,
        },
      },
    })
    vi.mocked(axios.put).mockResolvedValue({ data: { success: true } })

    renderComponent()
    fireEvent.click(screen.getByRole("tab", { name: "Runtime e modelos" }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Modelo / })).toHaveTextContent(
        'opaque · test-model — opaque/test-model',
      )
    })

    fireEvent.click(screen.getByRole('button', { name: 'Salvar configuração' }))

    await waitFor(() => {
      expect(axios.put).toHaveBeenCalledWith(`${getApiUrl()}/api/owner/panel-ai`, {
        customModel: 'opaque/test-model',
        customReasoningMode: 'medium',
        sensitiveContextEnabled: true,
      })
    })
  })

  test('missing model disables save', async () => {
    vi.mocked(axios.get).mockResolvedValue({
      data: {
        settings: {
          customModel: '',
          customReasoningMode: 'omit',
          sensitiveContextEnabled: false,
        },
        runtimes: { customProviderConfigured: true },
        catalog: { models: [], syncedAt: null, error: null, refreshing: false },
      },
    })

    renderComponent()
    fireEvent.click(screen.getByRole("tab", { name: "Runtime e modelos" }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Salvar configuração' })).toBeDisabled()
    })
  })

  test('model change and reasoning mode change both reset local test status', async () => {
    renderComponent()
    fireEvent.click(screen.getByRole("tab", { name: "Runtime e modelos" }))

    await waitFor(() => {
      expect(screen.getByText('Status do teste local:')).toBeInTheDocument()
    })

    expect(screen.getByText('Não testado')).toBeInTheDocument()

    const reasoningBtn = screen.getByRole('button', { name: /^Configuração de raciocínio / })
    fireEvent.click(reasoningBtn)
    const highOption = screen.getByRole('option', { name: 'Alto' })
    fireEvent.click(highOption)
    expect(screen.getByText('Não testado')).toBeInTheDocument()

    const modelBtn = screen.getByRole('button', { name: /^Modelo / })
    fireEvent.click(modelBtn)
    const model2Option = screen.getByRole('option', { name: 'opaque · model-2 — opaque/model-2' })
    fireEvent.click(model2Option)
    expect(screen.getByText('Não testado')).toBeInTheDocument()
  })

  test('testPrimary triggers primary test request', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { success: true, result: { latencyMs: 42 } } })

    renderComponent()
    fireEvent.click(screen.getByRole("tab", { name: "Runtime e modelos" }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Testar runtime' })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Testar runtime' }))

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(`${getApiUrl()}/api/owner/panel-ai/test`, { target: 'primary' })
    })
  })

  test('testCustom triggers unsaved model test request and updates local test status labels', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: { success: true, result: { target: 'custom', model: 'opaque/test-model', reasoningMode: 'high', latencyMs: 18 } },
    })

    renderComponent()
    fireEvent.click(screen.getByRole("tab", { name: "Runtime e modelos" }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Testar modelo selecionado' })).toBeInTheDocument()
    })

    // The test panel posts the settings-loaded selection; wait for the
    // settings effect to land in the model select before clicking so the
    // assertion never races the store update (flaky under CI load).
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Modelo / })).toHaveTextContent(
        'opaque · test-model — opaque/test-model',
      )
    })

    fireEvent.click(screen.getByRole('button', { name: 'Testar modelo selecionado' }))

    await waitFor(() => {
      expect(screen.getByText('Testado com sucesso')).toBeInTheDocument()
    })

    expect(axios.post).toHaveBeenCalledWith(`${getApiUrl()}/api/owner/panel-ai/test`, {
      target: 'custom',
      customModel: 'opaque/test-model',
      customReasoningMode: 'omit',
    })

    vi.mocked(axios.post).mockRejectedValueOnce(new Error('Test error'))

    fireEvent.click(screen.getByRole('button', { name: 'Testar modelo selecionado' }))

    await waitFor(() => {
      expect(screen.getByText('Último teste falhou')).toBeInTheDocument()
    })
  })
})
