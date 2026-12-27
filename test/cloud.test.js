import test from 'node:test'
import assert from 'node:assert/strict'
import handler,{accessStatus,cloudConfig} from '../api/[action].js'
import {cloudClient} from '../public/cloud.js'

const project={url:'https://test.supabase.co',key:'sb_publishable_example'}
const vars={SUPABASE_URL:project.url+'/',SUPABASE_PUBLISHABLE_KEY:project.key}
const token='Bearer test.token'
const session={user:{id:'sample'},access_token:'test.token',refresh_token:'sample-refresh',expires_in:3600}
function store(){
 const data=new Map()
 return {getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)}
}

test('public config returns only project address and publishable key',()=>{
 assert.deepEqual(cloudConfig({...vars,INSEA_API_TOKEN:'private'}),project)
 assert.equal(cloudConfig({...vars,SUPABASE_PUBLISHABLE_KEY:'sb_secret_invalid'}),null)
 assert.equal(cloudConfig({...vars,SUPABASE_URL:project.url+'.example.org'}),null)
 assert.equal(cloudConfig({}),null)
})
test('hosted language endpoints fail closed without Supabase membership',async()=>{
 assert.equal(await accessStatus(null,token),503)
 assert.equal(await accessStatus(project),401)
 assert.equal(await accessStatus(project,token,async()=>Response.json(false)),403)
 assert.equal(await accessStatus(project,token,async()=>Response.json('true')),403)
 assert.equal(await accessStatus(project,token,async()=>{throw Error()}),503)
 assert.equal(await accessStatus(project,token,async(url,options)=>{
   assert.equal(url,project.url+'/rest/v1/rpc/lyricflow_allowed')
   assert.equal(options.headers.Authorization,token)
   assert.equal(options.headers.apikey,project.key)
   return Response.json(true)
 }),200)
 for(const name of ['tutor','translate','lyrics','quiz','grammar','lesson']){
   const res={writeHead(status){this.status=status},end(){}}
   await handler({url:'/api/'+name,method:'POST',headers:{}},res)
   assert.ok([401,503].includes(res.status))
 }
})
test('private audio and incremental records use the authorized user and session only',async()=>{
 const db=store(),hash='a'.repeat(64)
 let uploads=0
 const client=cloudClient(project,db,async(url,options)=>{
   const path=url.slice(project.url.length)
   assert.equal(options.headers.apikey,project.key)
   if(path==='/auth/v1/token?grant_type=password')return Response.json(session)
   assert.equal(options.headers.Authorization,token)
   if(path==='/rest/v1/rpc/lyricflow_allowed')return Response.json(true)
   if(path==='/auth/v1/logout?scope=local')return new Response()
   if(path==='/rest/v1/rpc/lyricflow_exchange'){
     assert.deepEqual(JSON.parse(options.body),{since:3,changes:[]})
     return Response.json({cursor:5,rows:[]})
   }
   if(options.method==='POST'){
     assert.equal(path,'/storage/v1/object/lyricflow-audio/sample/'+hash)
     uploads++
     return new Response()
   }
   assert.equal(path,'/storage/v1/object/authenticated/lyricflow-audio/sample/'+hash)
   return new Response(null,{status:uploads?200:404})
 })
 assert.equal(await client.resume(),false)
 await client.login('user@example.invalid','sample')
 assert.equal(await client.resume(),true)
 assert.equal((await (await client.exchange(3,[])).json()).cursor,5)
 await client.upload(hash,new Blob())
 await client.upload(hash,new Blob())
 assert.equal(uploads,1)
 assert.ok((await client.read(hash)).ok)
 await assert.rejects(client.read('../elsewhere'))
 await assert.rejects(client.upload('b'.repeat(64),{size:52428801}))
 await client.logout()
 assert.equal(await client.resume(),false)
 await assert.rejects(client.authorization())
})
test('unapproved identities are never cached and parallel operations share token refresh',async()=>{
 const db=store()
 let accepted=false,refreshes=0
 const client=cloudClient(project,db,async(url)=>{
   if(url.endsWith('lyricflow_allowed'))return Response.json(accepted)
   if(url.endsWith('refresh_token')){refreshes++;return Response.json(session)}
   return Response.json({...session,expires_in:1})
 })
 await assert.rejects(client.login('user@example.invalid','sample'))
 assert.equal(db.getItem(client.sessionKey),undefined)
 accepted=true
 await client.login('user@example.invalid','sample')
 assert.deepEqual(await Promise.all([client.authorization(),client.authorization()]),[token,token])
 assert.equal(refreshes,1)
})
