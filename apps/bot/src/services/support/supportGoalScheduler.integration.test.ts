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


test('moving a goal retires its old message without clearing a concurrent new publication', {skip:process.env.RUN_DATABASE_INTEGRATION==='1'?false:true},async()=>{
 const guildId=randomUUID(),oldChannel=randomUUID(),newChannel=randomUUID()
 await prisma.guild.create({data:{id:guildId,name:'Goal move test',ownerId:'owner'}})
 try{
  const snapshot=await prisma.guildSupportGoal.create({data:{guildId,channelId:newChannel,enabled:true,publishedChannelId:oldChannel,messageId:'old-message'}})
  let sends=0
  const oldMessage={id:'old-message',author:{id:'bot'},pinned:false,edit:async()=>{}}
  const makeChannel=(id:string)=>({id,guildId,type:ChannelType.GuildText,permissionsFor:()=>({has:(p:bigint)=>p!==PermissionFlagsBits.AttachFiles}),messages:{fetch:async()=>oldMessage},send:async()=>{sends++;return {id:'new-message',author:{id:'bot'},pinned:false}}})
  const client={user:{id:'bot'},channels:{fetch:async(id:string)=>makeChannel(id)}} as unknown as Client
  await Promise.all(Array.from({length:6},()=> (new SupportGoalScheduler(client) as any).update(snapshot)))
  assert.equal(sends,1)
  const saved=await prisma.guildSupportGoal.findUniqueOrThrow({where:{guildId}})
  assert.equal(saved.messageId,'new-message')
  assert.equal(saved.publishedChannelId,newChannel)
 }finally{await prisma.guild.delete({where:{id:guildId}})}
})
