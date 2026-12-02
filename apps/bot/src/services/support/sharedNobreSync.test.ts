import test from 'node:test';
import assert from 'node:assert/strict';
import type {Client} from 'discord.js';
import type {PrismaClient} from '@yuebot/database';
import {isSharedMirrorActive,hasSharedNobre,syncSharedNobre,shouldRemoveSharedRole,validateSharedLinks} from './sharedNobreSync';

test('only currently linked, unexpired shared access retains a Discord role',()=>{
 const now=new Date('2026-10-18T12:00:00Z');
 assert.equal(isSharedMirrorActive(null,now),false);
 assert.equal(isSharedMirrorActive({linked:true,expiresAt:new Date('2026-10-18T12:00:01Z')},now),true);
 assert.equal(isSharedMirrorActive({linked:false,expiresAt:new Date('2026-11-18T12:00:00Z')},now),false);
 assert.equal(isSharedMirrorActive({linked:true,expiresAt:new Date('2026-10-18T12:00:00Z')},now),false);
 assert.equal(isSharedMirrorActive({linked:true,expiresAt:null},now),false);
});
test('never revoke manual staff roles or a still-active native entitlement',()=>{
 assert.equal(shouldRemoveSharedRole(false,false),false,
  'manual roles must remain even if linked user has no paid Nobre');
 assert.equal(shouldRemoveSharedRole(false,true),false);
 assert.equal(shouldRemoveSharedRole(true,true),false,
  'a paid Discord grant takes priority over an expired site grant');
 assert.equal(shouldRemoveSharedRole(true,false),true,
  'only a bridge-owned role with no native purchase can be revoked');
});

test('disabled bridge never changes Discord roles or consults the remote site',async()=>{
 const before=process.env.VB_SHARED_NOBRE_ENABLED;
 delete process.env.VB_SHARED_NOBRE_ENABLED;
 try{
  assert.equal(await hasSharedNobre('300000000000000001','200000000000000001',
   '400000000000000001'),false);
  await syncSharedNobre({} as never);
 }finally{
  if(before!==undefined)process.env.VB_SHARED_NOBRE_ENABLED=before;
 }
});

test('rejects the entire shared snapshot on malformed dates, missing fields or duplicate identities',()=>{
 const guildId='300000000000000001';
 const valid={discordId:'200000000000000001',linkedAt:'2026-10-18T12:00:00Z',legacySnapshotAt:null,expiresAt:null};
 assert.deepEqual(validateSharedLinks({guildId,links:[valid]},guildId),{guildId,links:[valid]});
 assert.deepEqual(validateSharedLinks({guildId,links:[]},guildId),{guildId,links:[]});
 const other={...valid,discordId:'200000000000000002'};
 for(const invalid of [null, {...other,linkedAt:'invalid'}, {...other,legacySnapshotAt:undefined},
  {...other,legacySnapshotAt:''}, {...other,expiresAt:'not a date'}, {...other,discordId:'bad'}, valid]){
  assert.throws(()=>validateSharedLinks({guildId,links:[valid,invalid]},guildId),/shared_nobre_link_invalid/);
 }
 assert.throws(()=>validateSharedLinks({guildId:'wrong',links:[valid]},guildId),/shared_nobre_link_list_invalid/);
});

