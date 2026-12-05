import test from 'node:test'
import assert from 'node:assert/strict'
import type { Client } from 'discord.js'
import { InventoryExpirationScheduler } from './inventoryExpirationScheduler'
import { PollExpirationScheduler } from './pollExpirationScheduler'
import { ScheduledEventScheduler } from './scheduledEventScheduler'
import { WarnExpirationService } from './warnExpirationService'
import { GiveawayScheduler } from './giveawayScheduler'

test('scheduler shutdown waits for in-flight batches before releasing dependencies',async()=>{
 for(const Service of [InventoryExpirationScheduler,PollExpirationScheduler,ScheduledEventScheduler,WarnExpirationService]){
  const service=new Service({} as Client) as any
  let release!:()=>void
  let stopped=false
  service.run_batch=()=>new Promise<void>(resolve=>{release=resolve})
  service.start()
  const stopping=service.stop().then(()=>{stopped=true})
  await Promise.resolve()
  assert.equal(stopped,false)
  release()
  await stopping
  assert.equal(stopped,true)
 }
 const scheduler=Object.create(GiveawayScheduler.prototype) as any
 const order:string[]=[]
 let release!:()=>void
 scheduler.checkAndScheduleGiveaways=()=>new Promise<void>(resolve=>{release=resolve})
 scheduler.worker={close:async()=>{order.push('worker')}}
 scheduler.queue={close:async()=>{order.push('queue')}}
 scheduler.start()
 const stopping=scheduler.stop()
 await Promise.resolve()
 assert.deepEqual(order,[])
 release()
 await stopping
 assert.deepEqual(order,['worker','queue'])
})
