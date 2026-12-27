import test from 'node:test'
import assert from 'node:assert/strict'
import {digest,pack,unpack,restore} from '../public/backup.js'
import {releaseInfo} from '../version.js'
import {releaseLabel} from '../public/release.js'
import {createLanguageApi} from '../api-handler.js'

async function example(){
 const blob=new Blob([new Uint8Array([12,45,78])],{type:'audio/mpeg'}),hash=await digest(blob)
 const song={id:'abc',lang:'ja',title:'練習',artist:'テスト',duration:20,
   lines:[{time:1,words:[{text:'空'}],interlude:2,charMs:[1000,1500],grammar:{name:'example'}}],
   alignmentDraft:{offset:0.5,cues:[{time:1}]},audio:{hash,name:'music.mp3',type:blob.type}}
 const rows=[{type:'song',key:song.id,value:song},{type:'analysis',key:song.id,value:{id:song.id,source:['空'],results:[null]}},
   {type:'quiz',key:song.id,value:{id:song.id,items:[{prompt:'test'}],index:1}},
   {type:'setting',key:'kana',value:false}]
 return {rows,hash,blob,archive:pack(rows,new Map([[hash,blob]]))}
}
test('desktop backup keeps timestamps, grammar and quiz progress intact',async()=>{
 const {archive,rows,hash}=await example()
 const restored=await unpack(archive)
 assert.deepEqual(restored.rows,rows)
 assert.equal(await digest(restored.audio.get(hash)),hash)
 await assert.rejects(unpack(archive.slice(0,-1)))
 await assert.rejects(unpack(new Blob([archive.slice(0,-1),'x'])),/音频校验/)
 assert.throws(()=>pack([...rows,rows[0]],new Map()))
 assert.throws(()=>pack(rows,new Map()))
})
test('cloud restore verifies audio before writes, keeps existing records and is idempotent',async()=>{
 const {archive,blob}=await example()
 const data=await unpack(archive)
 const rows=[{type:'setting',key:'kana',value:true},{type:'quiz',key:'abc',value:null}]
 let corrupt=true
 const client={uid:'me',async exchange(cursor,changes){
   for(const row of changes){assert.ok(row.seed);rows.push(row)}
   return Response.json({store:'me',rows})
 },async upload(){},async read(){return new Response(corrupt?'wrong':blob)}}
 await assert.rejects(restore(client,data,()=>{}),/校验/)
 assert.equal(rows.length,2)
 corrupt=false
 const result=await restore(client,data,()=>{})
 assert.equal(result.added,2)
 assert.equal(result.kept,2)
 assert.equal((await restore(client,data,()=>{})).added,0)
 assert.equal(rows[0].value,true)
 assert.equal(rows[1].value,null)
 assert.equal(rows.length,4)
})
test('release labels distinguish revisions, environments and uncommitted changes',()=>{
 const info=releaseInfo('local','123abcd0139',true)
 assert.equal(releaseLabel(info),'LyricFlow v'+info.version+' · 本地 · 123abcd · 未提交改动')
 assert.match(releaseLabel(releaseInfo('production','abc1234')),/线上 · abc1234$/)
 assert.equal(releaseInfo('preview','invalid').commit,'')
})
test('video metadata request accepts only an ID, requests no media and exposes only the title and artist',async t=>{
 const handler=createLanguageApi()
 const req={method:'POST',headers:{'content-type':'application/json'},body:{id:'https://invalid.test/'}}
 const res={writeHead(code){this.status=code},end(text){this.data=JSON.parse(text)}}
 const fetchMock=t.mock.method(globalThis,'fetch',async url=>{
   assert.equal(new URL(url).origin,'https://www.youtube.com')
   assert.equal(new URL(url).pathname,'/oembed')
   return Response.json({title:'空',author_name:'A',html:'ignored'})
 })
 await handler(req,res,'/api/video')
 assert.equal(res.status,400)
 assert.equal(fetchMock.mock.callCount(),0)
 req.body.id='abcDEF01_9-'
 await handler(req,res,'/api/video')
 assert.equal(res.status,200)
 assert.deepEqual(res.data,{title:'空',artist:'A'})
})
