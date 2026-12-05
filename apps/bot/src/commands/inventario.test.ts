import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { PermissionFlagsBits, PermissionsBitField, type Role, type ChatInputCommandInteraction } from 'discord.js'
import { prisma } from '@yuebot/database'
import { inventarioCommand, is_safe_color_role } from './inventario'
import { inventoryService } from '../services/inventory.service'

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


test('global inventory embeds stay within Discord field and aggregate limits for large inventories',async()=>{
 const original=inventoryService.list_all_for_user
 const replies:any[]=[]
 try{
  ;(inventoryService as any).list_all_for_user=async()=>Array.from({length:40},(_,i)=>({guildId:'guild-'+i,guildName:'G'.repeat(300),guildIcon:null,items:Array.from({length:6},()=>({title:'Item'.repeat(300),quantity:1,usedQuantity:0}))}))
  const interaction={user:{id:'user'},options:{getSubcommand:()=> 'global'},deferReply:async()=>{},editReply:async(payload:unknown)=>{replies.push(payload)}} as unknown as ChatInputCommandInteraction
  await inventarioCommand.execute(interaction)
  const embed=replies[0].embeds[0].toJSON()
  assert.ok(embed.fields.length<=25)
  assert.ok(embed.fields.every((field:{name:string;value:string})=>field.name.length<=256&&field.value.length<=1024))
  assert.ok(embed.title.length+embed.description.length+embed.footer.text.length+embed.fields.reduce((sum:number,field:{name:string;value:string})=>sum+field.name.length+field.value.length,0)<=6000)
  assert.match(embed.description,/240/)
  assert.match(embed.footer.text,/de 40 grupos/)
 }finally{inventoryService.list_all_for_user=original}
})
