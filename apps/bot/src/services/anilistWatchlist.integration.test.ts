import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { anilistWatchlistService as service } from './anilistWatchlist.service'

test('stale watchlist workers cannot rewind airing state, queue old notifications or claim disabled subscriptions', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
  const userId=randomUUID(), now=new Date(), later=new Date(now.getTime()+61000)
  await prisma.user.create({data:{id:userId}})
  try {
    const item=await prisma.aniListWatchlistItem.create({data:{userId,mediaId:123,mediaType:'anime',title:'Test',nextCheckAt:new Date(0)}})
    assert.equal(await service.claim_for_tick({id:item.id,now}),true)
    assert.equal(await service.claim_for_tick({id:item.id,now:later}),true)
    const update={id:item.id,nextAiringAt:100,nextAiringEpisode:1,nextCheckAt:new Date(later.getTime()+600000)}
    await service.update_airing_cache({...update,claimedAt:later})
    await service.update_airing_cache({...update,claimedAt:now,nextAiringAt:50})
    assert.equal((await prisma.aniListWatchlistItem.findUniqueOrThrow({where:{id:item.id}})).nextAiringAt,100)
    const notice={...update,userId,title:'Test',siteUrl:null,imageUrl:null,episode:1,airingAt:90}
    assert.equal(await service.queue_episode_notifications({...notice,claimedAt:now}),false)
    assert.equal(await service.queue_episode_notifications({...notice,claimedAt:later}),true)
    assert.equal(await service.queue_episode_notifications({...notice,claimedAt:later,airingAt:80}),false)
    assert.equal(await prisma.discordDelivery.count({where:{userId}}),1)
    await prisma.aniListWatchlistItem.update({where:{id:item.id},data:{enabled:false,nextCheckAt:new Date(0)}})
    assert.equal(await service.claim_for_tick({id:item.id,now:later}),false)
    assert.equal(await service.queue_episode_notifications({...notice,claimedAt:later,airingAt:99}),false)
  } finally {
    await prisma.discordDelivery.deleteMany({where:{userId}})
    await prisma.user.delete({where:{id:userId}})
  }
})
