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
const guild = { id: '10002', name: 'Comunidade de teste', icon: null, owner: true, ownerId:'10001', addedAt:'2026-11-01T12:00:00Z' }
const populatedGuilds = [guild,...['Comunidade com nome bastante longo','Servidor de testes B','Grupo de amigos','Servidor internacional'].map((name,i)=>({id:String(900000000000000003n+BigInt(i)),name,icon:null,owner:true,ownerId:String(900000000000000020n+BigInt(i)),addedAt:'2026-11-02T12:00:00Z'}))]

const mime = { '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.json':'application/json', '.webmanifest':'application/manifest+json' }

async function fixture(context, authenticated) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== base) return route.abort()
    const path = url.pathname
    if (path.startsWith('/api/') && route.request().method() !== 'GET') return route.fulfill({status:405,json:{error:'Read-only visual fixture'}})
    if (path === '/env.js') return route.fulfill({ contentType:'application/javascript', body:'window.__ENV__ = {apiUrl: "https://luminous.test", discordClientId: "10000"}' })
    if (path === '/api/auth/me') return route.fulfill(authenticated ? {json:user} : {status:401,json:{error:'Unauthorized'}})
    if (path === '/api/bot/stats') return route.fulfill({json:{servers:12,users:4321,version:'1.0.0'}})
    if (path === '/api/guilds') return route.fulfill({json:{guilds:populatedGuilds}})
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
    const giveaway = {id:'qa-giveaway',publicId:'qa-giveaway',title:'Sorteio de demonstração',description:'Prêmios da comunidade',channelId:'10003',messageId:null,maxWinners:1,format:'list',availableItems:['Prêmio A','Prêmio B'],minChoices:1,maxChoices:2,endsAt:'2027-01-01T00:00:00Z',ended:false,cancelled:false,requiredRoleIds:[],roleChances:[],createdAt:'2026-12-01T00:00:00Z',entries:[],winners:[]}
    if (path === '/api/guilds/10002/giveaways/qa-giveaway') return route.fulfill({json:{success:true,giveaway}})
    if (path === '/api/giveaway-entry-edit/qa-token') return route.fulfill({json:{success:true,giveaway,tokenExpiresAt:'2027-01-01T00:00:00Z',entry:{userId:'10011',username:'Membro Alfa',choices:['Prêmio A']},availableItems:giveaway.availableItems}})
    if (path === '/api/guilds/10002/members/10011') return route.fulfill({json:{success:true,member:{id:'1',guildId:'10002',userId:'10011',username:'Membro Alfa',avatar:null,joinedAt:'2026-12-01T00:00:00Z',warnings:2,notes:'Nota de teste',modLogs:[]}}})
    if (path === '/api/guilds/10002/music') return route.fulfill({json:{hasSession:true,playing:true,paused:false,volume:60,current:{title:'Faixa de demonstração',uri:'https://luminous.test/demo',author:'Artista de teste',duration:200000,position:50000,thumbnail:null},queue:[]}})
    const guildFixtures = {
      'antiraid-config': {config:{enabled:false,joinThreshold:10,joinTimeWindow:60,action:'mute',exemptRoles:[]}},
      'autorole-config': {config:{enabled:false,delaySeconds:0,onlyAfterFirstMessage:false},roleIds:[]},
      'free-games-config': {config:{isEnabled:true,channelId:null,roleIds:[],platforms:[],giveawayTypes:[]}},
      'ticket-config': {config:{enabled:false,supportRoleIds:[],categoryId:null}},
      tickets: {tickets:[],nextCursor:null},
      'suggestion-config': {config:{enabled:false,channelId:null}},
      suggestions: {suggestions:[],nextCursor:null},
      'suggestions/top': {suggestions:[]},
      'starboard-config': {config:{enabled:false,channelId:null,threshold:3}},
      'starboard/posts': {posts:[],nextCursor:null},
      'xp-config': {config:{enabled:false},rewards:[]},
      'xp-me': {xp:0,level:0,position:null},
      'xp-leaderboard': {leaderboard:[],total:0},
      'modlog-config': {config:{modLogChannelId:null}},
      'announcement-config': {config:{}},
      modlogs: {logs:[],total:0},
      'honeypot-config': {config:{channelId:null}},
      'giveaway-config': {config:{}},
      giveaways: {giveaways:[]},
      'custom-commands': {commands:[]},
      triggers: {triggers:[]},
      'reaction-roles/panels': {panels:[]},
      audit: {logs:[]},
      commands: {slashCommands:[],contextMenuCommands:[]},
      'commands-config': {overrides:[]}
    }
    const suffix=path.replace('/api/guilds/10002/','')
    if (path.startsWith('/api/guilds/10002/') && Object.hasOwn(guildFixtures,suffix)) return route.fulfill({json:{success:true,...guildFixtures[suffix]}})
    const globalFixtures={
      '/api/xp/global-me':{xp:0,level:0,position:null},
      '/api/xp/global-leaderboard':{leaderboard:[],total:0},
      '/api/economy/me':{balance:'1000'},
      '/api/economy/transactions':{transactions:[],total:0},
      '/api/coinflip/stats/me':{played:0,wins:0,losses:0},
      '/api/coinflip/games':{games:[],total:0},
      '/api/badges':{badges:[]},
      '/api/fanarts':{fanArts:[],total:0},
      '/api/fanarts/pending':{fanArts:[],total:0},
      '/api/owner/guilds/blocked':{blockedGuildIds:['900000000000000004']},
      '/api/owner/diagnostics':{guilds:[],internalBotApi:{status:'up'}},
      '/api/owner/bot/presence':{presence:{status:'online',activities:[]}},
      '/api/owner/bot/app-description':{appDescription:null},
      '/api/owner/panel-ai':{settings:{},catalog:{models:[],refreshing:false},runtimes:{customProviderConfigured:false}},
      '/api/owner/panel-ai/metrics':{}
    }
    if (Object.hasOwn(globalFixtures,path)) return route.fulfill({json:{success:true,...globalFixtures[path]}})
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
  for (const [width,height,label] of [[1440,900,'desktop'],[768,900,'tablet'],[375,812,'mobile'],[1304,768,'compact-desktop']]) {
    if (process.env.VISUAL_QA_VIEWPORT && process.env.VISUAL_QA_VIEWPORT !== label) continue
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
      for(const path of ['/termos','/docs/comandos','/docs/guias','/extras/sobre','/extras/moderacao','/extras/placeholders','/extras/apelo-de-ban','/giveaways/entry/qa-token']){
        await page.goto(base+path)
        await page.locator('main').waitFor()
        await page.locator('main h1, main h2').first().waitFor()
        await page.waitForLoadState('networkidle')
        if(path.startsWith('/giveaways/entry/')) await page.getByText('Sorteio de demonstração',{exact:true}).first().waitFor()
        assert.equal(new URL(page.url()).pathname,path)
        assert.ok(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Public route overflow '+path+' '+label)
        await page.screenshot({path:resolve(out,'public'+path.replaceAll('/','-')+'-'+label+'.png')})
        console.log('PASS public route '+path+' '+label)
      }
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
      await page.getByRole('link',{name:'Abrir configurações do servidor Comunidade de teste'}).waitFor()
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
      await page.getByRole('link',{name:'Abrir configurações do servidor Comunidade de teste'}).click()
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
          const index=page.getByRole('tablist',{name:'AutoMod'})
          const input=page.getByPlaceholder('Digite uma palavra...')
          await input.fill('rascunho')
          await index.getByRole('tab',{name:'CAPS',exact:true}).click()
          assert.ok(await page.getByRole('tabpanel',{name:'CAPS'}).isVisible())
          assert.ok(!(await input.isVisible()))
          await index.getByRole('tab',{name:'Palavras',exact:true}).click()
          assert.equal(await input.inputValue(),'rascunho')
          await page.evaluate(()=>document.querySelector('.scrollbar-yue').scrollTop=0)
        }
        if (route==='support') {
          await page.getByRole('tab',{name:'Meta da comunidade'}).click()
          await page.getByRole('progressbar',{name:'Progresso da meta'}).waitFor()
          assert.equal(await page.getByRole('progressbar',{name:'Progresso da meta'}).getAttribute('aria-valuenow'),'34')
          await page.getByRole('tab',{name:'Histórico financeiro'}).click()
          assert.ok(await page.getByRole('tabpanel',{name:'Histórico financeiro'}).isVisible())
          await page.getByRole('tab',{name:'Meta da comunidade'}).click()
          await page.evaluate(()=>document.querySelector('.scrollbar-yue').scrollTop=0)
        }
        assert.ok(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Main overflow '+route+' '+label)
        await page.screenshot({path:resolve(out,route+'-'+label+'.png')})
      }
      // Broad route smoke: wait for actual route content and fixture queries, exercise every tab.
      for (const route of [
        'antiraid','honeypot','modlogs','custom-commands','keyword-triggers','audit','commands',
        'giveaways','giveaways/create','xp','autorole','tickets','suggestions','reaction-roles',
        'starboard','free-games','setup','moderation','assistant','overview','music','members/10011','giveaways/qa-giveaway',
        '/badges','/fanarts','/economy','/coinflip','/owner','/owner/panel-ai'
      ]) {
        if(process.env.VISUAL_QA_ROUTE && route!==process.env.VISUAL_QA_ROUTE) continue
        const path=route.startsWith('/')?route:'/guild/10002/'+route
        await page.goto(base+path)
        await page.locator('main').waitFor()
        await page.locator('main h1, main h2').first().waitFor()
        await page.waitForLoadState('networkidle')
        if(route==='music') await page.getByText('Faixa de demonstração',{exact:true}).waitFor()
        if(route==='members/10011') await page.getByText('Membro Alfa',{exact:true}).first().waitFor()
        if(route==='giveaways/qa-giveaway') await page.getByText('Sorteio de demonstração',{exact:true}).first().waitFor()
        const tabs=page.locator('main [role=tablist] [role=tab]')
        const count=await tabs.count()
        for(let i=0;i<count;i++){
          const tab=tabs.nth(i)
          await tab.click()
          assert.equal(await tab.getAttribute('aria-selected'),'true',path)
          const panelId=await tab.getAttribute('aria-controls')
          assert.ok(await page.locator('[id='+JSON.stringify(panelId)+']').isVisible(),path)
          assert.ok(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Tab overflow '+path+' '+label+' '+i)
        }
        if(route==='/owner'){
          await page.getByRole('tab',{name:'Servidores',exact:true}).click()
          await page.getByText('5 servidor(es)',{exact:true}).waitFor()
          const cards=page.locator('main .lumen-card').filter({has:page.getByRole('button',{name:'Copiar ID',exact:true})})
          assert.equal(await cards.count(),5)
          for(const card of await cards.all()){
            const checks=await card.evaluate(el=>{
              const rect=el.getBoundingClientRect()
              const buttons=[...el.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().width>0)
              return {count:buttons.length,failures:buttons.flatMap((b,i)=>{
                const r=b.getBoundingClientRect()
                const content=b.firstElementChild?.getBoundingClientRect()
                const overlaps=buttons.some((other,j)=>{if(i===j)return false;const o=other.getBoundingClientRect();return Math.min(r.right,o.right)-Math.max(r.left,o.left)>1&&Math.min(r.bottom,o.bottom)-Math.max(r.top,o.top)>1})
                return r.left<rect.left-1||r.right>rect.right+1||r.width<40||overlaps||(content&&(content.left<r.left-1||content.right>r.right+1))?[b.textContent.trim()]:[]
              })}
            })
            assert.equal(checks.count,8)
            assert.deepEqual(checks.failures,[],'Owner card action overflow '+label)
          }
          await page.screenshot({path:resolve(out,'owner-populated-'+label+'.png')})
          await cards.first().screenshot({path:resolve(out,'owner-card-'+label+'.png')})
          const search=page.getByRole('textbox',{name:'Buscar guild por nome, ID ou ownerId'})
          await search.fill('Servidor internacional')
          await page.getByText('1 servidor(es)',{exact:true}).waitFor()
          assert.equal(await cards.count(),1)
          await search.clear()
          await page.getByText('5 servidor(es)',{exact:true}).waitFor()
          assert.equal(await cards.count(),5)
        }
        if(count) await tabs.first().click()
        assert.equal(new URL(page.url()).pathname,path,'Unexpected redirect')
        assert.ok(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Route overflow '+path+' '+label)
        assert.deepEqual(errors,[],path)
        await page.screenshot({path:resolve(out,'route-'+route.replaceAll('/','-')+'-'+label+'.png')})
        console.log('PASS route '+path+' '+label+' tabs='+count)
      }
      assert.deepEqual(errors,[])
      console.log('PASS authenticated fixture dashboard, atlas, Escape and focus '+label)
    } finally { await authContext.close() }
  }
} finally { await browser.close() }
