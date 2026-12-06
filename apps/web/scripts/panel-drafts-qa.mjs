// Drive the actual router, a native reload, and the real form; only its
// synthetic guild's GET and PUT are intercepted here.
import assert from 'node:assert/strict'

export async function verifyDraftNavigation(context, base) {
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  const guild = '/guild/10002'
  const form = guild + '/honeypot'
  let savedChannel = null
  let writes = 0
  await page.route('**/api/guilds/10002/honeypot-config', async route => {
    if (route.request().method() === 'PUT') {
      writes++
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
  } finally {
    await page.close()
  }
}
