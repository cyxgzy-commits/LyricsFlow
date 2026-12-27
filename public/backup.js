// A local backup contains a length-prefixed UTF-8 manifest followed by the original audio bytes.
const format='lyricflow-library-v1'
const kinds=new Set(['song','words','groups','missed','grammar','likes','marked','positions','setting','chat','card','viewed','analysis','quiz'])
const rowId=row=>row.type+':'+row.key
const limit=32*1024*1024
const invalid=()=>{throw Error('备份内容不完整或格式不正确，请重新导出。')}
export async function digest(blob){
 const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
}
function validate(rows){
 if(!Array.isArray(rows)||!rows.length)invalid()
 const keys=new Set(),hashes=new Set()
 for(const row of rows){
   const {type,key,value}=row||{}
   if(!kinds.has(type)||typeof key!=='string'||!key||key.length>4000||value==null||
     ['__proto__','constructor','prototype'].includes(key)||keys.has(rowId(row)))invalid()
   keys.add(rowId(row))
   if(['song','analysis','quiz'].includes(type)&&(value.id!==key||!/^[\w-]{1,128}$/.test(key)))invalid()
   if(type==='song'){
     if(key==='summer'||value.file||!['ja','en'].includes(value.lang)||typeof value.title!=='string'||
       typeof value.artist!=='string'||!Number.isFinite(value.duration)||value.duration<=0||
       !Array.isArray(value.lines)||!value.lines.length||value.lines.length>600||
       !value.lines.every(l=>Number.isFinite(l.time)&&Array.isArray(l.words)&&l.words.every(w=>typeof w.text==='string')))invalid()
     if(value.audio){
       if(!/^[a-f0-9]{64}$/.test(value.audio.hash)||typeof value.audio.name!=='string')invalid()
       hashes.add(value.audio.hash)
     }
   }
   if(type==='analysis'&&(!Array.isArray(value.source)||!Array.isArray(value.results)))invalid()
   if(type==='quiz'&&!Array.isArray(value.items))invalid()
 }
 return hashes
}
export function pack(rows,audio){
 const hashes=validate(rows)
 const media=Array.from(hashes,hash=>{
   const file=audio.get(hash)
   if(!file?.size)invalid()
   return {hash,size:file.size,type:file.type}
 })
 const header=new TextEncoder().encode(JSON.stringify({format,rows,media}))
 if(header.length>limit)throw Error('曲库文字内容超过 32 MB，请分批备份。')
 const size=new DataView(new ArrayBuffer(4))
 size.setUint32(0,header.length,true)
 return new Blob([size,header,...media.map(m=>audio.get(m.hash))],{type:'application/octet-stream'})
}
export async function unpack(file){
 if(file.size<5)invalid()
 const size=new DataView(await file.slice(0,4).arrayBuffer()).getUint32(0,true)
 let offset=4+size
 if(size>limit||offset>file.size)invalid()
 let manifest
 try{manifest=JSON.parse(await file.slice(4,offset).text())}catch{invalid()}
 if(manifest?.format!==format||!Array.isArray(manifest.media))invalid()
 const {rows,media}=manifest,hashes=validate(rows),audio=new Map()
 for(const {hash,size,type} of media){
   if(!hashes.delete(hash)||!Number.isSafeInteger(size)||size<=0||offset+size>file.size)invalid()
   if(size>50*1024*1024)throw Error('单个音频超过云端 50 MB 上限。')
   const blob=file.slice(offset,offset+size,type)
   if(await digest(blob)!==hash)throw Error('音频校验失败，请重新导出。')
   audio.set(hash,blob)
   offset+=size
 }
 if(hashes.size||offset!==file.size)invalid()
 return {rows,audio}
}

export async function snapshot(client){
 const response=await client.exchange(0,[])
 if(!response.ok)throw Error('读取云端曲库失败，请重新登录或稍后再试。')
 const {store,rows}=await response.json()
 if(store!==client.uid||!Array.isArray(rows))throw Error('当前账号已更改，请重新登录。')
 return new Map(rows.map(r=>[rowId(r),r.value]))
}
const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
 Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
export function additions(rows,current){
 return rows.filter(r=>!current.has(rowId(r)))
}
export async function restore(client,{rows,audio},progress){
 const before=await snapshot(client),pending=additions(rows,before)
 const needed=new Set(rows.filter(r=>r.type==='song'&&r.value.audio&&
   (!before.has(rowId(r))||before.get(rowId(r))?.audio?.hash===r.value.audio.hash)).map(r=>r.value.audio.hash))
 let count=0
 for(const hash of needed){
   progress('上传并校验音频 '+(++count)+' / '+needed.size)
   await client.upload(hash,audio.get(hash))
   const check=await client.read(hash)
   if(!check.ok||await digest(await check.blob())!==hash)throw Error('云端音频校验失败，尚未写入歌曲。请重试。')
 }
 for(let i=0;i<pending.length;i+=500){
   progress('同步学习记录 '+Math.min(i+500,pending.length)+' / '+pending.length)
   const changes=pending.slice(i,i+500).map(({type,key,value})=>({type,key,value,seed:true,base:0}))
   const result=await client.exchange(0,changes)
   if(!result.ok)throw Error('云端写入失败，可重新导入，已同步的数据将保留。')
   await result.json()
 }
 progress('正在核对曲库、时间轴与学习记录…')
 const after=await snapshot(client)
 const verified=rows.filter(r=>canonical(after.get(rowId(r)))===canonical(r.value))
 if(verified.length<rows.length&&pending.some(r=>!verified.includes(r)))throw Error('部分记录未通过校验，请检查云端数据。')
 return {verified,kept:rows.length-verified.length,uploaded:count,added:pending.length}
}
