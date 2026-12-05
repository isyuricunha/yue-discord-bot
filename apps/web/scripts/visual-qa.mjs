/**
 * Browser visual QA with hermetic API fixtures. No live Discord, database,
 * API or HTTP listener is required. Test the actual Vite production output.
 */
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const base = 'https://luminous.test'
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const out = process.env.VISUAL_QA_OUT || fileURLToPath(new URL('../e2e-output/visual-qa/', import.meta.url))
mkdirSync(out, { recursive: true })
const user = { userId: '10001', username: 'Luminous QA', discriminator: '0', avatar: null, guilds: ['10002'], isOwner: true }
const guild = { id: '10002', name: 'Comunidade de teste', icon: null, owner: true }
const mime = { '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.json':'application/json', '.webmanifest':'application/manifest+json' }

async function fixture(context, authenticated) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== base) return route.abort()
    const path = url.pathname
    if (path === '/env.js') return route.fulfill({ contentType:'application/javascript', body:'window.__ENV__ = {apiUrl: "https://luminous.test", discordClientId: "10000"}' })
    if (path === '/api/auth/me') return route.fulfill(authenticated ? {json:user} : {status:401,json:{error:'Unauthorized'}})
    if (path === '/api/bot/stats') return route.fulfill({json:{servers:12,users:4321,version:'1.0.0'}})
    if (path === '/api/guilds') return route.fulfill({json:{guilds:[guild]}})
    if (path === '/api/guilds/10002/summary') return route.fulfill({json:{guild}})
    if (path.startsWith('/api/')) return route.fulfill({status:404,json:{error:'No fixture for endpoint'}})
    const candidate = resolve(dist, '.'+path)
    if (!candidate.startsWith(resolve(dist)+sep) && candidate !== resolve(dist)) return route.abort()
    const file = existsSync(candidate) && statSync(candidate).isFile() ? candidate : resolve(dist,'index.html')
    return route.fulfill({path:file,contentType:mime[extname(file)]||'application/octet-stream'})
  })
}
const opts = process.env.CHROMIUM_EXECUTABLE ? {executablePath:process.env.CHROMIUM_EXECUTABLE} : {}
const browser = await chromium.launch({headless:true,...opts})
try {
  for (const [width,height,label] of [[1440,900,'desktop'],[768,900,'tablet'],[375,812,'mobile']]) {
    const context = await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'})
    try {
      await fixture(context,false)
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(base+'/login')
      await page.getByRole('button',{name:'Entrar com Discord para acessar o painel de controle'}).waitFor()
      await page.getByText('4.3K',{exact:true}).waitFor({timeout:10000})
      const overflow = await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
      assert.ok(overflow<=0, 'Login overflow '+label+': '+overflow)
      const tokens=await page.evaluate(()=>{const css=getComputedStyle(document.documentElement); return [css.getPropertyValue('--lumen-bg-canvas').trim(),css.getPropertyValue('--lumen-accent').trim()]})
      assert.deepEqual(tokens,['#101019','#e5ff8a'])
      assert.equal(await page.locator('.lumen-ambient').evaluate(el=>getComputedStyle(el,'::before').animationName),'none')
      await page.screenshot({path:resolve(out,'login-'+label+'.png')})
      await page.goto(base+'/privacidade')
      await page.locator('main').waitFor()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'Public shell overflow '+label)
      await page.screenshot({path:resolve(out,'public-'+label+'.png')})
      assert.deepEqual(errors,[])
      console.log('PASS public login, privacy, tokens, reduced motion '+label)
    } finally { await context.close() }

    const authContext = await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'})
    try {
      await fixture(authContext,true)
      const page = await authContext.newPage()
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.goto(base)
      await page.getByRole('button',{name:'Abrir configurações do servidor Comunidade de teste'}).waitFor()
      const trigger=page.getByRole('button',{name:'Abrir menu de navegação'})
      assert.ok(await trigger.isVisible())
      await page.screenshot({path:resolve(out,'dashboard-'+label+'.png')})
      await trigger.click()
      const atlas=page.getByRole('navigation',{name:'Atlas de módulos'})
      await atlas.waitFor()
      assert.ok(await atlas.getByRole('link',{name:'Admin'}).isVisible())
      assert.ok(await atlas.getByRole('link',{name:'Economia'}).isVisible())
      assert.ok(await page.locator('[inert]').count()>0)
      await page.screenshot({path:resolve(out,'atlas-'+label+'.png')})
      await page.keyboard.press('Escape')
      await atlas.waitFor({state:'hidden'})
      assert.ok(await trigger.evaluate(el=>el===document.activeElement),'Focus was not restored '+label)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'Dashboard overflow '+label)
      await page.getByRole('button',{name:'Abrir configurações do servidor Comunidade de teste'}).click()
      await page.getByRole('heading',{name:'Comunidade de teste'}).waitFor()
      await page.screenshot({path:resolve(out,'guild-'+label+'.png')})
      await trigger.click()
      await atlas.getByRole('link',{name:'Apoios',exact:true}).waitFor()
      assert.equal(await atlas.getByRole('link',{name:'Apoios',exact:true}).getAttribute('href'),'/guild/10002/support')
      await page.screenshot({path:resolve(out,'guild-atlas-'+label+'.png')})
      await page.keyboard.press('Escape')
      await atlas.waitFor({state:'hidden'})
      assert.equal(new URL(page.url()).pathname,'/guild/10002','Escape must not navigate away from guild')
      assert.deepEqual(errors,[])
      console.log('PASS authenticated fixture dashboard, atlas, Escape and focus '+label)
    } finally { await authContext.close() }
  }
} finally { await browser.close() }
