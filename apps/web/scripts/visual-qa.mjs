/**
 * Browser visual QA with hermetic API fixtures. No live Discord, database,
 * API or HTTP listener is required. Test the actual Vite production output.
 */
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { verifyPanelRecovery } from './panel-recovery-qa.mjs'
import { verifyDraftNavigation } from './panel-drafts-qa.mjs'

const base = 'https://luminous.test'
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const out = process.env.VISUAL_QA_OUT || fileURLToPath(new URL('../e2e-output/visual-qa/', import.meta.url))
mkdirSync(out, { recursive: true })
const user = { userId: '10001', username: 'Luminous QA', discriminator: '0', avatar: null, guilds: ['10002'], isOwner: true }
const guild = { id: '10002', name: 'Comunidade de teste', icon: null, owner: true, ownerId:'10001', addedAt:'2026-11-01T12:00:00Z' }
const populatedGuilds = [guild,...['Comunidade com nome bastante longo','Servidor de testes B','Grupo de amigos','Servidor internacional'].map((name,i)=>({id:String(900000000000000003n+BigInt(i)),name,icon:null,owner:true,ownerId:String(900000000000000020n+BigInt(i)),addedAt:'2026-11-02T12:00:00Z'}))]

const stamp='2026-12-01T12:00:00Z'
const longText='Uma descrição extensa da comunidade para verificar a leitura, o espaçamento e a quebra de linha em qualquer resolução.'
const roles=[{id:'10031',name:'Apoiadores da comunidade',color:14416508,position:2,managed:false},{id:'10032',name:'Equipe de moderação',color:442233,position:3,managed:false},{id:'10033',name:'Membros com um nome de cargo bastante longo',color:0,position:1,managed:false}]
const channels=[{id:'10003',name:'canal-de-anuncios-da-comunidade',type:0},{id:'10004',name:'geral',type:0},{id:'10005',name:'atendimentos',type:4},{id:'10006',name:'voz',type:2}]
const plan={id:'plan-1',name:'Apoiador de teste mensal',description:longText,amountCents:1500,durationDays:30,roleId:'10031',enabled:true,sortOrder:0,archivedAt:null,createdAt:stamp,updatedAt:stamp}
const payment={id:'payment-1',publicId:'payment-demo-0001',userId:'900000000000000011',planId:plan.id,providerAccountId:'qa',livePixPaymentId:'qa-payment',planNameSnapshot:plan.name,amountCentsSnapshot:1500,durationDaysSnapshot:30,roleIdSnapshot:plan.roleId,currency:'BRL',status:'CONFIRMED',roleSyncStatus:'SYNCED',confirmedAt:stamp,fulfilledAt:stamp,createdAt:stamp,updatedAt:stamp}
const entitlement={id:'entitlement-1',userId:payment.userId,roleId:plan.roleId,latestPlanId:plan.id,status:'ACTIVE',startsAt:stamp,expiresAt:'2027-01-01T00:00:00Z',roleSyncStatus:'SYNCED',revokedAt:null,revokedReason:null}
const suggestion={id:'suggestion-1',userId:payment.userId,sourceChannelId:'10004',sourceMessageId:'900000000000000011',messageId:'900000000000000012',content:longText,status:'pending',upvotes:123,downvotes:4,decidedAt:null,decidedByUserId:null,userName:'Membro de demonstração',decidedByUserName:null,decisionNote:null,createdAt:stamp,updatedAt:stamp}
const ticket={id:'ticket-1',userId:payment.userId,channelId:'10004',status:'closed',createdAt:stamp,closedAt:stamp,closedByUserId:'10001',userName:'Membro de demonstração',closedByUserName:'Moderador de teste',closeReason:longText}
const log={id:'log-1',guildId:'10002',action:'warn',moderatorId:'10001',moderatorName:'Moderador de teste',targetId:payment.userId,targetName:'Membro de demonstração',userId:payment.userId,reason:longText,duration:null,createdAt:stamp}
const rank=[{userId:payment.userId,username:'Membro com nome de demonstração',avatar:null,xp:12500,level:12,position:1}]
const panel={id:'panel-1',guildId:'10002',name:'Cargos da comunidade de demonstração',enabled:true,mode:'multiple',channelId:'10004',messageId:null,itemsCount:1,items:[{id:'item-1',roleId:'10031',label:'Apoiadores',emoji:'🌙',createdAt:stamp}],createdAt:stamp,updatedAt:stamp}
const badge={id:'badge-1',name:'Distintivo de demonstração',description:longText,category:'community',icon:null,hidden:false}
const art={id:'art-1',status:'approved',imageUrl:base+'/lunar/moonrise.webp',imageName:'moonrise.webp',imageSize:13248,title:'Arte da comunidade',description:longText,tags:['lua','comunidade'],reviewedByUserId:null,reviewedAt:null,reviewNote:null,createdAt:stamp,user:{id:payment.userId,username:'Artista de teste',avatar:null}}
const xpConfig={enabled:true,voiceXpEnabled:true,voiceXpRate:1,xpMode:'formula',xpPerMessage:10,xpPerVoiceMinute:5,xpBonusMinLength:20,xpBonusAmount:5,dailyXpBonusEnabled:true,dailyXpBonusAmount:50,minMessageLength:3,minUniqueLength:3,typingCps:10,xpDivisorMin:1,xpDivisorMax:5,xpCap:100,ignoredChannelIds:['10003'],ignoredRoleIds:['10033'],roleXpMultipliers:{'10031':1.5},rewardMode:'stack',levelUpChannelId:'10004',levelUpMessage:'Parabéns, {user}!',voiceXpNotificationsEnabled:true}

