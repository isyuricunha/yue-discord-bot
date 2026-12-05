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
