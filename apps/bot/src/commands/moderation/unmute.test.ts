import test from 'node:test'
import assert from 'node:assert/strict'
import { PermissionFlagsBits, type ChatInputCommandInteraction } from 'discord.js'
import { unmuteCommand } from './unmute'

test('unmute does not clear or audit an already expired timeout',async()=>{
  const replies:string[]=[]
  let timeouts=0
  const guild={id:'guild',ownerId:'owner',members:{fetch:async({user}:{user:string})=>user==='staff'?actor:target}}
  const actor={id:'staff',guild,permissions:{has:(p:bigint)=>p===PermissionFlagsBits.ModerateMembers},roles:{highest:{comparePositionTo:()=>1}}}
  const target={id:'target',guild,roles:{highest:{}},communicationDisabledUntil:new Date(0),isCommunicationDisabled:()=>false,timeout:async()=>{timeouts++}}
  const interaction={guild,guildId:guild.id,member:actor,user:{id:'staff'},client:{user:{id:'bot'}},
    options:{getUser:()=>({id:'target'})},reply:async(p:{content:string})=>{replies.push(p.content)}} as unknown as ChatInputCommandInteraction
  await unmuteCommand.execute(interaction)
  assert.equal(timeouts,0)
  assert.match(replies[0]??'',/não está silenciado/)
})
