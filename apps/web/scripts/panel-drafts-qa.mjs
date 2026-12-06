// Drive the actual router, browser connectivity, and real forms using a
// synthetic server. No real guilds are contacted or changed.
import assert from 'node:assert/strict'

async function reconnectConfig(context, page, endpoint) {
  await context.setOffline(true)
  try {
    await page.waitForFunction(() => !navigator.onLine)
    const query = page.waitForResponse(res => res.url().endsWith(endpoint) && res.ok() && res.request().method() === 'GET')
    await context.setOffline(false)
    await query
  } finally {
    await context.setOffline(false)
  }
}

export async function verifyDraftNavigation(context, base) {
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  const guild = '/guild/10002'
  const form = guild + '/honeypot'
  let savedChannel = null
  let writes = 0
  const writeGate = Promise.withResolvers()
  await page.route('**/api/guilds/10002/honeypot-config', async route => {
    if (route.request().method() === 'PUT') {
      writes++
      await writeGate.promise
      savedChannel = route.request().postDataJSON().channelId
    }
    await route.fulfill({ json: { success: true, config: { channelId: savedChannel } } })
  })
  const go = async path => {
    if (path === form) await page.getByRole('heading', { name: 'Módulos do servidor' }).waitFor()
    await page.getByRole('button', { name: 'Módulos: abrir menu de navegação' }).press('Enter')
    await page.getByRole('navigation', { name: 'Atlas de módulos' }).locator('a[href="' + path + '"]').press('Enter')
  }
  const prompt = page.getByRole('dialog', { name: 'Descartar alterações?' })
  const toggle = page.getByRole('switch', { name: 'Habilitar canal armadilha' })
  const save = page.getByRole('button', { name: 'Salvar', exact: true })
  const pending = page.getByText('Alterações pendentes', { exact: true })
  try {
    await page.goto(base + guild)
    await go(form)
    await toggle.press('Enter')
    await pending.waitFor()
    // Remote change + reconnection: only the untouched baseline is refreshed.
    savedChannel = '10003'
    await reconnectConfig(context, page, '/10002/honeypot-config')
    assert.equal(await toggle.getAttribute('aria-checked'), 'true')
    await page.getByRole('button', { name: /Canal da armadilha.*Escolher canal/ }).waitFor()
    await go(guild)
    await prompt.getByRole('button', { name: 'Continuar editando' }).press('Enter')
    await prompt.waitFor({ state: 'hidden' })
    assert.equal(new URL(page.url()).pathname, form)
    assert.equal(await toggle.getAttribute('aria-checked'), 'true')

    // POP navigation can be canceled without trapping or corrupting history.
    await page.evaluate(() => history.back())
    await prompt.waitFor()
    await page.keyboard.press('Escape')
    await prompt.waitFor({ state: 'hidden' })
    assert.equal(new URL(page.url()).pathname, form)
    assert.equal(await toggle.getAttribute('aria-checked'), 'true')
    assert.equal(writes, 0)

    const reloading = page.waitForEvent('dialog').then(async dialog => {
      assert.equal(dialog.type(), 'beforeunload')
      await dialog.dismiss()
    })
    await page.evaluate(() => { setTimeout(() => location.reload(), 0) })
    await reloading
    await pending.waitFor()
    await page.getByRole('button', { name: /Canal da armadilha/ }).press('Enter')
    await page.getByRole('option', { name: '#geral', exact: true }).click()
    await save.press('Enter')
    await go(guild)
    const saving = page.getByRole('dialog', { name: 'Salvando configurações' })
    await saving.waitFor()
    assert.equal(await saving.getByRole('button', { name: 'Descartar e sair' }).count(), 0)
    await saving.getByRole('button', { name: 'Continuar editando' }).press('Enter')
    writeGate.resolve()
    await pending.waitFor({ state: 'hidden' })
    assert.equal(savedChannel, '10004')
    assert.equal(writes, 1)

    await go(guild)
    await page.waitForURL(base + guild)
    await go(form)
    await page.getByRole('button', { name: /Canal da armadilha.*geral/ }).waitFor()
    await toggle.press('Enter')
    await pending.waitFor()
    await page.evaluate(() => { location.hash = 'rascunho' })
    await page.waitForURL(base + form + '#rascunho')
    assert.equal(await toggle.getAttribute('aria-checked'), 'false')
    assert.equal(await prompt.count(), 0)
    await go(guild)
    await prompt.getByRole('button', { name: 'Descartar e sair' }).press('Enter')
    await page.waitForURL(base + guild)
    assert.equal(writes, 1)
    await go(form)
    await page.getByRole('button', { name: /Canal da armadilha.*geral/ }).waitFor()
    assert.equal(await toggle.getAttribute('aria-checked'), 'true')
    assert.equal(await pending.count(), 0)
    // A second guild uses the same module path pattern but a new editor.
    const other = '900000000000000003'
    const otherGuild = { id: other, name: 'Comunidade com nome bastante longo', owner: true, icon: null }
    await page.route('**/api/guilds/' + other + '/summary', route => route.fulfill({ json: { guild: otherGuild } }))
    await page.route('**/api/guilds/' + other + '/honeypot-config', route => route.fulfill({ json: { config: { channelId: null } } }))
    await page.route('**/api/guilds/' + other + '/channels', route => route.fulfill({ json: { channels: [] } }))
    await page.route('**/api/guilds/' + other + '/stats', route => route.fulfill({ json: { totalMembers: 0, activeGiveaways: 0, moderationActions7d: 0, chartData: [], recentActions: [] } }))
    await page.route('**/api/guilds/' + other + '/panel-ai/history', route => route.fulfill({ json: { success: true, messages: [] } }))
    await toggle.press('Enter')
    await pending.waitFor()
    await go('/')
    await prompt.getByRole('button', { name: 'Descartar e sair' }).press('Enter')
    await page.getByRole('link', { name: /Comunidade com nome bastante longo/ }).press('Enter')
    await page.getByRole('heading', { name: 'Módulos do servidor' }).waitFor()
    await go('/guild/' + other + '/honeypot')
    await toggle.waitFor()
    assert.equal(await toggle.getAttribute('aria-checked'), 'false')
    assert.equal(await pending.count(), 0)
    assert.equal(writes, 1)

    await verifyEditorRefetch(context, page, base, pending, save)
  } finally {
    writeGate.resolve()
    await page.close()
  }
}

