import {scoped,cloud} from './cloud.js'
import {lessonCaches} from './cache.js'
import {chatPrefix,receiveThread} from './chat.js'
import {cardPrefix,invalidateCard} from './study-card.js'
import {viewPrefix} from './card-history.js'

const settings=['kana','zh','voice','font','follow','autoCard','mastery']
const lists={groups:g=>g.id,words:w=>w.key,missed:q=>q.key,grammar:g=>g.key,likes:v=>v,marked:v=>v}
const extra={chat:chatPrefix,card:cardPrefix,viewed:viewPrefix}
const metadata=scoped('lyricflow.sync.v1')
const token=(type,key)=>type+':'+key
const split=id=>[id.slice(0,id.indexOf(':')),id.slice(id.indexOf(':')+1)]
const headers={'X-LyricFlow':'1'}
const endpoint='/api/sync'
const audioUrl=hash=>endpoint+'/audio/'+hash
// Postgres JSONB returns object fields in a different order.
const same=(a,b)=>a===b||!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&
 Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&
 Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))

export function preferenceRecords(prefs){
 const items=new Map()
 for(const [type,key] of Object.entries(lists))for(const value of prefs[type]||[])items.set(token(type,key(value)),value)
 for(const key of settings)if(prefs[key]!==undefined)items.set(token('setting',key),prefs[key])
 for(const [key,time] of Object.entries(prefs.positions))if(Number.isFinite(time))items.set(token('positions',key),Math.round(time*1000)/1000)
 return items
}
export function applyPreference(prefs,{type,key,value}){
 if(type==='setting'){if(settings.includes(key))prefs[key]=value;return}
 if(type==='positions'){
   if(value==null)delete prefs.positions[key]
   else prefs.positions[key]=value
   return
 }
 if(!Object.hasOwn(lists,type))return
 const list=prefs[type]??=[]
 const index=list.findIndex(item=>lists[type](item)===key)
 if(value===null){if(index>=0)list.splice(index,1)}
 else if(index>=0)list[index]=value
 else list.unshift(value)
}
const makeSnapshot=prefs=>new Map([...preferenceRecords(prefs)].map(([k,v])=>[k,JSON.stringify(v)]))
function readJSON(name){
 try{return JSON.parse(localStorage.getItem(name))}catch{return null}
}
async function putAudio(file){
 if(file.size>256*1024*1024)throw Error('音频超过本机同步的 256 MB 上限')
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')
 const audio={hash,name:file.name||'audio',type:file.type,lastModified:file.lastModified}
 if(cloud){await cloud.upload(hash,file);return audio}
 const url=audioUrl(hash)
 const check=await fetch(url,{method:'HEAD',headers,cache:'no-store'})
 if(!check.ok){
   if(check.status!==404)throw Error('本机音频读取失败')
   const write=await fetch(url,{method:'PUT',headers,body:file})
   if(!write.ok)throw Error('本机音频写入失败')
 }
 return audio
}
async function packSong(song){
 if(!song)return null
 const {file,...record}=song
 if(file)record.audio=await putAudio(file)
 return record
}
async function unpackSong(record,old){
 const {audio,...song}=record
 if(!audio)return song
 if(old?.file&&old.file.name===audio.name&&old.file.lastModified===audio.lastModified){
   const digest=await crypto.subtle.digest('SHA-256',await old.file.arrayBuffer())
   const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
   if(hash===audio.hash)return {...song,file:old.file}
 }
 const response=cloud?await cloud.read(audio.hash):await fetch(audioUrl(audio.hash),{headers})
 if(!response.ok)throw Error('读取共享音频失败')
 const file=new File([await response.blob()],audio.name,{type:audio.type,lastModified:audio.lastModified})
 return {...song,file}
}