const mime = { '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.json':'application/json', '.webmanifest':'application/manifest+json' }

async function fixture(context, authenticated) {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== base) return route.abort()
    const path = url.pathname
    if (path.startsWith('/api/') && route.request().method() !== 'GET') {
      // Only explicit wizard and announcement-preview requests are simulated. No real writes.
      const method=route.request().method()
      if(authenticated && method==='POST' && path==='/api/owner/announcements/preview'){
        const payload=route.request().postDataJSON()
        assert.equal(payload.query,'Servidor internacional')
        assert.equal(payload.content,'Anúncio de teste')
        return route.fulfill({json:{success:true,previewId:'qa-preview',preview:{total:1,sendable:1,skipped:0}}})
      }
      const wizardPaths=['ticket-config','welcome-config','modlog-config','automod-config','autorole-config','xp-config']
      if(authenticated && ((method==='PUT'&&wizardPaths.some(x=>path==='/api/guilds/10002/'+x))||(method==='POST'&&path==='/api/guilds/10002/tickets/panel'))){
        simulatedWrites.push({method,path})
        return route.fulfill({json:{success:true,messageId:'900000000000000099'}})
      }
      return route.fulfill({status:405,json:{error:'Read-only visual fixture'}})
    }
    if (path === '/env.js') return route.fulfill({ contentType:'application/javascript', body:'window.__ENV__ = {apiUrl: "https://luminous.test", discordClientId: "10000"}' })
    if (path === '/api/auth/me') return route.fulfill(authenticated ? {json:user} : {status:401,json:{error:'Unauthorized'}})
    if (path === '/api/bot/stats') return route.fulfill({json:{servers:12,users:4321,version:'1.0.0'}})
    if (path === '/api/guilds') return route.fulfill({json:{guilds:populatedGuilds}})
    if (path === '/api/guilds/10002/summary') return route.fulfill({json:{guild}})
    if (path === '/api/guilds/10002/stats') return route.fulfill({json:{totalMembers:3742,moderationActions7d:47,moderationActions30d:88,activeGiveaways:3,totalGiveaways:12,bannedWords:5,recentActions:[{id:'a',action:'warn',userId:'10011',moderatorId:'10001',reason:'Regra de teste',createdAt:'2026-12-04T12:00:00Z',userName:'Membro Alfa'},{id:'b',action:'ban',userId:'10012',moderatorId:'10001',reason:null,createdAt:'2026-12-04T12:10:00Z',userName:'Membro Beta'}],actionsByType:{warn:28,ban:3,kick:5,mute:11},chartData:[3,5,4,8,6,12,14].map((n,i)=>({date:'0'+(i+1)+'/12',newMembers:n,moderationActions:i,economy:0}))}})

    if (path === '/api/guilds/10002/automod-config') return route.fulfill({json:{config:{wordFilterEnabled:true,bannedWords:[{word:'exemplo',action:'warn'}],capsEnabled:true,capsThreshold:70,capsMinLength:8,capsAction:'warn',linkFilterEnabled:true,linkNoRoleEnabled:true,linkBlockAll:false,linkAction:'warn',aiModerationEnabled:true,aiModerationAction:'warn',aiModerationLevel:'medium',muteRoleIds:['10032']}}})
    if (path === '/api/guilds/10002/members') return route.fulfill({json:{success:true,total:2,page:1,limit:12,totalPages:1,members:[{id:'1',userId:'10011',username:'Membro Alfa',avatar:null,joinedAt:'2026-12-01T12:00:00Z',warnings:2,notes:'Nota de teste'},{id:'2',userId:'10012',username:'Membro Beta',avatar:null,joinedAt:'2026-12-01T12:00:00Z',warnings:0,notes:null}]}})
    if (path === '/api/guilds/10002/support') return route.fulfill({json:{config:{enabled:false,title:'Apoios da comunidade',description:'',reminderEnabled:true,reminderDaysBefore:3},plans:[plan],roleWarnings:[{roleId:'10033',reason:longText}],connection:null,livePixEnabled:true,ownerModeAllowed:true}})
    if (path === '/api/guilds/10002/support/goal') return route.fulfill({json:{goal:{enabled:false,channelId:null,title:'Meta da comunidade',description:'Apoie os projetos gratuitos',supporterLabel:'Apoiadores',target:50,accentColor:'#d9fa7c',roleIds:[],buttonUrl:null,pinMessage:false},count:17}})
    if (path === '/api/guilds/10002/support/payments') return route.fulfill({json:{payments:[payment],nextCursor:null}})
    if (path === '/api/guilds/10002/support/entitlements') return route.fulfill({json:{entitlements:[entitlement],nextCursor:null}})
    if (path === '/api/guilds/10002/channels') return route.fulfill({json:{channels}})
    if (path === '/api/guilds/10002/roles') return route.fulfill({json:{roles}})
    if (path === '/api/guilds/10002/settings-config') return route.fulfill({json:{success:true,config:{locale:'pt-BR',timezone:'America/Sao_Paulo',prefix:'!'}}})
    if (path === '/api/guilds/10002/welcome-config') return route.fulfill({json:{success:true,config:{welcomeChannelId:null,leaveChannelId:null,welcomeMessage:'Olá!',leaveMessage:'Até logo!'}}})
    const giveaway = {id:'qa-giveaway',publicId:'qa-giveaway',title:'Sorteio de demonstração',description:'Prêmios da comunidade',channelId:'10003',messageId:null,maxWinners:1,format:'list',availableItems:['Prêmio A','Prêmio B'],minChoices:1,maxChoices:2,endsAt:'2027-01-01T00:00:00Z',ended:false,cancelled:false,requiredRoleIds:[],roleChances:[],createdAt:'2026-12-01T00:00:00Z',entries:[{id:'entry-1',userId:payment.userId,username:'Membro de demonstração',avatar:null,choices:['Prêmio A'],disqualified:false,createdAt:stamp}],winners:[]}
    const finishedGiveaway = {...giveaway,id:'internal-finished',publicId:'qa-finished',title:'Sorteio encerrado de teste',ended:true}
    if (path === '/api/guilds/10002/giveaways/qa-finished') return route.fulfill({json:{success:true,giveaway:finishedGiveaway}})
    if (path === '/api/guilds/10002/giveaways/qa-giveaway') return route.fulfill({json:{success:true,giveaway}})
    if (path === '/api/giveaway-entry-edit/qa-token') return route.fulfill({json:{success:true,giveaway,tokenExpiresAt:'2027-01-01T00:00:00Z',entry:{userId:'10011',username:'Membro Alfa',choices:['Prêmio A']},availableItems:giveaway.availableItems}})
    if (path === '/api/guilds/10002/members/10011') return route.fulfill({json:{success:true,member:{id:'1',guildId:'10002',userId:'10011',username:'Membro Alfa',avatar:null,joinedAt:'2026-12-01T00:00:00Z',warnings:2,notes:'Nota de teste',modLogs:[]}}})
    if (path === '/api/guilds/10002/music') return route.fulfill({json:{hasSession:true,playing:true,paused:false,volume:60,current:{title:'Faixa de demonstração',uri:'https://luminous.test/demo',author:'Artista de teste',duration:200000,position:50000,thumbnail:null},queue:[{title:longText,author:'Artista de teste',uri:base+'/demo',duration:180000}]}})
    if (path === '/api/guilds/10002/panel-ai/history') return route.fulfill({json:{success:true,messages:[{role:'user',content:'Como configurar o servidor?'},{role:'assistant',content:'## Configuração de demonstração\n\n'+longText+'\n\n- Confira as permissões.\n- Revise as configurações.'}]}})
    const guildFixtures = {
      'antiraid-config': {config:{enabled:true,joinThreshold:10,joinTimeWindow:60,action:'mute',duration:600,cooldown:60,exemptRoles:['10032'],notificationChannelId:'10003',raidActive:false,locked:false,lastRaidAt:stamp}},
      'autorole-config': {config:{enabled:true,delaySeconds:5,onlyAfterFirstMessage:false,roleIds:['10033']},roleIds:['10033']},
      'free-games-config': {config:{isEnabled:true,channelId:'10003',roleIds:['10033'],platforms:['steam'],giveawayTypes:['game'],lastCheckedAt:stamp}},
      'ticket-config': {config:{enabled:true,supportRoleIds:['10032'],categoryId:'10005',logChannelId:'10003',panelChannelId:'10004',panelMessageId:null}},
      tickets: {tickets:[ticket,{...ticket,id:'ticket-2',status:'open',closedAt:null}],nextCursor:null},
      'suggestion-config': {config:{enabled:false,channelId:null}},
      suggestions: {suggestions:[suggestion],nextCursor:null},
      'suggestions/top': {suggestions:[suggestion]},
      'starboard-config': {config:{enabled:false,channelId:null,threshold:3}},
      'starboard/posts': {posts:[{id:'star-1',sourceChannelId:'10004',sourceMessageId:payment.userId,starboardChannelId:'10003',starboardMessageId:'900000000000000099',authorId:payment.userId,starCount:24,createdAt:stamp,updatedAt:stamp}],nextCursor:null},
      'xp-config': {config:xpConfig,rewards:[{level:10,roleId:'10031'}]},
      'xp-me': {xp:12500,level:12,position:1},
      'xp-leaderboard': {leaderboard:rank,total:1},
      'modlog-config': {config:{modLogChannelId:null}},
      'announcement-config': {config:{}},
      modlogs: {logs:[log],total:1},
      'honeypot-config': {config:{channelId:null}},
      'giveaway-config': {config:{}},
      giveaways: {giveaways:[{...giveaway,_count:{entries:12,winners:1}},{...finishedGiveaway,_count:{entries:2,winners:0}}]},
      'custom-commands': [{id:'command-1',name:'comando_teste',description:longText,response:longText}],
      triggers: {triggers:[{id:'trigger-1',keyword:'demonstração',keywords:['demonstração','teste'],mediaUrl:base+'/lunar/moonrise.webp',channelId:'10004',createdBy:'10001',content:longText,replyToUser:true,createdAt:stamp}]},
      'reaction-roles/panels': {panels:[panel]}, 'reaction-roles/panels/panel-1':{panel},
      audit: {logs:[{id:'audit-1',guildId:'10002',action:'message_delete',actorUserId:'10001',targetUserId:payment.userId,targetChannelId:'10004',targetMessageId:payment.userId,data:{reason:longText},createdAt:stamp}],total:1},
      commands: {slashCommands:[{name:'comando_teste',json:{name:'comando_teste',description:longText,options:[]}}],contextMenuCommands:[{name:'Inspecionar membro',json:{name:'Inspecionar membro',type:2}}]},
      'commands-config': {overrides:[]}
    }
    const suffix=path.replace('/api/guilds/10002/','')
    if (path.startsWith('/api/guilds/10002/') && Object.hasOwn(guildFixtures,suffix)) return route.fulfill({json:Array.isArray(guildFixtures[suffix])?guildFixtures[suffix]:{success:true,...guildFixtures[suffix]}})
    const globalFixtures={
      '/api/badges/badge-1/holders':{badge,holders:[{userId:payment.userId,badgeId:badge.id,source:'manual',grantedAt:stamp,expiresAt:null,user:{id:payment.userId,username:'Portador de demonstração',avatar:null}}],total:1},
      '/api/xp/global-me':{xp:12500,level:12,position:1},
      '/api/xp/global-leaderboard':{leaderboard:rank,total:1},
      '/api/economy/me':{balance:'1000'},
      '/api/economy/transactions':{transactions:[{id:'tx-1',type:'transfer',amount:'12500',fromUserId:'10001',toUserId:payment.userId,guildId:'10002',reason:longText,metadata:null,createdAt:stamp}],total:1},
      '/api/coinflip/stats/me':{played:12,wins:7,losses:5},
      '/api/coinflip/games':{games:[{id:'game-1',status:'completed',guildId:'10002',channelId:'10004',messageId:null,challengerId:'10001',opponentId:payment.userId,betAmount:'1250',challengerSide:'heads',winnerId:'10001',resultSide:'heads',createdAt:stamp,resolvedAt:stamp,challenger:{id:'10001',username:'Jogador de teste',avatar:null},opponent:{id:payment.userId,username:'Outro jogador de teste',avatar:null}}],total:1},
      '/api/badges':{badges:[badge]},
      '/api/fanarts':{fanArts:[art],total:1},
      '/api/fanarts/pending':{fanArts:[{...art,id:'art-2',status:'pending'}],total:1},
      '/api/owner/guilds/blocked':{blockedGuildIds:['900000000000000004']},
      '/api/owner/diagnostics':{success:true,timestamp:stamp,guilds:[],internalBotApi:{status:'ok'}},
      '/api/owner/bot/presence':{presence:{status:'online',activities:[]}},
      '/api/owner/bot/app-description':{appDescription:null},
      '/api/owner/panel-ai':{settings:{customModel:'qa/model-long-name',customReasoningMode:'omit',sensitiveContextEnabled:false},catalog:{models:[{id:'qa/model-long-name',group:'Teste',label:'Modelo de demonstração com nome longo'}],refreshing:false},runtimes:{customProviderConfigured:true}},
      '/api/owner/panel-ai/metrics':{metrics:{since:stamp,turns:{total:100,ok:98,failed:2,avgLatencyMs:150,maxLatencyMs:400,latencySampleCount:100,latencySampleLimit:500}}}
    }
    if (Object.hasOwn(globalFixtures,path)) return route.fulfill({json:{success:true,...globalFixtures[path]}})
    if (path.startsWith('/api/')) { unmatched.add(path); return route.fulfill({status:404,json:{error:'No fixture for endpoint'}}) }
    const candidate = resolve(dist, '.'+path)
    if (!candidate.startsWith(resolve(dist)+sep) && candidate !== resolve(dist)) return route.abort()
    const file = existsSync(candidate) && statSync(candidate).isFile() ? candidate : resolve(dist,'index.html')
    return route.fulfill({path:file,contentType:mime[extname(file)]||'application/octet-stream'})
  })
}
const findings=[]
const unmatched=new Set()
const simulatedWrites=[]
async function verifyGiveawayLinks(context) {
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  try {
    const list = base+'/guild/10002/giveaways'
    await page.goto(list)
    for (const [i, [title, id]] of [['Sorteio de demonstração','qa-giveaway'],['Sorteio encerrado de teste','qa-finished']].entries()) {
      const target = page.getByRole('link',{name:'Abrir sorteio: '+title,exact:true})
      await target.waitFor()
      assert.equal(await target.getAttribute('href'),'/guild/10002/giveaways/'+id)
      await page.getByRole('tabpanel',{name:'Campanhas'}).focus()
      for (let step=0; step<=i; step++) await page.keyboard.press('Tab')
      assert.ok(await target.evaluate(el=>el===document.activeElement),'Giveaway link is not in keyboard order: '+title)
      await page.keyboard.press('Enter')
      await page.waitForURL(list+'/'+id)
      await page.getByText(title,{exact:true}).first().waitFor()
      await page.getByRole('button',{name:'Voltar',exact:true}).click()
      await page.waitForURL(list)
    }
  } finally { await page.close() }
}

