import test from 'node:test'
import assert from 'node:assert/strict'
import { DiscordAPIError, PermissionFlagsBits, PermissionsBitField, type Guild, type GuildMember, type ChatInputCommandInteraction } from 'discord.js'
import { can_moderate_target, fetch_moderation_target, can_execute_moderation } from './moderation_authorization'

const guild = { id: 'guild', ownerId: 'owner' }
function member(id: string, position: number, permissions: bigint = PermissionFlagsBits.ModerateMembers): GuildMember {
  return { id, guild, permissions: new PermissionsBitField(permissions),
    roles: { highest: { position, comparePositionTo: (other: {position:number}) => position - other.position } },
  } as unknown as GuildMember
}

test('moderation hierarchy protects the owner, peers and other guilds but allows guild owner to moderate', () => {
  assert.equal(can_moderate_target(member('owner',1),member('staff',10)),true)
  assert.equal(can_moderate_target(member('staff',10),member('owner',1)),false)
  assert.equal(can_moderate_target(member('staff',10),member('peer',10)),false)
  assert.equal(can_moderate_target(member('staff',10),member('lower',1)),true)
  assert.equal(can_moderate_target(member('staff',10),{...member('lower',1),guild:{id:'elsewhere'}} as GuildMember),false)
})

test('only a confirmed unknown member can be considered absent for moderation', async () => {
  const makeGuild=(error:Error)=>({members:{fetch:async(options:{force:boolean})=>{assert.equal(options.force,true);throw error}}}) as unknown as Guild
  await assert.rejects(fetch_moderation_target(makeGuild(Error('temporary network error')),'member'),/temporary/)
  const unknown=new DiscordAPIError({message:'Unknown Member',code:10007},10007,404,'GET','https://example.invalid',{})
  assert.equal(await fetch_moderation_target(makeGuild(unknown),'member'),null)
})

test('runtime authorization checks the actual actor permission even for an absent target',async()=>{
  const actor=member('staff',10,PermissionFlagsBits.ViewChannel)
  const interaction={guild:{...guild,members:{fetch:async()=>actor}},user:{id:'staff'},client:{user:{id:'bot'}}} as unknown as ChatInputCommandInteraction
  assert.equal(await can_execute_moderation(interaction,null,PermissionFlagsBits.BanMembers,'absent'),false)
  assert.equal(await can_execute_moderation(interaction,member('lower',1),PermissionFlagsBits.ViewChannel,'lower'),true)
  assert.equal(await can_execute_moderation(interaction,null,PermissionFlagsBits.ViewChannel,'owner'),false)
})
