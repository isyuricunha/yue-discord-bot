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
const mime = { '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.json':'application/json', '.webmanifest':'application/manifest+json' }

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
    if (path === '/api/guilds/10002/stats') return route.fulfill({json:{totalMembers:3742,moderationActions7d:47,moderationActions30d:88,activeGiveaways:3,totalGiveaways:12,bannedWords:5,recentActions:[{id:'a',action:'warn',userId:'10011',moderatorId:'10001',reason:'Regra de teste',createdAt:'2026-12-04T12:00:00Z',userName:'Membro Alfa'},{id:'b',action:'ban',userId:'10012',moderatorId:'10001',reason:null,createdAt:'2026-12-04T12:10:00Z',userName:'Membro Beta'}],actionsByType:{warn:28,ban:3,kick:5,mute:11},chartData:[3,5,4,8,6,12,14].map((n,i)=>({date:'0'+(i+1)+'/12',newMembers:n,moderationActions:i,economy:0}))}})

    if (path === '/api/guilds/10002/automod-config') return route.fulfill({json:{config:{wordFilterEnabled:true,bannedWords:[{word:'exemplo',action:'warn'}],capsEnabled:false,linkFilterEnabled:false,linkNoRoleEnabled:false,aiModerationEnabled:false}}})
    if (path === '/api/guilds/10002/members') return route.fulfill({json:{success:true,total:2,page:1,limit:12,totalPages:1,members:[{id:'1',userId:'10011',username:'Membro Alfa',avatar:null,joinedAt:'2026-12-01T12:00:00Z',warnings:2,notes:'Nota de teste'},{id:'2',userId:'10012',username:'Membro Beta',avatar:null,joinedAt:'2026-12-01T12:00:00Z',warnings:0,notes:null}]}})
    if (path === '/api/guilds/10002/support') return route.fulfill({json:{config:{enabled:false,title:'Apoios da comunidade',description:'',reminderEnabled:true,reminderDaysBefore:3},plans:[],roleWarnings:[],connection:null,livePixEnabled:false,ownerModeAllowed:false}})
    if (path === '/api/guilds/10002/support/goal') return route.fulfill({json:{goal:{enabled:false,channelId:null,title:'Meta da comunidade',description:'Apoie os projetos gratuitos',supporterLabel:'Apoiadores',target:50,accentColor:'#d9fa7c',roleIds:[],buttonUrl:null,pinMessage:false},count:17}})
    if (path === '/api/guilds/10002/support/payments') return route.fulfill({json:{payments:[],nextCursor:null}})
    if (path === '/api/guilds/10002/support/entitlements') return route.fulfill({json:{entitlements:[],nextCursor:null}})
    if (path === '/api/guilds/10002/channels') return route.fulfill({json:{channels:[]}})
    if (path === '/api/guilds/10002/roles') return route.fulfill({json:{roles:[]}})
    if (path === '/api/guilds/10002/settings-config') return route.fulfill({json:{success:true,config:{locale:'pt-BR',timezone:'America/Sao_Paulo',prefix:'!'}}})
    if (path === '/api/guilds/10002/welcome-config') return route.fulfill({json:{success:true,config:{welcomeChannelId:null,leaveChannelId:null,welcomeMessage:'Olá!',leaveMessage:'Até logo!'}}})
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
      assert.deepEqual(tokens,['#101213','#d9fa7c'])
      assert.equal(await page.locator('.lumen-ambient').evaluate(el=>getComputedStyle(el,'::before').animationName),'none')
      await page.screenshot({path:resolve(out,'login-'+label+'.png')})
      await page.goto(base+'/privacidade')
      await page.locator('main').waitFor()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'Public shell overflow '+label)
      await page.screenshot({path:resolve(out,'public-'+label+'.png')})
      await page.goto(base+'/docs')
      await page.getByRole('heading',{name:'Documentação da Yue'}).waitFor()
      await page.getByRole('navigation',{name:'Seções da documentação'}).getByRole('link',{name:'Guias'}).click()
      await page.waitForURL('**/docs/guias')
      await page.screenshot({path:resolve(out,'docs-'+label+'.png')})
      await page.goto(base+'/extras')
      await page.getByRole('navigation',{name:'Tópicos extras'}).waitFor()
      await page.getByRole('heading',{name:'Extras',exact:true}).waitFor()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'Extras overflow '+label)
      await page.screenshot({path:resolve(out,'extras-'+label+'.png')})
      assert.deepEqual(errors,[])
      console.log('PASS public login, privacy, tokens, reduced motion '+label)
    } finally { await context.close() }

    const authContext = await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'})
    try {
      await fixture(authContext,true)
      const page = await authContext.newPage()
      page.setDefaultTimeout(10000)
      const errors=[]
      const loadedArt = new Set()
      page.on('response', response => { if (response.ok() && response.url().includes('/lunar/')) loadedArt.add(new URL(response.url()).pathname) })
      page.on('pageerror',e=>errors.push(e.message))
      page.on('dialog', dialog=>dialog.accept())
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
      await page.getByRole('heading',{name:'Painel do Servidor'}).waitFor()
      await page.getByRole('heading',{name:'Comunidade de teste'}).waitFor()
      await page.locator('.lunar-metric').getByText('3.742',{exact:true}).waitFor()
      assert.ok(await page.getByRole('img',{name:'Entradas de membros por dia nos últimos sete dias'}).isVisible())
      assert.equal(await page.getByRole('navigation',{name:'Menu principal'}).isVisible(),width>=1100)
      if (width>=1100) assert.ok(await page.getByRole('navigation',{name:'Menu principal'}).getByRole('link',{name:'Apoios',exact:true}).isVisible())

      await page.screenshot({path:resolve(out,'guild-'+label+'.png')})
      assert.ok(loadedArt.has('/lunar/moonrise.webp'),'Moon artwork did not load')
      if (width>=1100) assert.ok(loadedArt.has('/lunar/lantern.webp'),'Sidebar artwork did not load')
      await trigger.click()
      await atlas.getByRole('link',{name:'Apoios',exact:true}).waitFor()
      assert.equal(await atlas.getByRole('link',{name:'Apoios',exact:true}).getAttribute('href'),'/guild/10002/support')
      await atlas.getByRole('textbox',{name:'Filtrar módulos'}).fill('moderacao')
      assert.ok(await atlas.getByRole('link',{name:'Moderação',exact:true}).isVisible())
      assert.equal(await atlas.getByRole('link',{name:'Apoios',exact:true}).count(),0)
      await atlas.getByRole('textbox',{name:'Filtrar módulos'}).fill('sem resultado 123')
      await atlas.getByText('Nenhum módulo encontrado.').waitFor()
      await atlas.getByRole('textbox',{name:'Filtrar módulos'}).fill('')
      await page.screenshot({path:resolve(out,'guild-atlas-'+label+'.png')})
      await page.keyboard.press('Escape')
      await atlas.waitFor({state:'hidden'})
      assert.equal(new URL(page.url()).pathname,'/guild/10002','Escape must not navigate away from guild')
      for (const [route,heading,ready] of [
        ['automod','AutoMod','exemplo'], ['members','Membros','Membro Alfa'], ['support','Apoios','Apoios da comunidade'],
        ['settings','Configurações','Português (Brasil)'], ['welcome','Boas-vindas','Mensagens'],
      ]) {
        await page.goto(base+'/guild/10002/'+route)
        await page.getByRole('heading',{name:heading,exact:true}).waitFor()
        if (route==='members') await page.getByText(ready,{exact:true}).waitFor()
        if (route==='settings') await page.getByRole('button',{name:'Idioma'}).waitFor()
        if (route==='welcome') {
          await page.getByText('Olá!',{exact:true}).waitFor()
          await page.getByRole('button',{name:'Visualizar mensagem'}).click()
          await page.getByRole('heading',{name:'Visualização'}).waitFor()
          assert.ok(await page.locator('.lumen-preview-pane').isVisible())
        }
        if (route==='automod') {
          await page.getByText(ready,{exact:true}).waitFor()
          const index=page.getByRole('navigation',{name:'Seções desta página'})
          const input=page.getByPlaceholder('Digite uma palavra...')
          await input.fill('rascunho')
          await index.getByRole('button',{name:'CAPS',exact:true}).click()
          assert.ok(await page.locator('#lumen-automod-caps').evaluate(el=>el===document.activeElement))
          assert.equal(await input.inputValue(),'rascunho')
          await page.evaluate(()=>document.querySelector('.scrollbar-yue').scrollTop=0)
        }
        if (route==='support') {
          await page.getByRole('progressbar',{name:'Progresso da meta'}).waitFor()
          assert.equal(await page.getByRole('progressbar',{name:'Progresso da meta'}).getAttribute('aria-valuenow'),'34')
          await page.getByRole('navigation',{name:'Seções desta página'}).getByRole('button',{name:'Pagamentos',exact:true}).click()
          assert.ok(await page.locator('#lumen-support-payments').evaluate(el=>el===document.activeElement))
          await page.evaluate(()=>document.querySelector('.scrollbar-yue').scrollTop=0)
        }
        assert.ok(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Main overflow '+route+' '+label)
        await page.screenshot({path:resolve(out,route+'-'+label+'.png')})
      }
      assert.deepEqual(errors,[])
      console.log('PASS authenticated fixture dashboard, atlas, Escape and focus '+label)
    } finally { await authContext.close() }
  }
} finally { await browser.close() }
