import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { ScheduledEventScheduler } from './scheduledEventScheduler'

test('event reminders cannot send cancelled snapshots or clear a successor lease', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
 const guildId=randomUUID(), now=new Date(), successor=new Date(now.getTime()+1000)
 await prisma.guild.create({data:{id:guildId,name:'Event test',ownerId:'owner'}})
 const create=()=>prisma.scheduledEvent.create({data:{guildId,channelId:'channel',creatorId:'owner',title:'Test',startsAt:new Date(now.getTime()+600000),reminder24hAt:new Date(0)}})
 const old=prisma.scheduledEvent.findMany
 let sends=0
 try{
  const cancelled=await create()
  await prisma.scheduledEvent.update({where:{id:cancelled.id},data:{cancelled:true}})
  const scheduler=new ScheduledEventScheduler({channels:{fetch:async()=>({send:async()=>{sends++}})}} as any) as any
  ;(prisma.scheduledEvent as any).findMany=async()=>[cancelled]
  await scheduler.process_24h(now)
  assert.equal(sends,0)
  const live=await create()
  ;(prisma.scheduledEvent as any).findMany=async()=>[live]
  scheduler.client.channels.fetch=async()=>({send:async()=>{
   sends++
   await prisma.scheduledEvent.update({where:{id:live.id},data:{reminder24hClaimedAt:successor}})
   throw Error('old lease lost')
  }})
  await scheduler.process_24h(now)
  const current=await prisma.scheduledEvent.findUniqueOrThrow({where:{id:live.id}})
  assert.equal(sends,1)
  assert.equal(current.reminder24hSent,false)
  assert.equal(current.reminder24hClaimedAt?.getTime(),successor.getTime())
 }finally{
  ;(prisma.scheduledEvent as any).findMany=old
  await prisma.guild.delete({where:{id:guildId}})
 }
})
