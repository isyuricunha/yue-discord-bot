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
