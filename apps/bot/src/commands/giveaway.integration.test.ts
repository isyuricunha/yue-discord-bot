import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { ChatInputCommandInteraction } from 'discord.js'
import { prisma } from '@yuebot/database'
import { execute } from './giveaway'

test('manual giveaway end requests the scheduler without writing competing winners', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
  const guildId=randomUUID()
  await prisma.guild.create({data:{id:guildId,name:'Giveaway command test',ownerId:'owner'}})
  try{
    const row=await prisma.giveaway.create({data:{guildId,title:'Test',description:'Test',channelId:'channel',creatorId:'creator',maxWinners:1,endsAt:new Date(Date.now()+600000),suspended:true}})
    const replies:string[]=[]
    const interaction={guildId,guild:{id:guildId},memberPermissions:{has:()=>true},user:{id:'creator'},options:{getSubcommand:()=> 'finalizar',getString:()=>row.id},deferReply:async()=>{},editReply:async(p:string)=>{replies.push(p)}} as unknown as ChatInputCommandInteraction
    await execute(interaction)
    const result=await prisma.giveaway.findUniqueOrThrow({where:{id:row.id}})
    assert.equal(result.ended,false)
    assert.equal(result.suspended,false)
    assert.ok(result.endsAt<=new Date())
    assert.equal(await prisma.giveawayWinner.count({where:{giveawayId:row.id}}),0)
    assert.match(replies[0]??'',/Finalização solicitada/)
  }finally{await prisma.guild.delete({where:{id:guildId}})}
})
