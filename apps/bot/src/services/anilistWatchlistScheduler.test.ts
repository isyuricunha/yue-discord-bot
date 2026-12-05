import test from 'node:test'
import assert from 'node:assert/strict'
import { AniListWatchlistScheduler } from './anilistWatchlistScheduler'
import { aniListService } from './anilist.service'
import { anilistWatchlistService } from './anilistWatchlist.service'

test('watchlist cycle requests each distinct anime once, while processing each subscriber',async(t)=>{
  const rows=Array.from({length:20},(_,i)=>({id:'item-'+i,userId:'user-'+i,mediaId:i<18?1:2,title:'Test',siteUrl:null,imageUrl:null,nextAiringAt:null,nextAiringEpisode:null,lastNotifiedAiringAt:null}))
  const originalDue=anilistWatchlistService.get_due_anime_items,originalClaim=anilistWatchlistService.claim_for_tick,originalLookup=aniListService.get_anime_next_airing_episode,originalUpdate=anilistWatchlistService.update_airing_cache
  t.after(()=>{
    anilistWatchlistService.get_due_anime_items=originalDue
    anilistWatchlistService.claim_for_tick=originalClaim
    aniListService.get_anime_next_airing_episode=originalLookup
    anilistWatchlistService.update_airing_cache=originalUpdate
  })
  const calls:number[]=[],updated:string[]=[]
  anilistWatchlistService.get_due_anime_items=async()=>rows
  anilistWatchlistService.claim_for_tick=async()=>true
  aniListService.get_anime_next_airing_episode=async({animeId})=>{calls.push(animeId);return null}
  anilistWatchlistService.update_airing_cache=async({id})=>{updated.push(id)}
  const scheduler=Object.create(AniListWatchlistScheduler.prototype) as any
  await scheduler.tick()
  assert.deepEqual(calls,[1,2])
  assert.equal(updated.length,20)
})
