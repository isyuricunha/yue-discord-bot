import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { Client, GuildMember } from 'discord.js'
import { prisma } from '@yuebot/database'
import { ModerationPersistenceService } from './moderationPersistence.service'

test('timeout reapplication retains exact expiry and never shortens a newer timeout', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'}, async()=>{
  const guildId=randomUUID(),userId=randomUUID()
  const now=Date.now(),expiresAt=new Date(now+45000)
  await prisma.guild.create({data:{id:guildId,name:'Timeout test',ownerId:'owner'}})
  await prisma.guildMember.create({data:{guildId,userId,username:'member',joinedAt:new Date()}})
  try {
    await prisma.modLog.create({data:{guildId,userId,moderatorId:'bot',action:'mute_reapply',duration:'1m',createdAt:new Date(now),metadata:{expiresAt:expiresAt.toISOString()}}})
    const calls:number[]=[]
    let current:number|null=null
    const member={id:userId,guild:{id:guildId},user:{id:userId,username:'member',avatar:null},joinedAt:new Date(),moderatable:true,
      get communicationDisabledUntilTimestamp(){return current},
      disableCommunicationUntil:async(value:number)=>{calls.push(value);current=value}
    } as unknown as GuildMember
    const service=new ModerationPersistenceService({user:{id:'bot'}} as Client)
    await service.handle_member_add(member)
    assert.deepEqual(calls,[expiresAt.getTime()])
    current=now+600000
    await service.handle_member_add(member)
    assert.deepEqual(calls,[expiresAt.getTime()])
    const logs=await prisma.modLog.findMany({where:{guildId,action:'mute_reapply'}})
    assert.equal(logs.length,2)
    assert.ok(logs.every(log=>(log.metadata as {expiresAt:string}).expiresAt===expiresAt.toISOString()))
  } finally { await prisma.guild.delete({where:{id:guildId}}) }
})