async function audit(page,label,route){
 const details=await page.locator('main').evaluate(root=>{
  const shown=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden],[inert]')}
  const controls=[...root.querySelectorAll('button,a[href],input,select,textarea,[role=tab],[role=button]')].filter(shown)
  const errors=[]
  const name=e=>(e.getAttribute('aria-label')||e.textContent||e.getAttribute('placeholder')||e.tagName).trim().slice(0,90)
  for(const e of controls){
   const r=e.getBoundingClientRect()
   if(e.matches('button,a[href],[role=button]')&&!e.matches('[role=tab]')){
    const walk=document.createTreeWalker(e,NodeFilter.SHOW_TEXT)
    for(let n=walk.nextNode();n;n=walk.nextNode()){
     if(!n.textContent.trim()||!shown(n.parentElement))continue
     const range=document.createRange();range.selectNodeContents(n)
     for(const b of range.getClientRects()){
      if(b.width>0&&(b.left<r.left-2||b.right>r.right+2)&&!n.parentElement.closest('.truncate,[class*=line-clamp]')){errors.push({kind:'text-outside-control',label:name(e),width:Math.round(r.width),className:e.className.toString().slice(0,160)});break}
     }
    }
   }
   const card=e.closest('.lumen-card')
   if(card){const c=card.getBoundingClientRect();if(r.left<c.left-2||r.right>c.right+2){if(!e.closest('[class*=overflow-x-auto]'))errors.push({kind:'control-outside-card',label:name(e),width:Math.round(r.width)})}}
  }
  if(root.scrollWidth>root.clientWidth+1)errors.push({kind:'main-overflow',width:root.scrollWidth-root.clientWidth})
  return {controls:controls.length,errors,text:root.innerText.slice(0,15000)}
 })
 findings.push({label,route,...details})
 if(details.errors.length)console.log('LAYOUT '+route+' '+label+' '+JSON.stringify(details.errors))
}

