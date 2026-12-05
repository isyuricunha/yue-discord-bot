import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { InventoryExpirationScheduler } from './inventoryExpirationScheduler'

test('inventory expiration preserves overlapping active roles and never deletes reusable color roles from cache evidence', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
 const guildId=randomUUID(),userId=randomUUID(),now=new Date(),roleId='role'
 await prisma.guild.create({data:{id:guildId,name:'Inventory expiry test',ownerId:'owner'}})
 await prisma.user.create({data:{id:userId}})
 try{
  const create=(expiresAt:Date)=>prisma.inventoryItem.create({data:{guildId,userId,kind:'nick_color',title:'Color',metadata:{roleId},activatedAt:new Date(0),expiresAt,usedQuantity:1}})
  const first=await create(new Date(now.getTime()-1000))
  const second=await create(new Date(now.getTime()+600000))
  let removals=0,deletions=0
  const guild={members:{fetch:async()=>({roles:{cache:{has:()=>true},remove:async()=>{removals++}}})},roles:{cache:{get:()=>({members:{size:0},name:'Yue Color #123456',editable:true,delete:async()=>{deletions++}})}}}
  const scheduler=new InventoryExpirationScheduler({guilds:{cache:{get:()=>guild}}} as any) as any
  await scheduler.tick()
  assert.equal(removals,0)
  assert.ok((await prisma.inventoryItem.findUniqueOrThrow({where:{id:first.id}})).expiredHandledAt)
  await prisma.inventoryItem.update({where:{id:second.id},data:{expiresAt:new Date(0)}})
  await scheduler.tick()
  assert.equal(removals,1)
  assert.equal(deletions,0)
  assert.ok((await prisma.inventoryItem.findUniqueOrThrow({where:{id:second.id}})).expiredHandledAt)
 }finally{
  await prisma.inventoryItem.deleteMany({where:{userId}})
  await prisma.user.delete({where:{id:userId}})
  await prisma.guild.delete({where:{id:guildId}})
 }
})
