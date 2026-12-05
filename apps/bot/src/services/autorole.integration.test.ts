import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prisma } from '@yuebot/database'
import { autoroleService } from './autorole.service'

test('autorole uses fresh membership and single-role additions without replacing other roles', async()=>{
  const assigned=new Set(['manual','already'])
  const added:string[]=[]
  const guild={id:'guild',members:{fetch:async(options:unknown)=>{
    assert.deepEqual(options,{user:'user',force:true})
    return {manageable:true,roles:{cache:{has:(id:string)=>assigned.has(id)},add:async(id:string)=>{
      assert.equal(typeof id,'string')
      assigned.add(id);added.push(id)
    }}}
  }}}
  await (autoroleService as any).try_apply_roles(guild,'user',['already','new','new','other'])
  assert.deepEqual(added,['new','other'])
  assert.deepEqual([...assigned],['manual','already','new','other'])
})


test('autorole batch reuses guild lookup and retains pending grants during prolonged Discord outages', {skip:process.env.RUN_DATABASE_INTEGRATION!=='1'},async()=>{
 const guildId=randomUUID()
 await prisma.guild.create({data:{id:guildId,name:'Autorole test',ownerId:'owner'}})
 try{
  const config=await prisma.guildAutoroleConfig.create({data:{guildId,enabled:true}})
  await prisma.guildAutoroleRole.create({data:{guildId,configId:config.id,roleId:'role'}})
  await prisma.guildAutorolePending.createMany({data:Array.from({length:12},(_,i)=>({guildId,userId:'user-'+i,executeAt:new Date(0),attempts:59}))})
  let lookups=0
  const before=Date.now()
  await autoroleService.process_due(async id=>{assert.equal(id,guildId);lookups++;return null})
  const rows=await prisma.guildAutorolePending.findMany({where:{guildId}})
  assert.equal(lookups,1)
  assert.equal(rows.length,12)
  assert.ok(rows.every(row=>row.attempts===60 && row.executeAt!.getTime()>=before+3600000))
 }finally{
  autoroleService.clear_cache(guildId)
  await prisma.guild.delete({where:{id:guildId}})
 }
})