test('unlink reconciliation retries transient Discord failures even after the mirror is unlinked',async()=>{
 const guildId='300000000000000001', discordId='200000000000000001', roleId='400000000000000001';
 const env={VB_SHARED_NOBRE_ENABLED:'1',VB_SHARED_NOBRE_GUILD_ID:guildId,VB_SHARED_NOBRE_ROLE_ID:roleId,
  VB_SHARED_NOBRE_TOKEN:'test-only-credential-'.repeat(3),VB_SHARED_NOBRE_ORIGIN:'https://example.invalid'};
 const before=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
 Object.assign(process.env,env);
 let linked=true,managed=true,hasRole=true,failFetch=true,removals=0;
 const db={
  sharedNobreMirror:{
   findMany:async({where}:{where:{OR:Array<{linked?:boolean;roleManagedByBridge?:boolean}>}})=>{
    assert.deepEqual(where.OR,[{linked:true},{roleManagedByBridge:true}]);
    return linked||managed?[{discordId,roleId}]:[];
   },
   findUnique:async()=>({roleManagedByBridge:managed,roleId}),
   update:async({data}:{data:{linked?:boolean;roleManagedByBridge?:boolean}})=>{
    if(data.linked!==undefined)linked=data.linked;
    if(data.roleManagedByBridge!==undefined)managed=data.roleManagedByBridge;
   },
  },
  supportEntitlement:{findFirst:async()=>null},
 } as unknown as Pick<PrismaClient,'sharedNobreMirror'|'supportEntitlement'|'supportPayment'>;
 const client={guilds:{fetch:async()=>({members:{fetch:async()=>{
  if(failFetch)throw Error('temporary Discord failure');
  return {roles:{cache:{has:()=>hasRole},remove:async()=>{hasRole=false;removals++}}};
 }}})}} as unknown as Client;
 const request=async()=>({guildId,links:[]});
 try{
  await assert.rejects(syncSharedNobre(client,db,request),/shared_nobre_partial_failures/);
  assert.equal(linked,false);assert.equal(managed,true);assert.equal(hasRole,true);
  failFetch=false;
  await syncSharedNobre(client,db,request);
  assert.equal(managed,false);assert.equal(hasRole,false);assert.equal(removals,1);
  await syncSharedNobre(client,db,request);
  assert.equal(removals,1);
 }finally{
  for(const [key,value] of Object.entries(before)){
   if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
 }
});


test('changing the configured role retires only the former bridge-owned role',async()=>{
 const guildId='300000000000000001',discordId='200000000000000001',oldRole='400000000000000001',newRole='400000000000000002';
 const env={VB_SHARED_NOBRE_ENABLED:'1',VB_SHARED_NOBRE_GUILD_ID:guildId,VB_SHARED_NOBRE_ROLE_ID:newRole,
  VB_SHARED_NOBRE_TOKEN:'test-only-credential-'.repeat(3),VB_SHARED_NOBRE_ORIGIN:'https://example.invalid'};
 const before=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
 Object.assign(process.env,env);
 const mirror={discordId,roleId:oldRole,roleManagedByBridge:true,linked:true};
 // The newly configured role was manually assigned; it must not inherit old provenance.
 const roles=new Set([oldRole,newRole]); const removed:string[]=[];
 const db={sharedNobreMirror:{
  findUnique:async()=>({...mirror}),
  findMany:async()=>[{...mirror}],
  update:async({data}:{data:Partial<typeof mirror>})=>Object.assign(mirror,data),
  upsert:async({update}:{update:Partial<typeof mirror>})=>Object.assign(mirror,update),
 },supportEntitlement:{findFirst:async()=>null},supportPayment:{findMany:async()=>[]}} as unknown as Pick<PrismaClient,'sharedNobreMirror'|'supportEntitlement'|'supportPayment'>;
 const client={guilds:{fetch:async()=>({members:{fetch:async()=>({roles:{
  cache:{has:(id:string)=>roles.has(id)},add:async(id:string)=>{roles.add(id)},
  remove:async(id:string)=>{removed.push(id);roles.delete(id)}
 }})}})}} as unknown as Client;
 const link={discordId,linkedAt:new Date(0).toISOString(),legacySnapshotAt:new Date(0).toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString()};
 try{
  await syncSharedNobre(client,db,async()=>({guildId,links:[link]}));
  assert.deepEqual(removed,[oldRole]);
  assert.equal(mirror.roleId,newRole);
  assert.equal(mirror.roleManagedByBridge,false);
  await syncSharedNobre(client,db,async()=>({guildId,links:[]}));
  assert.deepEqual(removed,[oldRole]);
  assert.equal(roles.has(newRole),true);
 }finally{
  for(const [key,value] of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});
