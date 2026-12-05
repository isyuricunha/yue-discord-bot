import test from 'node:test'
import assert from 'node:assert/strict'
import { PermissionFlagsBits, type ChatInputCommandInteraction } from 'discord.js'
import { randomUUID } from 'node:crypto'
import { lojaCommand } from './loja'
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