async function verifyEditorRefetch(context, page, base, pending, save) {
  const api = '/api/guilds/10002/'
  const layouts = [
    { route: 'antiraid', endpoint: 'antiraid-config', draftField: 'enabled', changedField: 'joinThreshold',
      label: 'Habilitar Anti-Raide', toggleTab: 'Proteção', initial: { enabled: false, joinThreshold: 10 },
      async verifyCleanField() {
        await page.getByRole('tab', { name: 'Detecção e resposta' }).click()
        await page.locator('input[type="number"][value="15"]').waitFor()
      },
    },
    { route: 'automod', endpoint: 'automod-config', draftField: 'wordFilterEnabled', changedField: 'bannedWords',
      label: 'Habilitar filtro de palavras', toggleTab: null, initial: { wordFilterEnabled: false, bannedWords: [] },
      async verifyCleanField() { await page.getByText('servidor', { exact: true }).waitFor() },
    },
    { route: 'moderation', endpoint: 'automod-config', draftField: 'aiModerationEnabled', changedField: 'muteRoleIds',
      label: 'Habilitar', toggleTab: 'Moderação por IA', initial: { aiModerationEnabled: false, muteRoleIds: [] },
      async verifyCleanField() {
        await page.getByRole('tab', { name: 'Cargos de moderação' }).click()
        await page.getByRole('button', { name: 'Remover Equipe de moderação' }).waitFor()
      },
    },
  ]
  const incoming = { joinThreshold: 15, bannedWords: [{ word: 'servidor', action: 'warn' }], muteRoleIds: ['10032'] }
  for (const entry of layouts) {
    let config = entry.initial
    let patch
    let allowSave = false
    const endpoint = api + entry.endpoint
    const fixture = async route => {
      if (route.request().method() === 'PUT') {
        patch = route.request().postDataJSON()
        if (!allowSave) return route.fulfill({ status: 503, json: { error: 'Fixture: gravação indisponível' } })
        config = { ...config, ...patch }
      }
      await route.fulfill({ json: { success: true, config } })
    }
    await page.route('**' + endpoint, fixture)
    try {
      await page.goto(base + '/guild/10002/' + entry.route)
      if (entry.toggleTab) await page.getByRole('tab', { name: entry.toggleTab, exact: true }).click()
      const toggle = page.getByRole('switch', { name: entry.label, exact: true })
      await toggle.press('Enter')
      await pending.waitFor()
      config = { ...config, [entry.changedField]: incoming[entry.changedField] }
      await reconnectConfig(context, page, endpoint)
      await entry.verifyCleanField()
      await pending.waitFor()
      if (entry.toggleTab) await page.getByRole('tab', { name: entry.toggleTab, exact: true }).click()
      assert.equal(await toggle.getAttribute('aria-checked'), 'true')
      assert.equal(await page.getByRole('dialog').count(), 0)
      await save.press('Enter')
      await page.getByText('Fixture: gravação indisponível', { exact: true }).waitFor()
      await pending.waitFor()
      allowSave = true
      await save.press('Enter')
      await pending.waitFor({ state: 'hidden' })
      assert.deepEqual(patch, { [entry.draftField]: true })
      assert.equal(await toggle.getAttribute('aria-checked'), 'true')
    } finally {
      await page.unroute('**' + endpoint, fixture)
    }
  }
}