// Only changed records go over the wire. IndexedDB and localStorage remain a retry cache
// when the local server is restarted. Never infer a deletion from another browser's empty cache.
export function connectLibrary({prefs,songs,db,changed,busy,status,invalidate}){
 const saved=readJSON(metadata)||{}
 const versions=new Map(saved.versions||[])
 let store=saved.store,cursor=0,snapshot=makeSnapshot(prefs),running=false,timer,failed=false
 const pending=new Map()
 function saveQueue(){
   try{localStorage.setItem(metadata,JSON.stringify({store,versions:[...versions],pending:[...pending.keys()]}))}catch{}
 }
 function schedule(delay=100){
   clearTimeout(timer)
   timer=setTimeout(exchange,delay)
 }
 function queue(id,seed=false,before){
   const prior=pending.get(id)
   pending.set(id,{seed,before:prior?.before??before})
 }
 function detect(){
   const next=makeSnapshot(prefs)
   for(const id of new Set([...snapshot.keys(),...next.keys()])){
     if(next.get(id)!==snapshot.get(id))queue(id,false,id.startsWith('groups:')&&snapshot.has(id)?JSON.parse(snapshot.get(id)):undefined)
   }
   snapshot=next
   if(pending.size){saveQueue();schedule()}
 }
 function record(type,key){queue(token(type,key));saveQueue();schedule()}
 function seed(){
   const keys=[...snapshot.keys(),...songs().map(s=>token('song',s.id))]
   for(let i=0;i<localStorage.length;i++){
     const name=localStorage.key(i)
     for(const [kind,prefix] of Object.entries(extra))if(name?.startsWith(prefix))keys.push(token(kind,name.slice(prefix.length)))
   }
   for(const id of keys)if(!versions.has(id)&&!pending.has(id))queue(id,true)
 }
 async function changeFor(id,task){
   const [type,key]=split(id)
   const value=type==='song'?await packSong(await db('get',key)):
     cloud&&Object.hasOwn(lessonCaches,type)?await lessonCaches[type]('get',key)??null:
     extra[type]?readJSON(extra[type]+key):JSON.parse(snapshot.get(id)??'null')
   return {type,key,value,base:versions.get(id)||0,seed:task.seed,before:task.before}
 }
 async function exchange(){
   if(running)return
   if(cloud&&document.hidden&&!pending.size)return
   if(busy()&&!pending.size){schedule(1800);return}
   running=true
   try{
     const batch=new Map([...pending].slice(0,500))
     const changes=[]
     for(const [id,task] of batch)changes.push(await changeFor(id,task))
     // The wire representation skips undefined fields and fills sparse grammar
     // results with null. An echo must not abort a batch that's still loading.
     const sent=new Map((cloud?JSON.parse(JSON.stringify(changes)):changes).map(c=>[token(c.type,c.key),c]))
     const response=cloud?await cloud.exchange(cursor,changes):await fetch(endpoint,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({store,cursor,changes})})
     if(!response.ok)throw Error('同步服务不可用')
     const data=await response.json()
     if(data.reset){store=data.store;cursor=0;versions.clear();seed();return}
     store=data.store
     const incoming=[],updates=new Set()
     for(const row of data.rows){
       const {type,key,value,version}=row,id=token(type,key)
       const task=batch.get(id),own=sent.get(id)
       if(versions.get(id)===version)continue
       if(pending.get(id)!==task||own&&same(own.value,value)){
         versions.set(id,version);continue
       }
       if(type==='song'){
         const current=await db('get',key)
         const song=value?await unpackSong(value,current):null
         if(pending.get(id)!==task)continue
         if(data.conflicts.includes(key)&&current){
           const copy={...current,id:crypto.randomUUID(),title:current.title+'（本地编辑副本）'}
           await db('put',copy);queue(token('song',copy.id))
           incoming.push({key:copy.id,song:copy})
           status('conflict')
         }
         if(song)await db('put',song)
         else await db('delete',key)
         incoming.push({key,song})
       }else if(cloud&&Object.hasOwn(lessonCaches,type)){
         if(value)await lessonCaches[type]('put',{...value,id:key})
         else await lessonCaches[type]('delete',key)
         invalidate(type,key)
       }else if(extra[type]){
         const name=extra[type]+key
         if(value===null)localStorage.removeItem(name)
         else localStorage.setItem(name,JSON.stringify(value))
         if(type==='chat')receiveThread(key,value)
         else if(type==='card')invalidateCard(key)
       }else applyPreference(prefs,row)
       updates.add(type)
       versions.set(id,version)
     }
     for(const [id,work] of batch)if(pending.get(id)===work)pending.delete(id)
     cursor=data.cursor
     snapshot=makeSnapshot(prefs)
     if(updates.size)changed(incoming,updates)
     saveQueue()
     if(failed||!saved.online){status('ready');saved.online=true}
     failed=false
   }catch(error){
     if(!failed){status('offline');console.warn('Library sync:',error.message)}
     failed=true
   }finally{
     running=false
     schedule(failed?6500:pending.size?80:cloud?20000:2500)
   }
 }
 for(const id of saved.pending||[])queue(id,!versions.has(id))
 seed()
 window.addEventListener('library-change',e=>record(e.detail.type,e.detail.key))
 window.addEventListener('focus',()=>schedule(20))
 document.addEventListener('visibilitychange',()=>schedule(20))
 schedule(10)
 return {preferences:detect,song:key=>record('song',key),refresh:()=>schedule(15)}
}
