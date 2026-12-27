import {scoped} from './cloud.js'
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
