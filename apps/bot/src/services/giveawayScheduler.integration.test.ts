import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { GiveawayScheduler } from './giveawayScheduler'

test('stale giveaway finalizers cannot close suspended, cancelled, extended or edited draws', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
  const guildId=randomUUID()
  await prisma.guild.create({data:{id:guildId,name:'Giveaway test',ownerId:'owner'}})
  const scheduler=Object.create(GiveawayScheduler.prototype) as {endGiveaway:(row:unknown)=>Promise<void>}
  try {
    for(const data of [{suspended:true},{cancelled:true},{endsAt:new Date(Date.now()+60000)},{title:'Edited'}]){
      const row=await prisma.giveaway.create({data:{guildId,title:'Test',description:'Test',channelId:'channel',creatorId:'creator',maxWinners:1,endsAt:new Date(0),updatedAt:new Date(0)}})
      await prisma.giveaway.update({where:{id:row.id},data})
      await scheduler.endGiveaway({...row,entries:[]})
      assert.equal((await prisma.giveaway.findUniqueOrThrow({where:{id:row.id}})).ended,false)
      assert.equal(await prisma.discordDelivery.count({where:{guildId}}),0)
    }
    const row=await prisma.giveaway.create({data:{guildId,title:'Due',description:'Test',channelId:'channel',creatorId:'creator',maxWinners:1,endsAt:new Date(0)}})
    await Promise.all([scheduler.endGiveaway({...row,entries:[]}),scheduler.endGiveaway({...row,entries:[]})])
    assert.equal((await prisma.giveaway.findUniqueOrThrow({where:{id:row.id}})).ended,true)
    assert.equal(await prisma.discordDelivery.count({where:{guildId}}),2)
  } finally {
    await prisma.discordDelivery.deleteMany({where:{guildId}})
    await prisma.guild.delete({where:{id:guildId}})
  }
})


test('giveaway message retry keeps stable rendering and does not discard transient lookups', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
 const guildId=randomUUID()
 await prisma.guild.create({data:{id:guildId,name:'Giveaway edit test',ownerId:'owner'}})
 try{
  const row=await prisma.giveaway.create({data:{guildId,title:'Test',description:'Description',channelId:'channel',messageId:'message',creatorId:'owner',maxWinners:1,endsAt:new Date(1000),ended:true}})
  const {DiscordDeliveryScheduler}=await import('./discordDeliveryScheduler')
  const rendered:unknown[]=[]
  let fail=true
  const message={author:{id:'bot'},embeds:[{title:'🏁 Test',description:'Description'}],edit:async(p:any)=>{rendered.push(p.embeds[0].toJSON())}}
  const client={user:{id:'bot'},channels:{fetch:async()=>{
    if(fail)throw Error('temporary lookup failure')
    return {guildId,send:async()=>{},messages:{fetch:async()=>message}}
  }}}
  const scheduler=new DiscordDeliveryScheduler(client as any) as any
  const delivery={id:'delivery',guildId,kind:'giveaway_message_edit',payload:{giveawayId:row.id}}
  await assert.rejects(scheduler.deliver(delivery),/temporary lookup failure/)
  fail=false
  await scheduler.deliver(delivery)
  await scheduler.deliver(delivery)
  assert.deepEqual(rendered[0],rendered[1])
  assert.equal((rendered[0] as {title:string}).title,'🏁 Test')
  assert.equal(rendered.length,2)
 }finally{await prisma.guild.delete({where:{id:guildId}})}
})


test('giveaway deliveries reject mismatched guilds or recipients and skip cancelled draws', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
 const guildId=randomUUID(),userId=randomUUID()
 await prisma.guild.create({data:{id:guildId,name:'Giveaway scope test',ownerId:'owner'}})
 try{
  const giveaway=await prisma.giveaway.create({data:{guildId,title:'Test',description:'Test',channelId:'channel',creatorId:'owner',maxWinners:1,endsAt:new Date(0),ended:true}})
  await prisma.giveawayWinner.create({data:{giveawayId:giveaway.id,userId,username:'Winner'}})
  const {DiscordDeliveryScheduler}=await import('./discordDeliveryScheduler')
  let calls=0
  const lookup=async()=>{calls++;throw Error('unexpected Discord lookup')}
  const scheduler=new DiscordDeliveryScheduler({guilds:{fetch:lookup},users:{fetch:lookup},channels:{fetch:lookup}} as any) as any
  const row={id:'delivery',guildId,userId,payload:{giveawayId:giveaway.id,userId}}
  await assert.rejects(scheduler.deliver({...row,guildId:'other',kind:'giveaway_result'}),/scope_mismatch/)
  await assert.rejects(scheduler.deliver({...row,userId:'other',kind:'giveaway_winner_dm'}),/scope_mismatch/)
  await prisma.giveaway.update({where:{id:giveaway.id},data:{cancelled:true}})
  await scheduler.deliver({...row,kind:'giveaway_result'})
  await scheduler.deliver({...row,kind:'giveaway_winner_dm'})
  assert.equal(calls,0)
 }finally{await prisma.guild.delete({where:{id:guildId}})}
})


test('large giveaway results and winner DMs serialize within Discord embed limits', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
 const guildId=randomUUID(),userId=randomUUID()
 await prisma.guild.create({data:{id:guildId,name:'Giveaway embed test',ownerId:'owner'}})
 try{
  const giveaway=await prisma.giveaway.create({data:{guildId,title:'T'.repeat(400),description:'Test',channelId:'channel',creatorId:'owner',maxWinners:10,format:'list',endsAt:new Date(0),ended:true}})
  await prisma.giveawayWinner.createMany({data:Array.from({length:10},(_,i)=>({giveawayId:giveaway.id,userId:i===0?userId:'winner-'+i,username:'Winner',prize:'P'.repeat(1500)}))})
  const {DiscordDeliveryScheduler}=await import('./discordDeliveryScheduler')
  const rendered:any[]=[]
  const send=async(message:any)=>{rendered.push(message.embeds[0].toJSON())}
  const scheduler=new DiscordDeliveryScheduler({guilds:{fetch:async()=>({name:'Guild'})},users:{fetch:async()=>({send})},channels:{fetch:async()=>({guildId,send})}} as any) as any
  const row={id:'delivery',guildId,userId,payload:{giveawayId:giveaway.id,userId}}
  await scheduler.deliver({...row,kind:'giveaway_result'})
  await scheduler.deliver({...row,id:'dm',kind:'giveaway_winner_dm'})
  assert.equal(rendered.length,2)
  assert.ok(rendered[0].title.length<=256)
  assert.ok(rendered[0].description.length<=4096)
  assert.match(rendered[0].description,/consulte todos os vencedores no painel/)
  assert.ok(rendered[1].fields.every((field:any)=>field.value.length<=1024))
 }finally{await prisma.guild.delete({where:{id:guildId}})}
})
