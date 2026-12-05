import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { record_warning, remove_warnings } from './warnPersistence'

const enabled = process.env.RUN_DATABASE_INTEGRATION === '1'
async function fixture(run: (input: Parameters<typeof record_warning>[0]) => Promise<void>) {
  const guildId=randomUUID(), userId=randomUUID()
  await prisma.guild.create({data:{id:guildId,name:'Warning test',ownerId:'owner'}})
  try { await run({guildId,userId,username:'test',avatar:null,joinedAt:new Date(),moderatorId:'staff',reason:'Test'}) }
  finally { await prisma.guild.delete({where:{id:guildId}}) }
}

test('concurrent warnings persist counters and matching audit records atomically', {skip:!enabled}, async()=>{
  await fixture(async input=>{
    await Promise.all(Array.from({length:8},()=>record_warning(input)))
    const member=await prisma.guildMember.findUniqueOrThrow({where:{userId_guildId:{userId:input.userId,guildId:input.guildId}}})
    assert.equal(member.warnings,8)
    assert.equal(await prisma.modLog.count({where:{guildId:input.guildId,action:'warn',warnExpiredAt:null}}),8)
  })
})

test('manual removal retires warnings so expiration cannot decrement a later warning', {skip:!enabled}, async()=>{
  await fixture(async input=>{
    await record_warning(input)
    await prisma.modLog.updateMany({where:{guildId:input.guildId},data:{createdAt:new Date(0)}})
    await record_warning(input)
    assert.deepEqual(await remove_warnings({...input,quantity:1}),{previousWarnings:2,newWarnings:1})
    assert.equal(await prisma.modLog.count({where:{guildId:input.guildId,action:'warn',warnExpiredAt:null,createdAt:{lt:new Date(1000)}}}),0)
    await record_warning(input)
    assert.deepEqual(await remove_warnings({...input,quantity:null}),{previousWarnings:2,newWarnings:0})
    assert.equal(await prisma.modLog.count({where:{guildId:input.guildId,action:'warn',warnExpiredAt:null}}),0)
    assert.equal(await prisma.modLog.count({where:{guildId:input.guildId,action:'unwarn'}}),2)
  })
})
