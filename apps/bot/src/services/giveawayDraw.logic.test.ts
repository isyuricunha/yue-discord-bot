import test from 'node:test'
import assert from 'node:assert/strict'
import { draw_giveaway_winners } from './giveawayDraw.logic'

test('giveaway draw covers every uniform slot without mutating entries',()=>{
  const entries=[{userId:'a'},{userId:'b'},{userId:'c'}]
  for(let i=0;i<entries.length;i++){
    assert.deepEqual(draw_giveaway_winners(entries,1,undefined,max=>{assert.equal(max,3);return i}),[entries[i]])
  }
  assert.deepEqual(entries.map(e=>e.userId),['a','b','c'])
})
test('weighted draw selects proportional slots and removes the winner from subsequent draws',()=>{
  const entries=[{userId:'a',weight:3},{userId:'b',weight:1},{userId:'b',weight:100}]
  assert.equal(draw_giveaway_winners(entries,1,e=>e.weight,()=>2)[0]?.userId,'a')
  assert.equal(draw_giveaway_winners(entries,1,e=>e.weight,()=>3)[0]?.userId,'b')
  const limits:number[]=[]
  assert.deepEqual(draw_giveaway_winners(entries,5,e=>e.weight,max=>{limits.push(max);return max-1}).map(e=>e.userId),['b','a'])
  assert.deepEqual(limits,[4,3])
  assert.equal(draw_giveaway_winners([{userId:'bad',weight:Infinity}],1,e=>e.weight,max=>{assert.equal(max,1);return 0}).length,1)
})
