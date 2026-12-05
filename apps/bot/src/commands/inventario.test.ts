import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { ChatInputCommandInteraction } from 'discord.js'
import { prisma } from '@yuebot/database'
import { inventarioCommand } from './inventario'

test('inventory command does not burn reroll tickets before reroll', { skip: process.env.RUN_DATABASE_INTEGRATION !== '1' }, async () => {
  const userId=randomUUID(),guildId=randomUUID()
  await prisma.user.create({data:{id:userId}})
  await prisma.guild.create({data:{id:guildId,name:'Inventory command test',ownerId:'owner'}})
  try {
    const row=await prisma.inventoryItem.create({data:{userId,guildId,kind:'waifu_reroll_ticket',title:'Ticket'}})
    const replies:string[]=[]
    const interaction={guildId,user:{id:userId},options:{getSubcommand:()=> 'usar',getString:()=>row.id},deferReply:async()=>{},editReply:async(payload:{content:string})=>{replies.push(payload.content)}} as unknown as ChatInputCommandInteraction
    await inventarioCommand.execute(interaction)
    assert.match(replies[0]??'',/\/reroll/)
    assert.equal((await prisma.inventoryItem.findUniqueOrThrow({where:{id:row.id}})).usedQuantity,0)
  } finally {
    await prisma.inventoryItem.deleteMany({where:{userId}})
    await prisma.user.delete({where:{id:userId}})
    await prisma.guild.delete({where:{id:guildId}})
  }
})
