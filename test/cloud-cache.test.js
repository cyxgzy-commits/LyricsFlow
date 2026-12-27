import test from 'node:test'
import assert from 'node:assert/strict'
import {startCloud,cloud,scoped} from '../public/cloud.js'

test('a second device restores quiz and grammar, own sparse grammar echoes do not cancel generation',async t=>{
 const uid='test-account'
 const url='https://project.supabase.co'
 const memory=new Map([['lyricflow.session.'+url,JSON.stringify({uid,access:'access',expires:Date.now()+90000})]])
 const data={analysis:new Map(),quiz:new Map()}
 let scheduled,stage=0
 const restored=[]
 const original=new Map()
 function set(name,value){original.set(name,globalThis[name]);globalThis[name]=value}
 t.after(()=>{for(const [name,value] of original)globalThis[name]=value})
 set('localStorage',{getItem:key=>memory.get(key),setItem:(k,v)=>memory.set(k,v)})
 set('window',new EventTarget())
 set('document',new EventTarget())
 set('location',{hostname:'site.example'})
 set('fetch',async path=>path==='/api/cloud'?Response.json({url,key:'sb_publishable_example'}):Response.json(true))
 await startCloud()
 assert.equal(scoped('abc'),uid+'.abc')
 const {lessonCache,lessonCaches}=await import('../public/cache.js')
 const {connectLibrary}=await import('../public/sync.js')
 for(const type of ['analysis','quiz'])lessonCaches[type]=async (op,value)=>{
   if(op==='put')data[type].set(value.id,value)
   if(op==='get')return data[type].get(value)
   if(op==='delete')data[type].delete(value)
 }
 set('setTimeout',fn=>{scheduled=fn})
 cloud.exchange=async(since,changes)=>{
   stage++
   const rows=stage===1?
     [{type:'quiz',key:'song',version:1,value:{id:'song',items:[1]}},
      {type:'analysis',key:'song',version:2,value:{id:'song',results:[1]}}]:
     changes.map(c=>({...c,version:3,value:{results:c.value.results,id:c.key}}))
   return Response.json({cursor:stage+1,rows,conflicts:[]})
 }
 connectLibrary({prefs:{positions:{}},db:()=>{},songs:()=>[],busy:()=>false,
    changed(){},status(){},invalidate:(type,key)=>restored.push(type+':'+key)})
 await scheduled()
 assert.deepEqual(restored,['quiz:song','analysis:song'])
 assert.deepEqual((await lessonCache('quiz')('get','song')).items,[1])
 const results=[]
 results[1]={meaning:'测试'}
 await lessonCache('analysis')('put',{id:'song',results})
 await scheduled()
 assert.equal(stage,2)
 assert.deepEqual(restored,['quiz:song','analysis:song'])
})
