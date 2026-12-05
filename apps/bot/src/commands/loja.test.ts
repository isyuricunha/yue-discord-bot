import test from 'node:test'
import assert from 'node:assert/strict'
import { PermissionFlagsBits, PermissionsBitField, type ChatInputCommandInteraction, type GuildMember, type Role } from 'discord.js'
import { randomUUID } from 'node:crypto'
import { lojaCommand, can_offer_temporary_role } from './loja'
import { CONFIG } from '../config'

test('guild managers cannot create globally available shop items', async () => {
  const replies:string[]=[]
  const userId=randomUUID()
  assert.ok(!CONFIG.admin.ownerUserIds.includes(userId))
  const interaction={
    guildId:'guild',user:{id:userId},
    memberPermissions:{has:(permission:bigint)=>permission===PermissionFlagsBits.ManageGuild},
    options:{getSubcommand:()=> 'admin_criar',getString:(name:string)=>(({nome:'Ticket',tipo:'waifu_reroll_ticket',preco:'0'} as Record<string,string>)[name]??null),getBoolean:(name:string)=>name==='global'},
    deferReply:async()=>{},editReply:async(payload:{content:string})=>{replies.push(payload.content)}
  } as unknown as ChatInputCommandInteraction
  await lojaCommand.execute(interaction)
  assert.match(replies[0]??'',/Apenas proprietários/)
})


test('temporary role offers require actor and bot hierarchy and cannot delegate unheld permissions',()=>{
  const guild={id:'guild',ownerId:'owner'}
  const role={id:'role',guild,managed:false,position:5,permissions:new PermissionsBitField(PermissionFlagsBits.ViewChannel)} as unknown as Role
  const member=(id:string,position:number,permissions:bigint)=>({id,guild,roles:{highest:{comparePositionTo:(target:Role)=>position-target.position}},permissions:new PermissionsBitField(permissions)}) as unknown as GuildMember
  const basic=PermissionFlagsBits.ManageRoles|PermissionFlagsBits.ViewChannel
  const bot=member('bot',10,basic)
  assert.equal(can_offer_temporary_role(role,member('actor',6,basic),bot),true)
  assert.equal(can_offer_temporary_role(role,member('actor',5,basic),bot),false)
  assert.equal(can_offer_temporary_role(role,member('actor',6,PermissionFlagsBits.ManageRoles),bot),false)
  assert.equal(can_offer_temporary_role(role,member('actor',6,PermissionFlagsBits.ViewChannel),bot),false)
  assert.equal(can_offer_temporary_role(role,member('actor',6,basic),member('bot',5,basic)),false)
  assert.equal(can_offer_temporary_role({...role,managed:true} as Role,member('actor',6,basic),bot),false)
})
