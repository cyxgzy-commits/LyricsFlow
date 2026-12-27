import {cloud,scoped} from './cloud.js'
// Independent databases let the quiz cache evolve without upgrading the song library.
export function objectCache(name,storeName){
 let db
 return async function access(op,...args){
   db??=new Promise((ok,fail)=>{
     const request=indexedDB.open(scoped(name),1)
     request.onupgradeneeded=()=>request.result.createObjectStore(storeName,{keyPath:'id'})
     request.onsuccess=()=>ok(request.result)
     request.onerror=()=>fail(request.error)
   })
   const conn=await db
   return new Promise((ok,fail)=>{
     const tx=conn.transaction(storeName,op==='getAll'||op==='get'?'readonly':'readwrite')
     const store=tx.objectStore(storeName)
     if(op==='deleteMany')for(const id of args[0])store.delete(id)
     const req=op==='deleteMany'?null:store[op](...args)
     tx.oncomplete=()=>ok(req?.result)
     tx.onabort=()=>fail(tx.error)
   })
 }
}

// Only user-side writes enter the outgoing queue. A downloaded record should
// update IndexedDB without looking like a new edit on this device.
export const lessonCaches={
 analysis:objectCache('lyricflow-grammar','analyses'),
 quiz:objectCache('lyricflow-quizzes','rounds')
}
export function lessonCache(type){
 const store=lessonCaches[type]
 return async (op,value)=>{
   const result=await store(op,value)
   if(cloud&&(op==='put'||op==='delete')){
     const key=op==='put'?value.id:value
     window.dispatchEvent(new CustomEvent('library-change',{detail:{type,key}}))
   }
   return result
 }
}