assert.ok(!process.env.VISUAL_QA_VIEWPORT || ['desktop','compact-desktop','tablet','mobile'].includes(process.env.VISUAL_QA_VIEWPORT),'Unknown visual QA viewport')
const mode = process.env.VISUAL_QA_MODE || 'full'
assert.ok(['pr', 'full'].includes(mode), 'Unknown visual QA mode')
const opts = process.env.CHROMIUM_EXECUTABLE ? {executablePath:process.env.CHROMIUM_EXECUTABLE} : {}
const browser = await chromium.launch({headless:true,...opts})
try {
  for (const [width,height,label] of [[1440,900,'desktop'],[768,900,'tablet'],[375,812,'mobile'],[1304,768,'compact-desktop']]) {
    if (mode === 'pr' && label !== 'mobile') continue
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
      await page.getByRole('heading',{name:'Política de Privacidade'}).waitFor()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'Public shell overflow '+label)
      await page.screenshot({path:resolve(out,'public-'+label+'.png')})
      await page.goto(base+'/docs')
      await page.getByRole('heading',{name:'Documentação da Yue'}).waitFor()
      await page.getByRole('navigation',{name:'Seções da documentação'}).getByRole('link',{name:'Guias'}).click()
      await page.waitForURL('**/docs/guias')
      await page.waitForLoadState('networkidle')
      await page.screenshot({path:resolve(out,'docs-'+label+'.png')})
      await page.goto(base+'/extras')
      await page.getByRole('navigation',{name:'Tópicos extras'}).waitFor()
      await page.getByRole('heading',{name:'Extras',exact:true}).waitFor()
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'Extras overflow '+label)
      await page.screenshot({path:resolve(out,'extras-'+label+'.png')})
      for(const path of mode === 'pr' ? [] : ['/termos','/docs/comandos','/docs/guias','/extras/sobre','/extras/moderacao','/extras/placeholders','/extras/apelo-de-ban','/giveaways/entry/qa-token']){
        await page.goto(base+path)
        await page.locator('main').waitFor()
        await page.locator('main h1, main h2').first().waitFor()
        await page.waitForLoadState('networkidle')
        if(path.startsWith('/giveaways/entry/')) {
          await page.getByRole('button',{name:'Voltar',exact:true}).waitFor()
          await page.getByText('Sorteio de demonstração',{exact:true}).first().waitFor()
          assert.equal(await page.getByText(/<t:[0-9]+:R>/).count(),0)
        }
        assert.equal(new URL(page.url()).pathname,path)
        assert.ok(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Public route overflow '+path+' '+label)
        await audit(page,label,path)
        await page.screenshot({path:resolve(out,'public'+path.replaceAll('/','-')+'-'+label+'.png')})
        console.log('PASS public route '+path+' '+label)
      }
      assert.deepEqual(errors,[])
      console.log('PASS public login, privacy, tokens, reduced motion '+label)
    } finally { await context.close() }

    const authContext = await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'})
    try {
      await fixture(authContext,true)
      await verifyPanelRecovery(authContext, base)
      await verifyDraftNavigation(authContext, base)
      const page = await authContext.newPage()
      page.setDefaultTimeout(10000)
      const errors=[]
      const loadedArt = new Set()
      page.on('response', response => { if (response.ok() && response.url().includes('/lunar/')) loadedArt.add(new URL(response.url()).pathname) })
      page.on('pageerror',e=>errors.push(e.message))
      page.on('dialog', dialog=>dialog.accept())
      await page.goto(base)
      await page.getByRole('link',{name:'Comunidade de teste Proprietário do servidor'}).waitFor()
      const trigger=page.getByRole('button',{name:'Módulos: abrir menu de navegação'})
      assert.ok(await trigger.isVisible())
      await audit(page,label,'/')
      await page.screenshot({path:resolve(out,'dashboard-'+label+'.png')})
      await trigger.click()
      const atlas=page.getByRole('navigation',{name:'Atlas de módulos'})
      await atlas.waitFor()
      assert.ok(await atlas.getByRole('link',{name:'Admin'}).isVisible())
      assert.ok(await atlas.getByRole('link',{name:'Economia'}).isVisible())
      assert.ok(await page.locator('[inert]').count()>0)
      await page.screenshot({path:resolve(out,'atlas-'+label+'.png')})
      await atlas.getByRole('button',{name:'Fechar menu de navegação'}).click()
      await atlas.waitFor({state:'hidden'})
      await trigger.click()
      await atlas.waitFor()
      await page.keyboard.press('Escape')
      await atlas.waitFor({state:'hidden'})
      assert.ok(await trigger.evaluate(el=>el===document.activeElement),'Focus was not restored '+label)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'Dashboard overflow '+label)
      await page.getByRole('link',{name:'Comunidade de teste Proprietário do servidor'}).click()
      await page.getByRole('heading',{name:'Painel do Servidor'}).waitFor()
      await page.getByRole('heading',{name:'Comunidade de teste'}).waitFor()
      if (label === 'mobile') await verifyGiveawayLinks(authContext)
      if (mode === 'pr') {
        // The integrated recovery fixture already tests 503/retry. Exercise a
        // legitimate empty result separately; an API failure is not an empty list.
        await page.route(url => url.origin === base && url.pathname === '/api/guilds/10002/giveaways',
          route => route.fulfill({json:{success:true,giveaways:[],nextCursor:null}}))
        await page.goto(base+'/guild/10002/giveaways')
        await page.getByText('Nenhum sorteio criado',{exact:true}).waitFor()
        assert.equal(await page.getByText('Erro ao carregar sorteios',{exact:true}).count(),0)
        await audit(page,label,'/guild/10002/giveaways:empty')
        assert.deepEqual(errors,[])
        console.log('PASS pull request browser regression '+label)
        continue
      }
      await page.locator('.lunar-metric').getByText('3.742',{exact:true}).waitFor()
      assert.ok(await page.getByRole('img',{name:'Entradas de membros por dia nos últimos sete dias'}).isVisible())
      assert.equal(await page.getByRole('navigation',{name:'Menu principal'}).isVisible(),width>=1100)
      if (width>=1100) assert.ok(await page.getByRole('navigation',{name:'Menu principal'}).getByRole('link',{name:'Apoios',exact:true}).isVisible())

      await audit(page,label,'/guild/10002')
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
        await audit(page,label,route)
        for(const tab of await page.getByRole('tab').all()){if(await tab.isVisible()){await tab.click();await audit(page,label,route+':'+(await tab.textContent()));}}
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
        if(route==='assistant'){
          await page.getByText('Como configurar o servidor?',{exact:true}).waitFor()
          await page.getByRole('heading',{name:'Configuração de demonstração'}).waitFor()
          await page.getByRole('button',{name:'Nova conversa',exact:true}).click()
          await page.getByRole('alertdialog').waitFor()
          await audit(page,label,path+':confirmação')
          await page.keyboard.press('Escape')
          assert.equal(await page.getByRole('alertdialog').count(),0)
        }
        if(route==='setup'){
          const before=simulatedWrites.length
          for(const [step,button] of ['Concluir tickets','Concluir boas-vindas','Concluir AutoMod','Concluir autorole','Concluir XP'].entries()){
            await page.getByText('Passo '+(step+1)+' de 6',{exact:true}).waitFor()
            assert.ok(await page.locator('.lunar-wizard-steps').evaluate(el=>{const active=el.querySelector('[aria-current=step]');const a=active.getBoundingClientRect(),b=el.getBoundingClientRect();return a.left>=b.left-1&&a.right<=b.right+1}), 'Active wizard step is clipped '+label)
            await audit(page,label,path+':etapa '+(step+1))
            await page.screenshot({path:resolve(out,'wizard-'+(step+1)+'-'+label+'.png')})
            await page.getByRole('button',{name:button,exact:true}).click()
          }
          await page.getByText('Passo 6 de 6',{exact:true}).waitFor()
          assert.deepEqual(simulatedWrites.slice(before).map(x=>x.path.split('/10002/')[1]).sort(),['tickets/panel','ticket-config','welcome-config','modlog-config','automod-config','autorole-config','xp-config'].sort())
          await audit(page,label,path+':etapa 6')
        }
        if(route==='giveaways/create' || route==='giveaways/qa-giveaway') await page.getByRole('button',{name:'Voltar',exact:true}).waitFor()
        if(route==='giveaways/create'){
          await page.getByRole('button',{name:'Próximo',exact:true}).click()
          await page.getByPlaceholder('Ex: Sorteio de Nitro').fill('Sorteio de teste')
          await page.getByPlaceholder('Descreva o que está sendo sorteado...').fill(longText)
          await audit(page,label,path+':informações')
          await page.getByRole('button',{name:'Próximo',exact:true}).click()
          await audit(page,label,path+':itens')
          await page.getByRole('button',{name:'Próximo',exact:true}).click()
          await page.getByRole('heading',{name:'Configurações finais'}).waitFor()
          await audit(page,label,path+':configurações finais')
        }
        if(route==='members/10011') await page.getByText('Membro Alfa',{exact:true}).first().waitFor()
        if(route==='giveaways/qa-giveaway') await page.getByText('Sorteio de demonstração',{exact:true}).first().waitFor()
        if (route==='reaction-roles') {
          await page.locator('main [aria-haspopup=listbox]').first().click()
          await page.getByRole('option',{name:/Cargos da comunidade de demonstração/}).click()
          await page.getByText('panel-1',{exact:true}).waitFor()
          await page.waitForLoadState('networkidle')
          await audit(page,label,path+':editor')
        }
        const tabs=page.locator('main [role=tablist] [role=tab]')
        const count=await tabs.count()
        for(let i=0;i<count;i++){
          const tab=tabs.nth(i)
          await tab.click()
          assert.equal(await tab.getAttribute('aria-selected'),'true',path)
          const panelId=await tab.getAttribute('aria-controls')
          assert.ok(await page.locator('[id='+JSON.stringify(panelId)+']').isVisible(),path)
          await audit(page,label,path+':'+(await tab.textContent()))
          if (route==='/badges' && i===0) {
            await page.getByRole('button',{name:/Distintivo de demonstração/}).click()
            await audit(page,label,path+':editor')
          }
          if (route==='/badges' && i===2) {
            const field=page.getByRole('tabpanel',{name:'Portadores'}).locator('input:not([type=hidden])').first()
            await field.fill('badge-1')
            await page.getByText('Portador de demonstração',{exact:true}).waitFor()
            await audit(page,label,path+':portadores preenchidos')
          }
          if (route==='/fanarts' && i===1) {
            await page.getByRole('button',{name:/Arte da comunidade/}).click()
            await page.getByRole('button',{name:'Aprovar',exact:true}).waitFor()
            await audit(page,label,path+':revisão preenchida')
          }
          await page.screenshot({path:resolve(out,'tab-'+route.replaceAll('/','-')+'-'+i+'-'+label+'.png')})
        }
        if(route==='/owner'){
          await page.getByRole('tab',{name:'Comunicados',exact:true}).click()
          await page.getByRole('textbox',{name:'Buscar destinatários do anúncio'}).fill('Servidor internacional')
          await page.getByRole('textbox',{name:'Conteúdo do anúncio'}).fill('Anúncio de teste')
          await page.getByRole('button',{name:'Preview',exact:true}).click()
          await page.getByText('Preview ID:').waitFor()
          await page.getByRole('textbox',{name:'Confirmação de envio do anúncio'}).fill('CONFIRMAR')
          assert.ok(await page.getByRole('button',{name:'Enviar',exact:true}).isEnabled())
          await page.getByRole('textbox',{name:'Buscar destinatários do anúncio'}).clear()
          assert.ok(await page.getByRole('button',{name:'Enviar',exact:true}).isDisabled())
          await page.getByText('Prévia desatualizada. Gere uma nova prévia antes de enviar.').waitFor()
          await audit(page,label,path+':prévia desatualizada')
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
        await audit(page,label,path)
        assert.deepEqual(errors,[],path)
        await page.screenshot({path:resolve(out,'route-'+route.replaceAll('/','-')+'-'+label+'.png')})
        console.log('PASS route '+path+' '+label+' tabs='+count)
      }
      assert.deepEqual(errors,[])
      console.log('PASS authenticated fixture dashboard, atlas, Escape and focus '+label)
    } finally { await authContext.close() }
  }
} finally { await browser.close();writeFileSync(resolve(out,'layout-report-'+(process.env.VISUAL_QA_VIEWPORT||'all')+'.json'),JSON.stringify({findings,unmatched:[...unmatched],simulatedWrites},null,2)) }
assert.ok(findings.length>0,'No visual QA states executed')
assert.equal(findings.reduce((n,x)=>n+x.errors.length,0),0,'Control layout failures; see report')
assert.deepEqual([...unmatched],[],'Unexpected fixture API requests')
