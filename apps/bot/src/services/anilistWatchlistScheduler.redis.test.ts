import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Redis } from 'ioredis'
import { Queue } from 'bullmq'
import type { Client } from 'discord.js'
import { AniListWatchlistScheduler } from './anilistWatchlistScheduler'
import { anilistWatchlistService } from './anilistWatchlist.service'

test('real BullMQ migration replaces the legacy schedule, retains one shared recurrence and bounds job retention', {skip:process.env.RUN_REDIS_INTEGRATION!=='1'},async()=>{
 const url=process.env.REDIS_INTEGRATION_URL
 assert.ok(url && new URL(url).hostname==='127.0.0.1','dedicated loopback Redis required')
 const connection=new Redis(url,{maxRetriesPerRequest:null})
 const queueName='yue-test-anilist-'+randomUUID()
 const queue=new Queue(queueName,{connection:connection as any})
 const original=anilistWatchlistService.get_due_anime_items
 anilistWatchlistService.get_due_anime_items=async()=>[]
 const schedulers:AniListWatchlistScheduler[]=[]
 try{
  await queue.add('tick',{}, {jobId:'anilist-tick',repeat:{every:60000}})
  assert.equal((await queue.getRepeatableJobs()).length,1)
  const first=new AniListWatchlistScheduler({} as Client,{connection,queueName})
  schedulers.push(first)
  await first.start()
  const second=new AniListWatchlistScheduler({} as Client,{connection,queueName})
  schedulers.push(second)
  await second.start()
  assert.equal((await queue.getRepeatableJobs()).length,1)
  const schedule=await queue.getJobScheduler('anilist-watchlist-v2')
  assert.ok(schedule)
  const jobs=await queue.getJobs(['delayed','waiting','active'])
  const next=jobs.find(job=>job.name==='tick')
  assert.ok(next)
  assert.equal(next.opts.removeOnComplete,true)
  assert.deepEqual(next.opts.removeOnFail,{count:100,age:86400})
  await first.stop()
  schedulers.shift()
  assert.ok(await queue.getJobScheduler('anilist-watchlist-v2'))
 }finally{
  for(const scheduler of schedulers)await scheduler.stop()
  anilistWatchlistService.get_due_anime_items=original
  await queue.obliterate({force:true})
  await queue.close()
  await connection.quit()
 }
})
