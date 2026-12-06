import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma, type Prisma } from '@yuebot/database'
import { DiscordAPIError, RESTJSONErrorCodes, type Client } from 'discord.js'
import { PollExpirationScheduler } from './pollExpirationScheduler'
import { DiscordDeliveryScheduler } from './discordDeliveryScheduler'
import { pollService, type poll_option } from './poll.service'

const enabled=process.env.RUN_DATABASE_INTEGRATION==='1'

function scoped_delivery(client: Client, guildId: string) {
  // Other integration suites enqueue their own deliveries in the same CI database.
  const discordDelivery = new Proxy(prisma.discordDelivery, {
    get(target, key, receiver) {
      if (key === 'findMany') {
        return (args: Prisma.DiscordDeliveryFindManyArgs = {}) =>
          target.findMany({ ...args, where: { ...args.where, guildId } })
      }
      return Reflect.get(target, key, receiver)
    },
  })
  return new DiscordDeliveryScheduler(client, { discordDelivery }) as unknown as { run_once(): Promise<void> }
}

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


test('poll expiration queues exactly two delivery jobs from committed results despite concurrent schedulers', { skip: !enabled }, async () => {
  await fixture(true, async (id) => {
    const poll = await prisma.poll.findUniqueOrThrow({ where: { id } })
    const guildId = poll.guildId
    try {
      await pollService.vote(id, 'voter', [1])
      await prisma.poll.update({ where: { id }, data: { endsAt: new Date(0) } })
      await Promise.all([new PollExpirationScheduler().run_batch(), new PollExpirationScheduler().run_batch()])
      const jobs = await prisma.discordDelivery.findMany({ where: { guildId } })
      assert.equal((await prisma.poll.findUniqueOrThrow({ where: { id } })).ended, true)
      assert.deepEqual((await totals(id)).map(o => o.votes), [0, 1])
      assert.deepEqual(jobs.map(job => job.kind).sort(), ['poll_expiration_message_edit', 'poll_expiration_notification'])
      assert.ok(jobs.every(job => (job.payload as { pollId: string }).pollId === id))
    } finally {
      await prisma.discordDelivery.deleteMany({ where: { guildId } })
    }
  })
})

test('50 inaccessible old channels do not block a newer poll; legacy completed polls are not replayed', { skip: !enabled }, async () => {
  const guildId = randomUUID()
  await prisma.guild.create({ data: { id: guildId, name: 'Poll queue test', ownerId: 'owner' } })
  try {
    const initial = {
      guildId, channelId: 'missing-channel', question: 'A ou B?', createdBy: 'owner',
      options: [{ id: 0, text: 'A', votes: 0 }, { id: 1, text: 'B', votes: 0 }],
    }
    await prisma.poll.createMany({
      data: Array.from({ length: 50 }, (_, minute) => ({
        ...initial, messageId: randomUUID(), endsAt: new Date(60_000 + minute),
      })),
    })
    const newer = await prisma.poll.create({
      data: { ...initial, channelId: 'working-channel', messageId: randomUUID(), endsAt: new Date(120_000) },
    })
    const legacy = await prisma.poll.create({
      data: { ...initial, messageId: randomUUID(), endsAt: new Date(0), ended: true },
    })
    let sends = 0
    let edits = 0
    const client = {
      channels: { fetch: async (channel: string) => {
        if (channel !== 'working-channel') {
          throw new DiscordAPIError(
            { code: RESTJSONErrorCodes.UnknownChannel, message: 'Not found' },
            RESTJSONErrorCodes.UnknownChannel, 404, 'GET', 'https://example.test/channel', { files: [], body: undefined },
          )
        }
        return {
          guildId, isTextBased: () => true, send: async () => { sends++ },
          messages: { edit: async () => { edits++ } },
        }
      } },
    } as unknown as Client
    const scheduler = new PollExpirationScheduler()
    const delivery = scoped_delivery(client, guildId)
    await scheduler.run_batch()
    assert.equal((await prisma.poll.findUniqueOrThrow({ where: { id: newer.id } })).ended, false)
    await delivery.run_once()
    assert.equal(await prisma.discordDelivery.count({ where: { guildId, failedAt: { not: null } } }), 50)
    await scheduler.run_batch()
    assert.equal((await prisma.poll.findUniqueOrThrow({ where: { id: newer.id } })).ended, true)
    await delivery.run_once()
    await delivery.run_once()
    await scheduler.run_batch()
    const jobs = await prisma.discordDelivery.findMany({ where: { guildId } })
    assert.equal(jobs.length, 102)
    assert.equal(jobs.filter(job => job.failedAt).length, 100)
    assert.equal(jobs.filter(job => job.deliveredAt).length, 2)
    assert.ok(!jobs.some(job => (job.payload as { pollId: string }).pollId === legacy.id))
    assert.equal(sends, 1)
    assert.equal(edits, 1)
  } finally {
    await prisma.discordDelivery.deleteMany({ where: { guildId } })
    await prisma.guild.delete({ where: { id: guildId } })
  }
})

test('a temporary notification failure retries that delivery without repeating the message edit', { skip: !enabled }, async () => {
  await fixture(false, async (id) => {
    const poll = await prisma.poll.findUniqueOrThrow({ where: { id } })
    let sends = 0
    let edits = 0
    const client = {
      channels: { fetch: async () => ({
        guildId: poll.guildId, isTextBased: () => true,
        send: async () => { if (++sends === 1) throw new Error('Temporary failure') },
        messages: { edit: async () => { edits++ } },
      }) },
    } as unknown as Client
    const delivery = scoped_delivery(client, poll.guildId)
    try {
      await prisma.poll.update({ where: { id }, data: { endsAt: new Date(0) } })
      await new PollExpirationScheduler().run_batch()
      await delivery.run_once()
      assert.equal(sends, 1)
      assert.equal(edits, 1)
      const pending = await prisma.discordDelivery.findFirstOrThrow({
        where: { guildId: poll.guildId, kind: 'poll_expiration_notification' },
      })
      assert.equal(pending.failedAt, null)
      assert.equal(pending.deliveredAt, null)
      assert.ok(pending.availableAt > new Date())
      await prisma.discordDelivery.update({ where: { id: pending.id }, data: { availableAt: new Date(0) } })
      await delivery.run_once()
      assert.equal(sends, 2)
      assert.equal(edits, 1)
      assert.equal(await prisma.discordDelivery.count({ where: { guildId: poll.guildId, deliveredAt: { not: null } } }), 2)
    } finally {
      await prisma.discordDelivery.deleteMany({ where: { guildId: poll.guildId } })
    }
  })
})
