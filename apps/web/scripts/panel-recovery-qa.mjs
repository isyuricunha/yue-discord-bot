// Focused user-facing recovery and keyboard checks; the caller supplies its
// hermetic browser context. All mutations in this module are intercepted.
import assert from 'node:assert/strict'

export async function verifyPanelRecovery(context, base) {
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  const failed = new Set()
  const overrides = new Map()
  const guildId = '10002'
  const root = '/api/owner'
  const leavePath = root + '/guilds/' + guildId + '/leave'
  let leaves = 0
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() === 'POST' && path === leavePath) {
      leaves++
      return route.fulfill({ json: { success: true } })
    }
    if (failed.has(path)) return route.fulfill({ status: 503, json: { error: 'Fixture temporarily unavailable' } })
    if (overrides.has(path)) return route.fulfill({ json: overrides.get(path) })
    return route.fallback()
  })
  try {
    failed.add('/api/auth/me')
    await page.goto(base + '/owner')
    await page.getByText('Não foi possível verificar sua sessão').waitFor()
    assert.equal(await page.getByRole('heading', { name: 'Admin', exact: true }).count(), 0)
    assert.equal(new URL(page.url()).pathname, '/owner')
    failed.delete('/api/auth/me')
    await page.getByRole('button', { name: 'Tentar novamente' }).press('Enter')
    await page.getByRole('heading', { name: 'Admin', exact: true }).waitFor()
    await page.getByText('OK', { exact: true }).waitFor()

    failed.add(root + '/diagnostics')
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
    await page.getByText(/Diagnósticos indisponíveis/).waitFor()
    assert.equal(await page.getByText('OK', { exact: true }).count(), 0)
    assert.equal(await page.getByText('0', { exact: true }).count(), 0)
    failed.clear()
    overrides.set(root + '/diagnostics', { success: true, timestamp: '2026-01-01T10:00:00Z', internalBotApi: { status: 'down' }, guilds: [] })
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
    await page.getByText('Não aferido', { exact: true }).waitFor()

    await page.getByRole('tab', { name: 'Servidores', exact: true }).click()
    const leave = page.getByRole('group', { name: 'Gerenciar Comunidade de teste', exact: true }).getByRole('button', { name: 'Sair', exact: true })
    for (const accept of [false, true]) {
      const dialog = page.waitForEvent('dialog').then(async dialog => {
        assert.match(dialog.message(), /Comunidade de teste/)
        assert.match(dialog.message(), /até ser convidado de novo/)
        if (accept) await dialog.accept()
        else await dialog.dismiss()
      })
      await Promise.all([dialog, leave.press('Enter')])
      if (accept) await page.getByText('Bot saiu do servidor.', { exact: true }).waitFor()
      assert.equal(leaves, accept ? 1 : 0)
    }

    failed.add(root + '/panel-ai/metrics')
    await page.goto(base + '/owner/panel-ai')
    await page.getByText(/Métricas indisponíveis/).waitFor()
    failed.clear()
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
    await page.getByText(/100 amostra.*500/).waitFor()

    const commands = '/api/guilds/' + guildId + '/custom-commands'
    failed.add(commands)
    await page.goto(base + '/guild/' + guildId + '/custom-commands')
    await page.getByText('Não foi possível carregar os comandos').waitFor()
    assert.equal(await page.getByText('Nenhum comando criado').count(), 0)
    failed.clear()
    overrides.set(commands, [])
    await page.getByRole('button', { name: 'Tentar novamente' }).press('Enter')
    await page.getByText('Nenhum comando criado').waitFor()

    failed.add('/api/guilds/' + guildId + '/xp-config')
    await page.goto(base + '/guild/' + guildId + '/xp')
    await page.getByText('Falha ao carregar XP').waitFor()
    assert.ok(await page.getByRole('button', { name: 'Salvar', exact: true }).isDisabled())
    failed.clear()
    await page.getByRole('button', { name: 'Tentar novamente' }).click()
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(button => !button.disabled && button.textContent.trim() === 'Salvar'))

    await page.goto(base + '/rota-inexistente-de-teste')
    await page.getByRole('heading', { name: 'Página não encontrada' }).waitFor()
    await page.getByRole('link', { name: 'Ir para o início' }).press('Enter')
    await page.waitForURL(base + '/')
    await page.goto(base + '/docs/comandos')
    await page.getByRole('term').first().waitFor()
    assert.ok(await page.getByRole('term').count() > 1)
    assert.ok(await page.locator('main dl').evaluateAll(lists =>
      lists.every(list => list.clientWidth > 0 && list.scrollWidth <= list.clientWidth + 1 && list.tabIndex < 0)
    ))
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}
