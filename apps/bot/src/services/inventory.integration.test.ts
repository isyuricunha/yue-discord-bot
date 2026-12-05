import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { inventoryService } from './inventory.service'

const enabled = process.env.RUN_DATABASE_INTEGRATION === '1'
async function fixture(run: (userId: string, guildId: string) => Promise<void>) {
  const userId = randomUUID()
  const guildId = randomUUID()
  await prisma.user.create({ data: { id: userId } })
  await prisma.guild.create({ data: { id: guildId, name: 'Inventory test', ownerId: 'owner' } })
  try { await run(userId,guildId) }
  finally {
    await prisma.inventoryItem.deleteMany({ where: { userId } })
    await prisma.user.delete({ where: { id: userId } })
    await prisma.guild.delete({ where: { id: guildId } })
  }
}

test('guild-bound inventory cannot be consumed or activated without its guild context', { skip: !enabled }, async () => {
  await fixture(async (userId,guildId) => {
    const row = await prisma.inventoryItem.create({ data: {
      userId,guildId,kind:'xp_boost',title:'Boost',metadata:{multiplier:2,durationMinutes:60},
    } })
    for (const context of [null,'other-guild']) {
      const input = {userId,guildId:context,inventoryItemId:row.id}
      assert.deepEqual(await inventoryService.consume_simple(input),{success:false,error:'not_in_guild'})
      assert.deepEqual(await inventoryService.activate_xp_boost(input),{success:false,error:'not_in_guild'})
    }
    const saved = await prisma.inventoryItem.findUniqueOrThrow({where:{id:row.id}})
    assert.equal(saved.usedQuantity,0)
    assert.equal(saved.activatedAt,null)
    assert.equal((await inventoryService.activate_xp_boost({userId,guildId,inventoryItemId:row.id})).success,true)
  })
})


test('autocomplete finds available inventory behind more than fifty consumed rows', { skip: !enabled }, async () => {
  await fixture(async (userId,guildId) => {
    const available=await prisma.inventoryItem.create({data:{userId,guildId,kind:'ticket',title:'Available',createdAt:new Date(0)}})
    await prisma.inventoryItem.createMany({data:Array.from({length:60},(_,i)=>({userId,guildId,kind:'ticket',title:'Used '+i,usedQuantity:1}))})
    const result=await inventoryService.find_usable_for_autocomplete({userId,guildId})
    assert.deepEqual(result.map(item=>item.id),[available.id])
  })
})


test('reroll ticket selection skips exhausted old tickets before limiting', { skip: !enabled }, async () => {
  await fixture(async (userId,guildId) => {
    await prisma.inventoryItem.createMany({data:Array.from({length:30},(_,i)=>({userId,guildId,kind:'waifu_reroll_ticket',title:'Used '+i,usedQuantity:1,createdAt:new Date(i)}))})
    const available=await prisma.inventoryItem.create({data:{userId,guildId,kind:'waifu_reroll_ticket',title:'Available'}})
    const consume=()=>prisma.$transaction(tx=>inventoryService.consume_reroll_ticket_if_available({tx,userId,guildId,now:new Date()}))
    assert.equal(await consume(),true)
    assert.equal(await consume(),false)
    assert.equal((await prisma.inventoryItem.findUniqueOrThrow({where:{id:available.id}})).usedQuantity,1)
  })
})


test('strongest active XP boost is considered beyond the first ten effects', { skip: !enabled }, async () => {
  await fixture(async (userId,guildId) => {
    const now=new Date()
    await prisma.inventoryItem.createMany({data:[
      ...Array.from({length:11},(_,i)=>({userId,guildId,kind:'xp_boost',title:'Weak '+i,metadata:{multiplier:2},activatedAt:now,expiresAt:new Date(now.getTime()+1000+i)})),
      {userId,guildId,kind:'xp_boost',title:'Strong',metadata:{multiplier:5},activatedAt:now,expiresAt:new Date(now.getTime()+60000)},
      {userId,guildId,kind:'xp_boost',title:'Expired',metadata:{multiplier:10},activatedAt:new Date(0),expiresAt:now},
    ]})
    assert.equal(await inventoryService.get_active_xp_boost_multiplier({userId,guildId,now}),5)
  })
})
