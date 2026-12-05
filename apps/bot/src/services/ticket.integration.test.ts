import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { ModalSubmitInteraction } from 'discord.js'
import { prisma } from '@yuebot/database'
import { ticketService } from './ticket.service'

test('concurrent ticket close modals commit exactly one close reason and Discord notification', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
 const guildId=randomUUID(),userId=randomUUID(),channelId=randomUUID()
 await prisma.guild.create({data:{id:guildId,name:'Ticket test',ownerId:'owner'}})
 try{
  const ticket=await prisma.ticket.create({data:{guildId,userId,channelId}})
  let sends=0,locks=0
  const channel={name:'ticket-test',isTextBased:()=>true,isDMBased:()=>false,permissionOverwrites:{edit:async()=>{locks++}},setName:async()=>{},send:async()=>{sends++}}
  const guild={id:guildId,members:{fetch:async()=>null},channels:{fetch:async()=>channel}}
  const make=(reason:string)=>({guild,channelId,user:{id:userId},customId:'ticket:close_reason:'+ticket.id,fields:{getTextInputValue:()=>reason},deferReply:async()=>{},editReply:async()=>{}} as unknown as ModalSubmitInteraction)
  await Promise.all([ticketService.handle_close_modal(make('first')),ticketService.handle_close_modal(make('second'))])
  const saved=await prisma.ticket.findUniqueOrThrow({where:{id:ticket.id}})
  assert.equal(saved.status,'closed')
  assert.ok(['first','second'].includes(saved.closeReason??''))
  assert.equal(sends,1)
  assert.equal(locks,1)
 }finally{await prisma.guild.delete({where:{id:guildId}})}
})
