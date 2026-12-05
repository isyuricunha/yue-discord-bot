import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { shopService } from './shop.service'
import { inventoryService } from './inventory.service'

const enabled=process.env.RUN_DATABASE_INTEGRATION==='1'
async function fixture(run:(userId:string,guildId:string)=>Promise<void>) {
  const userId=randomUUID(),guildId=randomUUID()
  await prisma.guild.create({data:{id:guildId,name:'Shop test',ownerId:'owner'}})
  await prisma.user.create({data:{id:userId}})
  await prisma.wallet.create({data:{userId,balance:1000n}})
  try { await run(userId,guildId) } finally {
    await prisma.luazinhaTransaction.deleteMany({where:{fromUserId:userId}})
    await prisma.inventoryItem.deleteMany({where:{userId}})
    await prisma.purchase.deleteMany({where:{userId}})
    await prisma.shopItem.deleteMany({where:{guildId}})
    await prisma.user.delete({where:{id:userId}})
    await prisma.guild.delete({where:{id:guildId}})
  }
}

test('purchase rejects noninteger and out-of-range quantities without charging', {skip:!enabled}, async()=>{
  await fixture(async(userId,guildId)=>{
    const item=await prisma.shopItem.create({data:{guildId,name:'Ticket',kind:'waifu_reroll_ticket',price:10n}})
    for(const quantity of [0,-1,1.5,51,NaN,Infinity]){
      assert.deepEqual(await shopService.purchase({userId,guildId,shopItemId:item.id,quantity}),{success:false,error:'invalid_quantity'})
    }
    assert.equal((await prisma.wallet.findUniqueOrThrow({where:{userId}})).balance,1000n)
    assert.equal(await prisma.purchase.count({where:{userId}}),0)
  })
})


test('each purchased timed effect can be activated independently', {skip:!enabled}, async()=>{
  await fixture(async(userId,guildId)=>{
    const item=await prisma.shopItem.create({data:{guildId,name:'Boost',kind:'xp_boost',price:10n,stackable:true,metadata:{durationMinutes:60,multiplier:2}}})
    const result=await shopService.purchase({userId,guildId,shopItemId:item.id,quantity:3})
    assert.equal(result.success,true)
    if(!result.success)throw Error('purchase failed')
    assert.equal(result.inventoryItemIds.length,3)
    assert.equal(result.balance,970n)
    for(const inventoryItemId of result.inventoryItemIds) {
      assert.equal((await inventoryService.activate_xp_boost({userId,guildId,inventoryItemId})).success,true)
    }
    assert.equal(await prisma.inventoryItem.count({where:{userId,usedQuantity:1,quantity:1}}),3)
  })
})


test('disabled items return a specific error without exposing items from other guilds', {skip:!enabled}, async()=>{
  await fixture(async(userId,guildId)=>{
    const item=await prisma.shopItem.create({data:{guildId,name:'Disabled',kind:'waifu_reroll_ticket',price:10n,enabled:false}})
    assert.deepEqual(await shopService.purchase({userId,guildId,shopItemId:item.id,quantity:1}),{success:false,error:'item_disabled'})
    assert.deepEqual(await shopService.purchase({userId,guildId:null,shopItemId:item.id,quantity:1}),{success:false,error:'item_not_found'})
    assert.equal(await prisma.purchase.count({where:{userId}}),0)
  })
})
