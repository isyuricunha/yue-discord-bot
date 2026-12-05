import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { PermissionFlagsBits, PermissionsBitField, type Role, type ChatInputCommandInteraction } from 'discord.js'
import { prisma } from '@yuebot/database'
import { inventarioCommand, is_safe_color_role } from './inventario'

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


test('cosmetic color role reuse refuses privileged, managed, uneditable or mismatched roles',()=>{
 const role={id:'role',guild:{id:'guild'},name:'Yue Color #123456',color:0x123456,editable:true,managed:false,mentionable:false,permissions:new PermissionsBitField(0n)} as unknown as Role
 assert.equal(is_safe_color_role(role,'#123456'),true)
 for(const changed of [{permissions:new PermissionsBitField(PermissionFlagsBits.Administrator)},{managed:true},{editable:false},{mentionable:true},{color:0},{id:'guild'}]){
  assert.equal(is_safe_color_role({...role,...changed} as Role,'#123456'),false)
 }
})
