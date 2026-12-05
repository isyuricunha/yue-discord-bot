import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { ChannelType, PermissionFlagsBits, type Client } from 'discord.js'
import { prisma } from '@yuebot/database'
import { SupportGoalScheduler } from './supportGoalScheduler'

test('concurrent goal publication snapshots reserve a single new nonce in PostgreSQL', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
 const guildId=randomUUID(),channelId=randomUUID()
 await prisma.guild.create({data:{id:guildId,name:'Goal test',ownerId:'owner'}})
 try {
  const snapshot=await prisma.guildSupportGoal.create({data:{guildId,channelId,enabled:true}})
  const nonces:string[]=[]
  const channel={
    id:channelId,guildId,type:ChannelType.GuildText,
    permissionsFor:()=>({has:(permission:bigint)=>permission!==PermissionFlagsBits.AttachFiles}),
    send:async(payload:{nonce:string;enforceNonce:boolean})=>{
      assert.equal(payload.enforceNonce,true)
      nonces.push(payload.nonce)
      return {id:'message',author:{id:'bot'},pinned:false}
    },
  }
  const client={user:{id:'bot'},channels:{fetch:async()=>channel}} as unknown as Client
  const workers=Array.from({length:8},()=>new SupportGoalScheduler(client) as any)
  await Promise.all(workers.map(worker=>worker.update(snapshot)))
  assert.equal(nonces.length,1)
  const saved=await prisma.guildSupportGoal.findUniqueOrThrow({where:{guildId}})
  assert.equal(saved.messageId,'message')
  assert.equal(saved.pendingNonce,null)
  assert.equal(saved.publishedChannelId,channelId)
 } finally {await prisma.guild.delete({where:{id:guildId}})}
})
