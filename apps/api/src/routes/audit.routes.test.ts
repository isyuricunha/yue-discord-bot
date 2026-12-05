import test from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import { auditRoutes } from './audit.routes'
import { exportRoutes } from './export.routes'

test('audit and export reject repeated or oversized scalar filters before database access',async()=>{
 const app=Fastify()
 app.decorate('authenticate',async(request)=>{
   request.user={userId:'owner',isOwner:true} as typeof request.user
 })
 await app.register(auditRoutes)
 await app.register(exportRoutes)
 try {
   for(const path of ['/guilds/guild/audit','/guilds/guild/modlogs/export']){
     for(const query of ['action=ban&action=kick','action='+ 'a'.repeat(101)]){
       const response=await app.inject({method:'GET',url:path+'?'+query})
       assert.equal(response.statusCode,400,response.body)
     }
   }
   const response=await app.inject({method:'GET',url:'/guilds/guild/audit?targetUserId=a&targetUserId=b'})
   assert.equal(response.statusCode,400,response.body)
 }finally{await app.close()}
})
