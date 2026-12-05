import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { pollService, type poll_option } from './poll.service'

const enabled=process.env.RUN_DATABASE_INTEGRATION==='1'
async function fixture(multiVote:boolean,run:(id:string,messageId:string)=>Promise<void>){
 const guildId=randomUUID(),messageId=randomUUID()
 await prisma.guild.create({data:{id:guildId,name:'Poll test',ownerId:'owner'}})
 try{
  const poll=await prisma.poll.create({data:{guildId,messageId,channelId:'channel',question:'Test',createdBy:'owner',multiVote,endsAt:new Date(Date.now()+600000),options:[{id:0,text:'A',votes:0},{id:1,text:'B',votes:0}]}})
  await run(poll.id,messageId)
 }finally{await prisma.guild.delete({where:{id:guildId}})}
}
const totals=async(id:string)=>(await prisma.poll.findUniqueOrThrow({where:{id}})).options as poll_option[]

test('concurrent poll votes preserve all vote rows and totals', {skip:!enabled},async()=>{
 await fixture(false,async(id)=>{
  await Promise.all(Array.from({length:8},(_,i)=>pollService.vote(id,'voter-'+i,[0])))
  assert.equal(await prisma.pollVote.count({where:{pollId:id}}),8)
  assert.deepEqual((await totals(id)).map(o=>o.votes),[8,0])
  await pollService.vote(id,'voter-0',[0])
  await assert.rejects(pollService.vote(id,'voter-0',[1]),/already voted/)
  await assert.rejects(pollService.vote(id,'invalid',[99]),/Invalid/)
  assert.deepEqual((await totals(id)).map(o=>o.votes),[8,0])
 })
})

test('multi-vote reactions accumulate distinct choices and duplicate removal is harmless', {skip:!enabled},async()=>{
 await fixture(true,async(id,messageId)=>{
  await pollService.handlePollReactionAdd(messageId,'voter','1️⃣')
  const updated=await pollService.handlePollReactionAdd(messageId,'voter','2️⃣')
  assert.deepEqual((updated?.options as poll_option[]).map(o=>o.votes),[1,1])
  await pollService.vote(id,'voter',[1,1])
  await pollService.removeVote(id,'voter',0)
  await pollService.removeVote(id,'voter',0)
  assert.deepEqual((await totals(id)).map(o=>o.votes),[0,1])
  await prisma.poll.update({where:{id},data:{endsAt:new Date(0)}})
  assert.equal(await pollService.removeVote(id,'voter',1),null)
  await assert.rejects(pollService.vote(id,'other',[0]),/ended/)
  assert.deepEqual((await totals(id)).map(o=>o.votes),[0,1])
 })
})


test('poll expiration uses committed totals and cannot acknowledge another worker lease', {skip:!enabled},async()=>{
 const { PollExpirationScheduler }=await import('./pollExpirationScheduler')
 await fixture(true,async(id)=>{
  const stale=await prisma.poll.findUniqueOrThrow({where:{id}})
  await pollService.vote(id,'voter',[1])
  await prisma.poll.update({where:{id},data:{endsAt:new Date(0)}})
  const now=new Date(), successor=new Date(now.getTime()+1000)
  const notify=pollService.sendPollExpirationNotification,edit=pollService.updatePollMessage
  let seen:number[]|undefined,edits=0
  try{
   pollService.sendPollExpirationNotification=async(_client,data)=>{
    seen=data.options.map(o=>o.votes)
    await prisma.poll.update({where:{id},data:{expirationClaimedAt:successor}})
    return true
   }
   pollService.updatePollMessage=async()=>{edits++;return true}
   const scheduler=new PollExpirationScheduler({} as any) as any
   await scheduler.handlePollExpiration(stale,now,new Date(0))
   const row=await prisma.poll.findUniqueOrThrow({where:{id}})
   assert.deepEqual(seen,[0,1])
   assert.equal(row.expirationNotifiedAt,null)
   assert.equal(row.expirationClaimedAt?.getTime(),successor.getTime())
   assert.equal(edits,0)
  }finally{pollService.sendPollExpirationNotification=notify;pollService.updatePollMessage=edit}
 })
})
